/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { createStemRunner, DemucsYieldEveryPieces } from '../stem-models';

/** HTDemucs' runner with fake onnxruntime sessions: how often it yields to the renderer between its 21 pieces */
describe('HTDemucs runner: yields to the renderer', () => {
    const pieces = 21, L = 343980;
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
        const manifest = { pieces: Array.from({ length: pieces }, (_, i) => ({ file: `p${i}.onnx`, inputs: ['mix'], outputs: ['x', 'xt'] })), outputs: { freq: 'x', time: 'xt' } };
        const g = globalThis as any, savedFetch = g.fetch;
        g.fetch = async () => ({ json: async () => manifest });
        return { ort, counter, restore: () => { g.fetch = savedFetch; } };
    }

    it('once every DemucsYieldEveryPieces pieces, not after each (each wait idles the GPU while the next piece is encoded)', async () => {
        const { ort, counter, restore } = fakes();
        try {
            const at: number[] = [];
            const runner = await createStemRunner('htdemucs', { ort, baseUrl: 'x/', executionProvider: 'webgpu', yieldToRenderer: async () => { at.push(counter.runs); } });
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
            const runner = await createStemRunner('htdemucs', { ort, baseUrl: 'x/', executionProvider: 'webgpu', yieldToRenderer: async () => { at.push(counter.runs); } });
            await runner.run(new Float32Array(L), new Float32Array(L), 0, false, true);
            expect(at).toEqual([]);
            expect(counter.runs).toBe(pieces);
            await runner.dispose();
        } finally {
            restore();
        }
    });
});
