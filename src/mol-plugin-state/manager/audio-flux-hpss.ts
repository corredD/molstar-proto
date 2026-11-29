/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

/**
 * A max-filtered log-spectral flux (SuperFlux, Boeck and Widmer, DAFx 2013) and a median-filter percussive / harmonic
 * split (FitzGerald, DAFx 2010), from the reactor's magnitude spectrum, for music with no stems.
 *
 * Both run on a log-spaced filterbank (about 8 bands per octave, a bin each at the bottom), so the filter widths follow
 * the width of a vibrato, which grows with the frequency. Both are causal: the time median looks back `HistoryMs`.
 * Every buffer is allocated once, in the constructor: `update` allocates nothing.
 */

const BandsPerOctave = 8;
/** the log magnitude is `log1p(LogGain * m)`: a quiet partial counts, a loud one does not swamp it */
const LogGain = 40;
/** the time median (harmonic) looks back this long (~150 ms: 9 frames at 60 fps); its output lags by half of it */
const HistoryMs = 150;
/** frames of history kept: enough for HistoryMs at 240 Hz */
const HistoryFrames = 37;
const MinHistoryFrames = 3;
/** the flux compares with the spectrum this long ago, as a frame count; the spectra kept: this + 1 (8 frames: 240 Hz) */
const MaxFluxLag = 8;
const FluxLagMs = 33;
/** half-width of the frequency median (percussive), in bands */
const FrequencyHalfWidth = 3;
/** the default half-width of the max filter over the bands of the older spectrum, in bands (0: a plain log flux) */
export const DefaultMaxFilterHalfWidth = 1;
const Eps = 1e-9;

export type AudioFluxHpssValues = {
    /** the max-filtered flux, summed over the bands and scaled to 0-1 */
    onsetFlux: number,
    /** rms over the bands of what the soft mask gives to the percussive part, 0-1 */
    percussive: number,
    /** rms over the bands of what the soft mask gives to the harmonic part, 0-1 */
    harmonic: number,
};

/** the first and one-past-last bin of each band, for `binCount` bins: log spaced, at least a bin wide, DC skipped */
export function createLogBandEdges(binCount: number) {
    const edges: number[] = [1];
    const ratio = Math.pow(2, 1 / BandsPerOctave);
    while (edges[edges.length - 1] < binCount) {
        const last = edges[edges.length - 1];
        edges.push(Math.min(binCount, Math.max(last + 1, Math.round(last * ratio))));
    }
    return edges;
}

export class AudioFluxHpss {
    readonly bandCount: number;
    private readonly edges: Uint16Array;
    /** the log band magnitude of the last `MaxFluxLag + 1` frames, newest at `logHead` */
    private readonly logRing: Float32Array;
    private logHead = 0;
    private logFilled = 0;
    /** the linear band magnitude of the last `HistoryFrames` frames */
    private readonly history: Float32Array;
    private historyHead = 0;
    private historyFilled = 0;
    private historySpan = 0;
    private lag = 2;
    private spanWanted = 9;
    private readonly band: Float32Array;
    private readonly scratch: Float32Array;
    readonly values: AudioFluxHpssValues = { onsetFlux: 0, percussive: 0, harmonic: 0 };

    constructor(binCount: number, private readonly maxFilterHalfWidth = DefaultMaxFilterHalfWidth, private readonly fluxGain = 6, private readonly levelGain = 10) {
        const e = createLogBandEdges(binCount);
        this.bandCount = e.length - 1;
        this.edges = Uint16Array.from(e);
        this.logRing = new Float32Array((MaxFluxLag + 1) * this.bandCount);
        this.history = new Float32Array(HistoryFrames * this.bandCount);
        this.band = new Float32Array(this.bandCount);
        this.scratch = new Float32Array(Math.max(HistoryFrames, 2 * FrequencyHalfWidth + 1));
    }

    reset() {
        this.logRing.fill(0);
        this.history.fill(0);
        this.logHead = this.logFilled = this.historyHead = this.historyFilled = this.historySpan = 0;
        this.values.onsetFlux = this.values.percussive = this.values.harmonic = 0;
    }

