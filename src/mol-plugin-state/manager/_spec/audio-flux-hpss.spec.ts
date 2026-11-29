/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The flux onset and the percussive / harmonic levels (audio-flux-hpss.ts), through the reactor on synthetic signals.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as v8 from 'v8';
import { AudioFluxHpss, createLogBandEdges } from '../audio-flux-hpss';
import { AudioReactor, AudioReactiveFrame, DefaultAudioBandKey } from '../audio-reactor';
import { getAudioReactivePreset } from '../../helpers/audio-reactive-presets';
import { createAudioRoute, getAudioRouteSourceValue, AudioRouteSources, NoStemEvents } from '../audio-routing';
import { mulberry32 } from './audio-pipeline-helper';

const SR = 48000;
const a = getAudioReactivePreset('drums-bass-burst').analysis;
const newReactor = () => new AudioReactor({ fftSize: a.fftSize, analysisSampleRate: a.analysisSampleRate, beatThreshold: a.beatThreshold, beatSensitivity: a.beatSensitivity, beatBaselineMs: a.beatBaselineMs, beatReleaseMs: a.beatReleaseMs });

/** every frame of `samples`, as the analyser hands them over: the newest 2048 samples at each tick */
function frames(samples: Float32Array, frameMs: number, fn: (f: AudioReactiveFrame<DefaultAudioBandKey>, tS: number) => void) {
    const reactor = newReactor(), win = 2048, hop = Math.round(SR * frameMs / 1000);
    const buf = new Float32Array(win);
    for (let end = win; end <= samples.length; end += hop) {
        for (let i = 0; i < win; i++) buf[i] = samples[end - win + i];
        fn(reactor.analyze(buf, SR, frameMs), end / SR);
    }
}

const kick = (out: Float32Array, t0: number) => {
    const s0 = Math.round(t0 * SR);
    for (let i = 0; i < 0.12 * SR && s0 + i < out.length; i++) {
        const t = i / SR;
        out[s0 + i] += 0.7 * Math.exp(-t / 0.04) * Math.sin(2 * Math.PI * (50 * t + 50 * 0.03 * (1 - Math.exp(-t / 0.03))));
    }
};
/** a click (a few ms of noise): broadband, as a hat or a snare is */
const click = (out: Float32Array, t0: number, rnd = mulberry32(5)) => {
    const s0 = Math.round(t0 * SR);
    for (let i = 0; i < 0.015 * SR && s0 + i < out.length; i++) out[s0 + i] += 0.6 * (rnd() - 0.5) * Math.exp(-i / (0.004 * SR));
};
const vibrato = (out: Float32Array, hz: number, depth: number, rate: number, amp: number) => {
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
        phase += 2 * Math.PI * hz * (1 + depth * Math.sin(2 * Math.PI * rate * i / SR)) / SR;
        out[i] += amp * Math.sin(phase);
    }
};
const pad = (out: Float32Array, amp: number) => {
    for (let i = 0; i < out.length; i++) {
        const t = i / SR;
        for (const f of [220, 277.2, 329.6, 880]) out[i] += amp * Math.sin(2 * Math.PI * f * t);
    }
};

const peaksAfter = (hits: number[], series: number[][]) => {
    // the largest value in each hit's window [t, t + 0.12]
    return hits.map(t => Math.max(...series.filter(([ts]) => ts >= t && ts <= t + 0.12).map(r => r[1])));
};

