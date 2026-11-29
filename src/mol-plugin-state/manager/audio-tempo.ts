/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * A causal tempo estimate from the beat detector's pulses: the beat series is written into fixed 10 ms bins by the audio
 * clock (frames are uneven, 16-60 ms), the autocorrelation of the last 6 s is read over 70-180 BPM every 250 ms (a
 * peak found between the bins by a parabola, a harmonic at twice the lag preferred to an octave error), and a phase
 * locked loop keeps the beat count on the pulses. Without pulses (a breakdown) the tempo is held and the phase runs
 * free; the first pulse after a gap snaps the phase. Nothing is allocated after construction.
 */

export const TempoMinBpm = 70;
export const TempoMaxBpm = 180;
/** the sources read 0 under this confidence (0-1: how much of the series repeats at the tempo's period) */
export const TempoMinConfidence = 0.3;
/** a held tempo with no pulse at all for this long is let go, s */
export const TempoUnlockS = 15;

const BinS = 0.01;
const Bins = 600;
const AnalysisEveryS = 0.25;
/** the least filled window the autocorrelation reads, and the least pulses in it for the tempo to move */
const MinFilledBins = 300;
const MinPulses = 6;
/**
 * the raw beat series is a thresholded flux of no fixed scale (a loud kick reads 0.03, music 0.1 at most): it is read
 * against its own running peak, which falls back over this long (slow: in a breakdown the soft pads and hats that go on
 * must not climb over the pulse mark as the kicks' peak fades), and at least PeakFloor
 */
const PeakDecayS = 10;
const PeakFloor = 0.005;
/** a pulse: the beat series rises over the high mark, and re-arms under the low one; none closer than the refractory */
const PulseHigh = 0.5;
const PulseLow = 0.25;
const PulseRefractoryS = 0.2;
/** the pulse energy (sum of the series) in the last 1.5 s under which the window is a breakdown: hold */
const RecentBins = 150;
const MinRecentEnergy = 1;
/** a pulse within this share of a beat of the predicted one nudges the phase by PllGain of its error */
const PllWindow = 0.25;
const PllGain = 0.3;
/** the tempo follows a new estimate by this share, 1 when more than TempoJumpShare away */
const TempoFollow = 0.3;
const TempoJumpShare = 0.06;
/**
 * a lock needs the pulses to sit on the beat grid: AdherenceMin of the last ~10 pulses within OnGridWindow of a beat. The
 * autocorrelation alone locks onto ragtime at 77, 116 and 156 BPM in turn (confidence 0.4-0.5 on each); on it the pulses
 * sit on the grid 24-51 % of the time against 70-96 % on a steady kick (measured on the scorer's clips)
 */
const OnGridWindow = 0.15;
const AdherenceFollow = 0.1;
const AdherenceStart = 0.5;
const AdherenceMin = 0.55;
/** the harmonic at twice the lag counts this much in a lag's score (an octave down is not preferred to the beat) */
const HarmonicWeight = 0.5;
/** the shorter period wins when its autocorrelation is this share of the best lag's */
const HalfLagShare = 0.6;

const MinLag = Math.ceil(60 / TempoMaxBpm / BinS);
const MaxLag = Math.ceil(60 / TempoMinBpm / BinS) + 1;

/** what the tempo gives the router: the sources' values (0 under TempoMinConfidence), and the tempo itself */
export type TempoValues = {
    /** 0 when no tempo is held */
    bpm: number,
    /** 0-1: how much of the beat series repeats at the tempo's period */
    confidence: number,
    /** a steady tempo: confidence over TempoMinConfidence and the pulses on its grid; the sources read 0 and the status line hides the tempo otherwise */
    locked: boolean,
    /** cosine of the phase, 1 on a beat: once, every 2 and every 4 beats */
    lfo1: number, lfo2: number, lfo4: number,
    /** sawtooth 0-1 over the 4 beats of a counted bar */
    bar: number,
    /** the bars counted since the lock (a whole number), -1 without a lock */
    bars: number,
};
export const NoTempo: Readonly<TempoValues> = { bpm: 0, confidence: 0, locked: false, lfo1: 0, lfo2: 0, lfo4: 0, bar: 0, bars: -1 };

