/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { clearStemModelCache, loadModelBytes, StemModelCacheName, StemModelCachePorts } from '../stem-model-cache';
import { createStemRunner, isPinnedStemModelUrl, StemModels } from '../stem-models';

const URL1 = 'https://huggingface.co/x/resolve/abc/model.onnx';

/** a Map-backed Cache Storage and a fetch that counts its calls */
function fakes(opts: { status?: number, body?: () => Promise<ArrayBuffer>, putThrows?: boolean, noCaches?: boolean } = {}) {
    const stored = new Map<string, Uint8Array>();
    const names = new Map<string, Map<string, Uint8Array>>();
    const cache = {
        match: async (u: string) => stored.has(u) ? new Response(stored.get(u)) : undefined,
        put: async (u: string, r: Response) => {
            if (opts.putThrows) throw new DOMException('quota', 'QuotaExceededError');
            stored.set(u, new Uint8Array(await r.arrayBuffer()));
        },
    };
    const caches = {
        open: async (n: string) => { names.set(n, stored); return cache as unknown as Cache; },
        delete: async (n: string) => names.delete(n),
    };
    const calls: string[] = [];
    const ports: StemModelCachePorts = {
        caches: opts.noCaches ? undefined : caches,
        fetch: async (u) => {
            calls.push(u);
            const status = opts.status ?? 200;
            return {
                ok: status >= 200 && status < 300, status,
                                arrayBuffer: opts.body ?? (async () => new Uint8Array([1, 2, 3]).buffer),
            };
        },
        shouldCache: () => true,
    };
    return { ports, stored, names, calls };
}

