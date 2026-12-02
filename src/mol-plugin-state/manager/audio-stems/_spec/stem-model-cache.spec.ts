/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { clearStemModelCache, loadModelBytes, StemModelCacheName, StemModelCachePorts } from '../stem-model-cache';
import { StemModels } from '../stem-models';

const URL1 = 'https://huggingface.co/x/resolve/abc/model.onnx';

/** a Map-backed Cache Storage and a fetch that counts its calls */
function fakes(opts: { status?: number, headers?: Record<string, string>, body?: () => Promise<ArrayBuffer>, putThrows?: boolean, noCaches?: boolean } = {}) {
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
                headers: new Headers(opts.headers ?? {}),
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
        expect(Array.from(await loadModelBytes(URL1, ports))).toEqual([1, 2, 3]);
        expect(stored.has(URL1)).toBe(true);
        expect(Array.from(await loadModelBytes(URL1, ports))).toEqual([1, 2, 3]);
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

    it('fewer bytes than the server announced are not stored, nor returned', async () => {
        const { ports, stored } = fakes({ headers: { 'content-length': '10' } });
        await expect(loadModelBytes(URL1, ports)).rejects.toThrow('3 of 10');
        expect(stored.size).toBe(0);
    });

    it('a quota error on put still returns the bytes', async () => {
        const { ports } = fakes({ putThrows: true });
        expect(Array.from(await loadModelBytes(URL1, ports))).toEqual([1, 2, 3]);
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

    it('the remote URLs are pinned to a commit, not a branch', () => {
        for (const m of Object.values(StemModels)) expect(m.remoteBaseUrl).toMatch(/\/resolve\/[0-9a-f]{40}\/$/);
    });
});
