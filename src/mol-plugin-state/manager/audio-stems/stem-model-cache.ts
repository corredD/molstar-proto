/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The stem models' weight files kept in the browser's Cache Storage, keyed by their full URL: a model turned off and on
 * again, or after a reload, is read from disk and not downloaded again. Only the pinned remote URLs (isPinnedStemModelUrl)
 * are kept: they never change their content, so an entry never goes stale; a bumped pin leaves the old entries until
 * the cache is cleared.
 */

export const StemModelCacheName = 'votr-stem-models-v1';

export type StemModelCachePorts = {
    /** undefined where Cache Storage is not (an insecure context): every load is then a plain fetch */
    caches?: Pick<CacheStorage, 'open' | 'delete'>,
    /** `reload`: past the HTTP cache too */
    fetch: (url: string, reload: boolean) => Promise<Pick<Response, 'ok' | 'status' | 'arrayBuffer'>>,
    /** which URLs are kept: the pinned remote ones; files next to the app are the HTTP cache's and a rebuild's */
    shouldCache: (url: string) => boolean,
};

/**
 * The bytes of `url`: from the cache if it has them (not with `fresh`: fetched again, and the entry replaced, for bytes
 * the model runtime refused), else fetched, and kept only when whole (a good status, the body read to its end: a body
 * cut short rejects). A cache that cannot be opened or written (quota, private browsing) costs the cache, not the load.
 */
export type StemModelBytes = { bytes: Uint8Array, /** from the cache: a refused entry is worth fetching again */ cached: boolean };

export async function loadModelBytes(url: string, ports: StemModelCachePorts, fresh = false): Promise<StemModelBytes> {
    let cache: Cache | undefined;
    if (ports.caches && ports.shouldCache(url)) {
        try {
            cache = await ports.caches.open(StemModelCacheName);
            const hit = await cache.match(url);
            if (hit && !fresh) return { bytes: new Uint8Array(await hit.arrayBuffer()), cached: true };
        } catch (e) { /* no usable cache: fetch */ }
    }
    const res = await ports.fetch(url, fresh);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (cache) {
        try {
            await cache.put(url, new Response(bytes));
        } catch (e) { /* quota: used this time, downloaded again the next */ }
    }
    return { bytes, cached: false };
}

/** Forgets every cached model file; true if there was a cache to delete */
export function clearStemModelCache(caches: Pick<CacheStorage, 'delete'> | undefined): Promise<boolean> {
    return caches ? caches.delete(StemModelCacheName) : Promise.resolve(false);
}