describe('stem model cache', () => {
    it('a miss fetches once and stores; the next load makes no fetch', async () => {
        const { ports, stored, calls } = fakes();
        expect(Array.from((await loadModelBytes(URL1, ports)).bytes)).toEqual([1, 2, 3]);
        expect(stored.has(URL1)).toBe(true);
        expect(Array.from((await loadModelBytes(URL1, ports)).bytes)).toEqual([1, 2, 3]);
        expect(calls).toHaveLength(1);
    });

    it('a failed status throws and stores nothing', async () => {
        const { ports, stored } = fakes({ status: 404 });
        await expect(loadModelBytes(URL1, ports)).rejects.toThrow('404');
        expect(stored.size).toBe(0);
    });

    it('a body that fails midway is not stored', async () => {
        const { ports, stored } = fakes({ body: async () => { throw new TypeError('network error'); } });
        await expect(loadModelBytes(URL1, ports)).rejects.toThrow('network error');
        expect(stored.size).toBe(0);
    });

    it('a quota error on put still returns the bytes', async () => {
        const { ports } = fakes({ putThrows: true });
        expect(Array.from((await loadModelBytes(URL1, ports)).bytes)).toEqual([1, 2, 3]);
    });

    it('without Cache Storage it is a plain fetch each time', async () => {
        const { ports, calls } = fakes({ noCaches: true });
        await loadModelBytes(URL1, ports);
        await loadModelBytes(URL1, ports);
        expect(calls).toHaveLength(2);
    });

    it('a URL the app does not pin is not cached', async () => {
        const f = fakes();
        const ports = { ...f.ports, shouldCache: () => false };
        await loadModelBytes(URL1, ports);
        await loadModelBytes(URL1, ports);
        expect(f.calls).toHaveLength(2);
        expect(f.stored.size).toBe(0);
    });

    it('clear deletes the cache by its name', async () => {
        const { ports, names } = fakes();
        await loadModelBytes(URL1, ports);
        expect(names.has(StemModelCacheName)).toBe(true);
        expect(await clearStemModelCache(ports.caches)).toBe(true);
        expect(names.has(StemModelCacheName)).toBe(false);
        expect(await clearStemModelCache(undefined)).toBe(false);
    });

    it('fresh skips a cached entry and replaces it', async () => {
        const { ports, stored, calls } = fakes();
        stored.set(URL1, new Uint8Array([9, 9]));
        expect(Array.from((await loadModelBytes(URL1, ports)).bytes)).toEqual([9, 9]);
        expect(Array.from((await loadModelBytes(URL1, ports, true)).bytes)).toEqual([1, 2, 3]);
        expect(calls).toHaveLength(1);
        expect(Array.from(stored.get(URL1)!)).toEqual([1, 2, 3]);
    });

    it('only the pinned remote URLs are kept', () => {
        expect(isPinnedStemModelUrl(`${StemModels.htdemucs.remoteBaseUrl}htdemucs_p00.onnx`)).toBe(true);
        expect(isPinnedStemModelUrl('https://huggingface.co/monteslu/htdemucs-web-onnx/resolve/main/htdemucs_p00.onnx')).toBe(false);
        expect(isPinnedStemModelUrl('http://localhost:1338/models/stems/htdemucs/htdemucs_p00.onnx')).toBe(false);
    });

    it('a hit says it was cached; a fetch says not', async () => {
        const { ports } = fakes();
        expect((await loadModelBytes(URL1, ports)).cached).toBe(false);
        expect((await loadModelBytes(URL1, ports)).cached).toBe(true);
    });

    describe('a runtime that refuses bytes', () => {
        const run = (ort: any, loadBytes: any, id: 'scnet' | 'htdemucs' = 'scnet') => createStemRunner(id, { ort, baseUrl: 'x/', loadBytes, executionProvider: 'wasm', yieldToRenderer: async () => { } });
        const okOrt = (bad: number) => ({ InferenceSession: { create: async (b: Uint8Array) => { if (b[0] === bad) throw new Error('bad model'); return { release: async () => { } }; } } });

        it('cached bytes are fetched again once', async () => {
            const seen: boolean[] = [];
            await run(okOrt(0), async (_u: string, fresh?: boolean) => { seen.push(!!fresh); return { bytes: new Uint8Array([fresh ? 1 : 0]), cached: !fresh }; });
            expect(seen).toEqual([false, true]);
        });

        it('fresh or uncached bytes are not fetched again, and the runtime\'s error is kept', async () => {
            const seen: boolean[] = [];
            await expect(run(okOrt(0), async (_u: string, fresh?: boolean) => { seen.push(!!fresh); return { bytes: new Uint8Array([0]), cached: false }; })).rejects.toThrow('bad model');
            expect(seen).toEqual([false]);
        });

        it('a refetch that fails (offline) leaves the runtime\'s error', async () => {
            const loadBytes = async (_u: string, fresh?: boolean) => { if (fresh) throw new TypeError('Failed to fetch'); return { bytes: new Uint8Array([0]), cached: true }; };
            await expect(run(okOrt(0), loadBytes)).rejects.toThrow('bad model');
        });

        it('a cached manifest that is not JSON is fetched again too', async () => {
            const good = new TextEncoder().encode(JSON.stringify({ pieces: [] }));
            const seen: boolean[] = [];
            await run(okOrt(255), async (_u: string, fresh?: boolean) => { seen.push(!!fresh); return { bytes: fresh ? good : new TextEncoder().encode('<html>'), cached: !fresh }; }, 'htdemucs');
            expect(seen).toEqual([false, true]);
        });
    });

    it('the remote URLs are pinned to a commit, not a branch', () => {
        for (const m of Object.values(StemModels)) expect(m.remoteBaseUrl).toMatch(/\/resolve\/[0-9a-f]{40}\/$/);
    });

    it('each model states its download size, the size its description gives within 1% (a share of it is the download\'s progress)', () => {
        for (const m of Object.values(StemModels)) {
            // "4 x 19.7 MB" or "126 MB"
            const [, n, mb] = /(?:(\d+) x )?([\d.]+) MB/.exec(m.description)!;
            const stated = (n ? +n : 1) * +mb * 1e6;
            expect(Number.isInteger(m.downloadBytes)).toBe(true);
            expect(Math.abs(m.downloadBytes - stated) / stated).toBeLessThan(0.01);
        }
    });
});