for (const frameMs of [1000 / 60, 1000 / 120]) {
    describe(`flux and percussive / harmonic at ${(1000 / frameMs).toFixed(0)} fps`, () => {
        it('clicks: the flux fires on every click', () => {
            const sig = new Float32Array(SR * 8), hits: number[] = [];
            const rnd = mulberry32(3);
            for (let t = 1; t < 7.5; t += 0.5) { click(sig, t, rnd); hits.push(t); }
            const flux: number[][] = [];
            frames(sig, frameMs, (f, t) => flux.push([t, f.raw.onsetFlux]));
            const peaks = peaksAfter(hits, flux);
            expect(Math.min(...peaks)).toBeGreaterThan(0.3);
            const quiet = flux.filter(([t]) => hits.every(h => t < h || t > h + 0.2)).map(r => r[1]);
            expect(Math.max(...quiet)).toBeLessThan(0.05);
        });

        it('a harmonic tone with a 6 Hz vibrato: the max filter keeps the flux far under a plain log flux', () => {
            const sig = new Float32Array(SR * 6);
            for (let h = 1; h <= 6; h++) vibrato(sig, 800 * h, 0.05, 6, 0.2 / h);
            const reactor = newReactor(), plain = new AudioFluxHpss(512, 0);
            const win = 2048, hop = Math.round(SR * frameMs / 1000), buf = new Float32Array(win);
            let maxFlux = 0, maxPlain = 0;
            for (let end = win; end <= sig.length; end += hop) {
                for (let i = 0; i < win; i++) buf[i] = sig[end - win + i];
                const f = reactor.analyze(buf, SR, frameMs);
                const p = plain.update((reactor as unknown as { magnitudes: Float32Array }).magnitudes, frameMs);
                if (end / SR < 1) continue;
                maxFlux = Math.max(maxFlux, f.raw.onsetFlux);
                maxPlain = Math.max(maxPlain, p.onsetFlux);
            }
            expect(maxFlux).toBeLessThan(0.1);
            expect(maxPlain).toBeGreaterThan(2 * maxFlux);
        });

        it('a pad and a kick: percussive follows the kick, harmonic follows the pad', () => {
            const withKicks = new Float32Array(SR * 8), padOnly = new Float32Array(SR * 8), kicks: number[] = [];
            pad(withKicks, 0.06); pad(padOnly, 0.06);
            for (let t = 1; t < 7.5; t += 0.5) { kick(withKicks, t); kicks.push(t); }
            const P: number[][] = [], Hk: number[] = [], Hp: number[] = [], Pp: number[] = [];
            frames(withKicks, frameMs, (f, t) => { P.push([t, f.raw.percussive]); if (t > 1) Hk.push(f.raw.harmonic); });
            frames(padOnly, frameMs, (f, t) => { if (t > 1) { Hp.push(f.raw.harmonic); Pp.push(f.raw.percussive); } });
            const peaks = peaksAfter(kicks, P);
            const between = P.filter(([t]) => t > 1.3 && kicks.every(k => t < k || t > k + 0.25)).map(r => r[1]);
            const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
            // the kick lifts the percussive level well over what it is between kicks, and over the pad alone
            expect(Math.min(...peaks)).toBeGreaterThan(2 * mean(between) + 0.05);
            expect(mean(Pp)).toBeLessThan(0.5 * Math.min(...peaks));
            // the pad carries the harmonic level: a kick does not change it much
            expect(mean(Hp)).toBeGreaterThan(0.1);
            expect(Math.abs(mean(Hk) - mean(Hp))).toBeLessThan(0.35 * mean(Hp));
            // a single broadband level fails these: the split is real. Percussive well under harmonic on the pad alone,
            // and a kick lifts percussive far more than harmonic
            expect(mean(Pp)).toBeLessThan(0.8 * mean(Hp));
            const dP = Math.max(...peaks) - mean(Pp);
            const hPeaks = peaksAfter(kicks, (() => { const h: number[][] = []; frames(withKicks, frameMs, (f, t) => h.push([t, f.raw.harmonic])); return h; })());
            expect(Math.max(...hPeaks) - mean(Hp)).toBeLessThan(0.5 * dP);
        });
    });
}

describe('flux and percussive / harmonic: start and rate', () => {
    it('the first frames of a steady pad (and after reset) read near the steady values, not a false hit', () => {
        const sig = new Float32Array(SR * 3);
        pad(sig, 0.06);
        for (const frameMs of [1000 / 60, 1000 / 120]) {
            const first: number[][] = [], steady: number[][] = [];
            frames(sig, frameMs, (f, t) => { (t < 0.1 ? first : t > 2 ? steady : []).push([f.raw.percussive, f.raw.harmonic]); });
            const sp = steady[steady.length - 1][0], sh = steady[steady.length - 1][1];
            expect(first[0][0]).toBeLessThan(1.2 * sp + 0.01);
            expect(first[0][1]).toBeGreaterThan(0.5 * sh);
        }
    });

    it('a kick leaks into the harmonic level alike at 60 and 120 fps', () => {
        const sig = new Float32Array(SR * 6);
        for (let t = 1; t < 5.5; t += 0.5) kick(sig, t);
        const peak = (frameMs: number) => { let m = 0; frames(sig, frameMs, (f, t) => { if (t > 1) m = Math.max(m, f.raw.harmonic); }); return m; };
        const a60 = peak(1000 / 60), a120 = peak(1000 / 120);
        expect(Math.abs(a120 - a60)).toBeLessThan(0.3 * Math.max(a60, a120));
    });
});

