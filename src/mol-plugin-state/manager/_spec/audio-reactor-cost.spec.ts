/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The reactor's cost per frame: a micro-benchmark, run with REACTOR_BENCH=1 (it prints microseconds per analyze() call
 * on a fixed noisy-plus-tone buffer at the Burst analysis settings). Skipped otherwise: timings do not belong in CI.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioReactor } from '../audio-reactor';
import { getAudioReactivePreset } from '../../helpers/audio-reactive-presets';

const run = process.env.REACTOR_BENCH ? describe : describe.skip;

run('reactor cost per frame', () => {
    it('analyze(): microseconds per call', () => {
        const a = getAudioReactivePreset('drums-bass-burst').analysis;
        const reactor = new AudioReactor({ fftSize: a.fftSize, analysisSampleRate: a.analysisSampleRate, beatThreshold: a.beatThreshold });
        const sr = 48000, n = 2048;
        const buf = new Float32Array(n);
        let seed = 1;
        for (let i = 0; i < n; i++) {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            buf[i] = 0.3 * Math.sin(2 * Math.PI * 440 * i / sr) + 0.2 * (seed / 4294967296 - 0.5);
        }
        for (let i = 0; i < 2000; i++) reactor.analyze(buf, sr, 1000 / 60);
        const rounds = 5, calls = 10000, us: number[] = [];
        for (let r = 0; r < rounds; r++) {
            const t0 = process.hrtime.bigint();
            for (let i = 0; i < calls; i++) reactor.analyze(buf, sr, 1000 / 60);
            us.push(Number(process.hrtime.bigint() - t0) / 1000 / calls);
        }
        us.sort((x, y) => x - y);
        console.log(`reactor analyze: median ${us[2].toFixed(1)} us/frame (min ${us[0].toFixed(1)}, max ${us[4].toFixed(1)})`);
        expect(us[2]).toBeGreaterThan(0);
    }, 120000);
});