export class TempoTracker {
    /** read after `update`; the same object always */
    readonly values: TempoValues = { ...NoTempo };

    private readonly ring = new Float32Array(Bins);
    private readonly win = new Float32Array(Bins);
    private readonly acf = new Float32Array(2 * MaxLag + 2);
    private lastT = -1;
    private headBin = 0;
    private filled = 0;
    private nextAnalysisT = 0;
    private bpm = 0;
    private confidence = 0;
    /** the beat count (continuous); valid once a pulse or the tempo's lock has placed it */
    private beats = 0;
    private phased = false;
    private above = false;
    private lastPulseT = -1;
    private peak = PeakFloor;
    /** the share of recent pulses that fell on the beat grid (a running mean over ~10 pulses): a steady tempo with off-beat hits scores low */
    private adherence = AdherenceStart;

    /** `beat`: the detector's raw intensity this frame (any scale: it is read against its running peak); `t`: the audio clock, s */
    update(beat: number, t: number) {
        if (!Number.isFinite(t) || t < 0 || !Number.isFinite(beat)) return;
        if (this.lastT < 0) {
            this.lastT = t;
            this.headBin = Math.floor(t / BinS);
            this.nextAnalysisT = t + AnalysisEveryS;
            return;
        }
        const dt = t - this.lastT;
        // the clock went back (a seek): start again
        if (dt < 0) {
            this.reset();
            return;
        }
        this.lastT = t;
        this.peak = Math.max(beat, PeakFloor, this.peak * Math.exp(-dt / PeakDecayS));
        beat = Math.min(1, Math.max(0, beat) / this.peak);
        // bins: the beat holds over the frame's span (a frame after a stall is not held across it)
        const bin = Math.floor(t / BinS);
        const v = dt > 0.25 ? 0 : beat;
        const from = Math.max(this.headBin + 1, bin - Bins + 1);
        for (let b = from; b <= bin; b++) this.ring[b % Bins] = v;
        if (bin > this.headBin) this.filled = Math.min(Bins, this.filled + bin - this.headBin);
        this.headBin = Math.max(this.headBin, bin);

        if (this.bpm > 0) this.beats += dt * this.bpm / 60;
        this.pulse(beat, t);
        if (t >= this.nextAnalysisT) {
            this.nextAnalysisT = t + AnalysisEveryS;
            this.analyse(t);
        }
        this.write();
    }

    /** the audio stopped or jumped: nothing is held */
    reset() {
        this.ring.fill(0);
        this.lastT = -1;
        this.filled = 0;
        this.bpm = 0;
        this.confidence = 0;
        this.beats = 0;
        this.phased = false;
        this.above = false;
        this.lastPulseT = -1;
        this.peak = PeakFloor;
        this.adherence = AdherenceStart;
        this.write();
    }

    private pulse(beat: number, t: number) {
        if (this.above) {
            if (beat < PulseLow) this.above = false;
            return;
        }
        if (beat < PulseHigh || (this.lastPulseT >= 0 && t - this.lastPulseT < PulseRefractoryS)) return;
        this.above = true;
        const gap = this.lastPulseT >= 0 ? t - this.lastPulseT : Infinity;
        this.lastPulseT = t;
        if (this.bpm <= 0) return;
        if (!this.phased || gap * this.bpm / 60 > 2) {
            // the first pulse after a gap is on a beat: keep the count, drop the fraction
            this.beats = Math.round(this.beats);
            this.phased = true;
        } else {
            const err = this.beats - Math.round(this.beats);
            this.adherence += ((Math.abs(err) < OnGridWindow ? 1 : 0) - this.adherence) * AdherenceFollow;
            if (Math.abs(err) < PllWindow) this.beats -= PllGain * err;
        }
    }

