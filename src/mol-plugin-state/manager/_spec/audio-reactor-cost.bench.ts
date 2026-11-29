/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The reactor's cost per frame: microseconds per `analyze()` call on a fixed tone-plus-noise buffer at the Burst
 * analysis settings (fft 1024 at 24 kHz, a 48 kHz input). Not a jest spec (ts-jest adds ~30x to the figure); bundle and
 * run it with node, on a quiet machine, before and after a change to the reactor:
 *
 *   npx esbuild src/mol-plugin-state/manager/_spec/audio-reactor-cost.bench.ts --bundle --platform=node --outfile=/tmp/bench.js && node /tmp/bench.js
 *
 * (for a "before": bundle the base from a separate worktree; the stash stack is shared by every lane).
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioReactor } from '../audio-reactor';

const reactor = new AudioReactor({ fftSize: 1024, analysisSampleRate: 24000, beatThreshold: 1.1 });
const sr = 48000, n = 2048, buf = new Float32Array(n);
let seed = 1;
for (let i = 0; i < n; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    buf[i] = 0.3 * Math.sin(2 * Math.PI * 440 * i / sr) + 0.2 * (seed / 4294967296 - 0.5);
}
for (let i = 0; i < 5000; i++) reactor.analyze(buf, sr, 1000 / 60);
const us: number[] = [];
for (let r = 0; r < 7; r++) {
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < 20000; i++) reactor.analyze(buf, sr, 1000 / 60);
    us.push(Number(process.hrtime.bigint() - t0) / 1000 / 20000);
}
us.sort((a, b) => a - b);
console.log(`reactor analyze: median ${us[3].toFixed(2)} us/frame (min ${us[0].toFixed(2)}, max ${us[6].toFixed(2)})`);