    /** `magnitudes`: the reactor's spectrum (0-1 per bin), `dtMs` the frame time; returns the shared `values` */
    update(magnitudes: Float32Array, dtMs: number) {
        const { bandCount, edges, band, logRing, history } = this;
        for (let b = 0; b < bandCount; ++b) {
            let sum = 0;
            for (let i = edges[b], il = edges[b + 1]; i < il; ++i) sum += magnitudes[i];
            band[b] = sum / (edges[b + 1] - edges[b]);
        }

        // the log spectra: newest in the ring, the lag is a frame count that follows the frame time
        const ringSize = MaxFluxLag + 1;
        this.logHead = (this.logHead + 1) % ringSize;
        const newest = this.logHead * bandCount;
        for (let b = 0; b < bandCount; ++b) logRing[newest + b] = Math.log1p(LogGain * band[b]);
        if (this.logFilled < ringSize) this.logFilled++;
        // a tick with no time (dt 0, a duplicate) or a bad dt keeps the last lag and span: they follow the frame rate, not one tick
        const timed = Number.isFinite(dtMs) && dtMs > 0;
        if (timed) this.lag = Math.max(1, Math.min(MaxFluxLag, Math.round(FluxLagMs / Math.max(dtMs, 1))));
        const lag = this.lag;
        let flux = 0;
        if (this.logFilled > lag) {
            const old = ((this.logHead - lag + ringSize) % ringSize) * bandCount;
            for (let b = 0; b < bandCount; ++b) {
                let ref = 0;
                for (let k = Math.max(0, b - this.maxFilterHalfWidth), kl = Math.min(bandCount - 1, b + this.maxFilterHalfWidth); k <= kl; ++k) {
                    if (logRing[old + k] > ref) ref = logRing[old + k];
                }
                const d = logRing[newest + b] - ref;
                if (d > 0) flux += d;
            }
        }
        this.values.onsetFlux = 1 - Math.exp(-this.fluxGain * flux / bandCount);

        // the history, then each band: the time median is the harmonic estimate, the frequency median the percussive one
        this.historyHead = (this.historyHead + 1) % HistoryFrames;
        for (let b = 0; b < bandCount; ++b) history[this.historyHead * bandCount + b] = band[b];
        if (this.historyFilled < HistoryFrames) this.historyFilled++;
        // the median spans the same time at any frame rate; only the frames seen so far count
        if (timed) this.spanWanted = Math.max(MinHistoryFrames, Math.min(HistoryFrames, Math.round(HistoryMs / Math.max(dtMs, 1))));
        this.historySpan = Math.min(this.historyFilled, this.spanWanted);
        let pSum = 0, hSum = 0;
        for (let b = 0; b < bandCount; ++b) {
            const h = this.timeMedian(b);
            const p = this.frequencyMedian(b);
            const mask = (h * h) / (h * h + p * p + Eps);
            const m = band[b];
            hSum += (m * mask) * (m * mask);
            pSum += (m * (1 - mask)) * (m * (1 - mask));
        }
        this.values.percussive = 1 - Math.exp(-this.levelGain * Math.sqrt(pSum / bandCount));
        this.values.harmonic = 1 - Math.exp(-this.levelGain * Math.sqrt(hSum / bandCount));
        return this.values;
    }

    private timeMedian(b: number) {
        const n = this.historySpan, s = this.scratch;
        // the newest `n` frames, the head being the newest
        for (let i = 0; i < n; ++i) s[i] = this.history[((this.historyHead - i + HistoryFrames) % HistoryFrames) * this.bandCount + b];
        return median(s, n);
    }

    private frequencyMedian(b: number) {
        const s = this.scratch;
        const lo = Math.max(0, b - FrequencyHalfWidth), hi = Math.min(this.bandCount - 1, b + FrequencyHalfWidth);
        for (let k = lo; k <= hi; ++k) s[k - lo] = this.band[k];
        return median(s, hi - lo + 1);
    }
}

/** the median of the first `n` of `s` (sorted in place, by insertion: n is small) */
function median(s: Float32Array, n: number) {
    for (let i = 1; i < n; ++i) {
        const v = s[i];
        let j = i - 1;
        while (j >= 0 && s[j] > v) { s[j + 1] = s[j]; j--; }
        s[j + 1] = v;
    }
    return s[n >> 1];
}