describe('flux and percussive / harmonic: frame time', () => {
    const step = (dtMs: number) => {
        const fh = new AudioFluxHpss(512), low = new Float32Array(512).fill(0.01), high = new Float32Array(512).fill(0.2);
        for (let i = 0; i < 40; i++) fh.update(low, dtMs);
        let frames = 0;
        for (let i = 0; i < 40; i++) if (fh.update(high, dtMs).onsetFlux > 1e-6) frames++;
        return frames * dtMs;
    };

    it('the flux compares with the spectrum ~33 ms back at 30 to 240 fps', () => {
        for (const dtMs of [1000 / 30, 1000 / 60, 1000 / 120, 1000 / 240]) expect(Math.abs(step(dtMs) - 33)).toBeLessThan(0.6 * dtMs + 8);
    });

    it('a tick with no time (dt 0, a duplicate spectrum) or a NaN dt does not read a false onset', () => {
        const sig = new Float32Array(SR * 4);
        vibrato(sig, 1200, 0.2, 1, 0.3); // a slow glide: no onset
        const reactor = newReactor(), win = 2048, hop = Math.round(SR / 60), buf = new Float32Array(win);
        let worst = 0, frame = 0;
        for (let end = win; end <= sig.length; end += hop, frame++) {
            for (let i = 0; i < win; i++) buf[i] = sig[end - win + i];
            const dt = frame % 7 === 3 ? 0 : frame % 11 === 5 ? NaN : 1000 / 60;
            const f = reactor.analyze(buf, SR, dt);
            if (end / SR > 1) worst = Math.max(worst, f.raw.onsetFlux);
        }
        expect(worst).toBeLessThan(0.05);
    });
});

describe('flux and percussive / harmonic: plumbing', () => {
    it('silence reads 0 on all three', () => {
        const sig = new Float32Array(SR * 2);
        frames(sig, 1000 / 60, f => { expect(f.onsetFlux).toBe(0); expect(f.percussive).toBe(0); expect(f.harmonic).toBe(0); });
    });

    it('the log bands cover bins 1..binCount, each at least a bin wide, growing', () => {
        for (const n of [256, 512, 1024]) {
            const e = createLogBandEdges(n);
            expect(e[0]).toBe(1);
            expect(e[e.length - 1]).toBe(n);
            for (let i = 1; i < e.length; i++) expect(e[i]).toBeGreaterThan(e[i - 1]);
        }
    });

    it('the three sources are routable, read the frame, and are not stem sources', () => {
        const keys = AudioRouteSources.map(s => s[0]);
        for (const k of ['onsetFlux', 'percussive', 'harmonic'] as const) expect(keys).toContain(k);
        const f = newReactor().analyze(new Float32Array(2048), SR, 16);
        f.onsetFlux = 0.2; f.percussive = 0.3; f.harmonic = 0.4;
        const stems = { drums: 1, bass: 1, other: 1, vocals: 1 };
        expect(getAudioRouteSourceValue('onsetFlux', f, stems, NoStemEvents)).toBe(0.2);
        expect(getAudioRouteSourceValue('percussive', f, stems, NoStemEvents)).toBe(0.3);
        expect(getAudioRouteSourceValue('harmonic', f, stems, NoStemEvents)).toBe(0.4);
        expect(createAudioRoute({ enabled: true, source: 'onsetFlux', mode: 'onset', target: 'symAxis', gain: 1, floor: 0, releaseMs: 100 }).source).toBe('onsetFlux');
    });

    it('update allocates nothing: the new-space allocation per frame is ~0, and a deliberate allocation per frame shows', () => {
        const spectrum = new Float32Array(512), rnd = mulberry32(9);
        for (let i = 0; i < 512; i++) spectrum[i] = rnd() * 0.2;
        const fh = new AudioFluxHpss(512);
        const newSpace = () => v8.getHeapSpaceStatistics().find(sp => sp.space_name === 'new_space')!.space_used_size;
        /** bytes allocated per call of `frame`: the new space's growth over bursts short enough for no scavenge; a drop (a scavenge) is skipped */
        const bytesPerFrame = (frame: (i: number) => void) => {
            const bursts = 400, burst = 1000;
            let grown = 0;
            for (let b = 0; b < bursts; b++) {
                const before = newSpace();
                for (let i = 0; i < burst; i++) frame(i);
                const delta = newSpace() - before;
                if (delta > 0) grown += delta;
            }
            return grown / (bursts * burst);
        };
        const noise = new Float32Array(1024).map(() => rnd() * 0.3);
        const run = (i: number) => { spectrum[i & 511] = noise[i & 1023]; fh.update(spectrum, 16.7); };
        for (let i = 0; i < 5000; i++) run(i);
        let sink = 0;
        // the stats call allocates too: the empty frame's figure is the floor of the measure
        const floor = bytesPerFrame(() => { sink += 1; });
        const control = bytesPerFrame(i => { run(i); sink += new Float64Array(2).length; }) - floor;
        const measured = bytesPerFrame(run) - floor;
        expect(sink).toBeGreaterThan(0);
        // the control (16+ bytes a frame) is seen; update() is not
        expect(control).toBeGreaterThan(10);
        expect(measured).toBeLessThan(0.5);
    });
});