    private analyse(t: number) {
        const n = this.filled;
        if (n < MinFilledBins) return;
        const w = this.win, ring = this.ring;
        // the window, oldest first, minus its mean; the pulses and the energy of its last 1.5 s
        let sum = 0, pulses = 0, recent = 0, up = false;
        for (let i = 0; i < n; i++) {
            const x = ring[(this.headBin - n + 1 + i + Bins * 2) % Bins];
            w[i] = x;
            sum += x;
            if (i >= n - RecentBins) recent += x;
            if (up ? x < PulseLow : x >= PulseHigh) { up = !up; if (up) pulses++; }
        }
        // with no pulse for long (silence, or a pad that never pulses) the tempo is let go
        if (this.bpm > 0 && (this.lastPulseT < 0 || t - this.lastPulseT > TempoUnlockS)) { this.release(); return; }
        // a breakdown: the tempo is held, the phase runs free
        if (recent < MinRecentEnergy) return;
        if (pulses < MinPulses) return;
        const mean = sum / n;
        let r0 = 0;
        for (let i = 0; i < n; i++) { w[i] -= mean; r0 += w[i] * w[i]; }
        if (r0 < 1e-6) return;
        // r(lag): the unbiased autocorrelation over r(0), for the lags of the range and their doubles
        const acf = this.acf;
        const maxLag = Math.min(2 * MaxLag + 1, n - 1);
        for (let lag = MinLag - 1; lag <= maxLag; lag++) {
            let s = 0;
            for (let i = lag; i < n; i++) s += w[i] * w[i - lag];
            acf[lag] = s / r0 * n / (n - lag);
        }
        let best = -1, bestScore = -Infinity, rangeSum = 0, rangeN = 0;
        for (let lag = MinLag; lag <= MaxLag; lag++) {
            const score = acf[lag] + (2 * lag <= maxLag ? HarmonicWeight * acf[2 * lag] : 0);
            rangeSum += acf[lag]; rangeN++;
            if (score > bestScore) { bestScore = score; best = lag; }
        }
        if (best < 0) return;
        // a peak at the half lag as strong: the beat is the shorter period (140 BPM has its octave, 70, in range)
        const half = Math.round(best / 2);
        if (half >= MinLag) {
            let h = half;
            for (let l = half - 1; l <= half + 1; l++) if (acf[l] > acf[h]) h = l;
            if (h >= MinLag && acf[h] >= HalfLagShare * acf[best]) best = h;
        }
        const a = acf[best - 1], b = acf[best], c = acf[best + 1];
        const curve = a - 2 * b + c;
        const lag = best + (curve < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / curve)) : 0);
        const confidence = Math.max(0, Math.min(1, b - rangeSum / rangeN));
        const est = 60 / (lag * BinS);
        const had = this.bpm > 0;
        this.confidence = confidence;
        const jumped = had && Math.abs(est - this.bpm) > TempoJumpShare * this.bpm;
        this.bpm = !had || jumped ? est : this.bpm + (est - this.bpm) * TempoFollow;
        // a new tempo: the beat grid is new, the next pulse snaps the phase and the adherence starts again
        if (jumped) { this.phased = false; this.beats = 0; this.adherence = AdherenceStart; }
        if (!had && confidence >= TempoMinConfidence) this.place(t);
    }

    /** the lock just came: the beat count starts at the last pulse, if it was within 2 beats */
    private place(t: number) {
        this.beats = 0;
        this.phased = false;
        this.adherence = AdherenceStart;
        if (this.lastPulseT >= 0) {
            const elapsed = (t - this.lastPulseT) * this.bpm / 60;
            if (elapsed <= 2) {
                this.beats = elapsed;
                this.phased = true;
            }
        }
    }

    private release() {
        this.bpm = 0;
        this.confidence = 0;
        this.phased = false;
        this.beats = 0;
        this.adherence = AdherenceStart;
    }

    private write() {
        const v = this.values;
        v.bpm = this.bpm;
        v.confidence = this.confidence;
        v.locked = this.bpm > 0 && this.phased && this.confidence >= TempoMinConfidence && this.adherence >= AdherenceMin;
        if (!v.locked) {
            v.lfo1 = v.lfo2 = v.lfo4 = v.bar = 0;
            v.bars = -1;
            return;
        }
        const whole = Math.floor(this.beats);
        const frac = this.beats - whole;
        v.lfo1 = 0.5 + 0.5 * Math.cos(2 * Math.PI * frac);
        v.lfo2 = 0.5 + 0.5 * Math.cos(Math.PI * ((whole & 1) + frac));
        v.lfo4 = 0.5 + 0.5 * Math.cos(Math.PI * 0.5 * ((whole & 3) + frac));
        v.bar = ((whole & 3) + frac) / 4;
        v.bars = Math.floor(this.beats / 4);
    }
}
