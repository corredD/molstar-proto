/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { createStemRunner, createWarmStemRunner, DemucsYieldEveryPieces } from '../stem-models';

/** HTDemucs' runner with fake onnxruntime sessions: how often it yields to the renderer between its 21 pieces */
describe('HTDemucs runner: yields to the renderer', () => {
    const pieces = 21, L = 343980;
    const manifest = { pieces: Array.from({ length: pieces }, (_, i) => ({ file: `p${i}.onnx`, inputs: ['mix'], outputs: ['x', 'xt'] })), outputs: { freq: 'x', time: 'xt' } };
    // the manifest's bytes for every file: the fake sessions read none of the pieces
    const loadBytes = async () => new TextEncoder().encode(JSON.stringify(manifest));
    function fakes() {
        const tensor = (n: number) => ({ getData: async () => new Float32Array(n), dispose() { } });
        const counter = { runs: 0 };
        const ort: any = {
            Tensor: class { constructor(public type: string, public data: Float32Array, public dims: number[]) { } dispose() { } },
            InferenceSession: {
                create: async () => ({
                    run: async () => (counter.runs++, { x: tensor(4 * 4 * 2048 * 336), xt: tensor(4 * 2 * L) }),
                    release: async () => { },
                }),
            },
        };
        return { ort, counter, restore: () => { } };
    }

    it('once every DemucsYieldEveryPieces pieces, not after each (each wait idles the GPU while the next piece is encoded)', async () => {
        const { ort, counter, restore } = fakes();
        try {
            const at: number[] = [];
            const runner = await createStemRunner('htdemucs', { ort, baseUrl: 'x/', loadBytes, executionProvider: 'webgpu', yieldToRenderer: async () => { at.push(counter.runs); } });
            await runner.run(new Float32Array(L), new Float32Array(L));
            expect(DemucsYieldEveryPieces).toBeGreaterThan(1);
            // after the 3rd, 6th ... 18th piece the GPU is waited for; after the last one getData does it
            expect(at).toEqual([3, 6, 9, 12, 15, 18]);
            await runner.dispose();
        } finally {
            restore();
        }
    });

    it('not at all when it hurries (the stream is behind: the renderer waits, the audio does not)', async () => {
        const { ort, counter, restore } = fakes();
        try {
            const at: number[] = [];
            const runner = await createStemRunner('htdemucs', { ort, baseUrl: 'x/', loadBytes, executionProvider: 'webgpu', yieldToRenderer: async () => { at.push(counter.runs); } });
            await runner.run(new Float32Array(L), new Float32Array(L), 0, false, true);
            expect(at).toEqual([]);
            expect(counter.runs).toBe(pieces);
            await runner.dispose();
        } finally {
            restore();
        }
    });

    it('a warmed runner has run once on silence when it is handed over (the first real run is not the one that compiles the shaders)', async () => {
        const { ort, counter, restore } = fakes();
        try {
            const runner = await createWarmStemRunner('htdemucs', { ort, baseUrl: 'x/', loadBytes, executionProvider: 'webgpu', yieldToRenderer: async () => { } });
            expect(counter.runs).toBe(pieces);
            await runner.run(new Float32Array(L), new Float32Array(L));
            expect(counter.runs).toBe(2 * pieces);
            await runner.dispose();
        } finally {
            restore();
        }
    });

    it('a warm-up only where there are shaders to compile (WebGPU), and with the renderer pauses', async () => {
        const wasm = fakes();
        try {
            await createWarmStemRunner('htdemucs', { ort: wasm.ort, baseUrl: 'x/', loadBytes, executionProvider: 'wasm', yieldToRenderer: async () => { } });
            expect(wasm.counter.runs).toBe(0);
        } finally {
            wasm.restore();
        }
        const gpu = fakes();
        try {
            const at: number[] = [];
            await createWarmStemRunner('htdemucs', { ort: gpu.ort, baseUrl: 'x/', loadBytes, executionProvider: 'webgpu', yieldToRenderer: async () => { at.push(gpu.counter.runs); } });
            expect(at.length).toBeGreaterThan(0);
        } finally {
            gpu.restore();
        }
    });

    it('a warm-up that fails does not fail the load', async () => {
        const { ort, restore } = fakes();
        try {
            let n = 0;
            const create = ort.InferenceSession.create;
            ort.InferenceSession.create = async (...a: any[]) => {
                const s = await create(...a);
                return { ...s, run: async () => { if (n++ === 0) throw new Error('boom'); return s.run(); } };
            };
            const runner = await createWarmStemRunner('htdemucs', { ort, baseUrl: 'x/', loadBytes, executionProvider: 'webgpu', yieldToRenderer: async () => { } });
            expect(runner).toBeDefined();
            await runner.dispose();
        } finally {
            restore();
        }
    });
});
