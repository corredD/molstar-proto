/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * `AudioReactor.setParams` keeps the running analysis unless the FFT layout changes: an axis-cycle step, a slider move
 * or a preset re-sends the params every few beats, and a reset there zeroed every band envelope (a visible dip) and the
 * beat baseline.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioReactor } from '../audio-reactor';

const sr = 48000;

function tone(n: number) {
    const buf = new Float32Array(n);
    let seed = 1;
    for (let i = 0; i < n; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        buf[i] = 0.3 * Math.sin(2 * Math.PI * 110 * i / sr) + 0.2 * (seed / 4294967296 - 0.5);
    }
    return buf;
}

function warm(reactor: AudioReactor) {
    const buf = tone(4096);
    for (let i = 0; i < 120; i++) reactor.analyze(buf, sr, 1000 / 60);
    return buf;
}

describe('AudioReactor.setParams', () => {
    it('the same params keep the band envelopes', () => {
        const reactor = new AudioReactor({ fftSize: 1024, analysisSampleRate: 24000 });
        const buf = warm(reactor);
        const before = reactor.analyze(buf, sr, 1000 / 60).frequencyBands.bass;
        expect(before).toBeGreaterThan(0.1);
        reactor.setParams({ ...reactor.getParams() });
        const after = reactor.analyze(buf, sr, 1000 / 60);
        expect(after.frequencyBands.bass).toBeGreaterThan(before * 0.9);
        expect(after.beatIntensity).toBeLessThan(0.05);
    });

    it('a scalar change applies in place, without a reset', () => {
        const reactor = new AudioReactor({ fftSize: 1024, analysisSampleRate: 24000 });
        const control = new AudioReactor({ fftSize: 1024, analysisSampleRate: 24000 });
        const buf = warm(reactor);
        warm(control);
        const before = reactor.analyze(buf, sr, 1000 / 60).frequencyBands.bass;
        control.analyze(buf, sr, 1000 / 60);
        reactor.setParams({ bandNormalizationGain: reactor.getParams().bandNormalizationGain * 0.25 });
        // no reset: the first frame after still starts from the running envelope, not from 0
        const first = reactor.analyze(buf, sr, 1000 / 60).frequencyBands.bass;
        expect(first).toBeGreaterThan(before * 0.6);
        // the new gain is read: the envelope settles lower than the control's
        let level = first, reference = 0;
        for (let i = 0; i < 60; i++) {
            level = reactor.analyze(buf, sr, 1000 / 60).frequencyBands.bass;
            reference = control.analyze(buf, sr, 1000 / 60).frequencyBands.bass;
        }
        expect(level).toBeLessThan(reference * 0.8);
    });

    it('an FFT size change rebuilds and resets', () => {
        const reactor = new AudioReactor({ fftSize: 1024, analysisSampleRate: 24000 });
        const buf = warm(reactor);
        const before = reactor.analyze(buf, sr, 1000 / 60).frequencyBands.bass;
        reactor.setParams({ fftSize: 2048 });
        expect(reactor.analyze(buf, sr, 1000 / 60).frequencyBands.bass).toBeLessThan(before * 0.7);
    });
});
