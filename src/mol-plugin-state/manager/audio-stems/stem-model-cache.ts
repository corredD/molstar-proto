/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The stem models' weight files kept in the browser's Cache Storage, keyed by their full URL: a model turned off and on
 * again, or after a reload, is read from disk and not downloaded again. The pinned remote URLs never change their
 * content, so an entry never goes stale.
 */

export const StemModelCacheName = 'votr-stem-models-v1';

export type StemModelCachePorts = {
    /** undefined where Cache Storage is not (an insecure context): every load is then a plain fetch */
    caches?: Pick<CacheStorage, 'open' | 'delete'>,
    fetch: (url: string) => Promise<Pick<Response, 'ok' | 'status' | 'headers' | 'arrayBuffer'>>,
    /** which URLs are kept: the pinned remote ones; files next to the app are the HTTP cache's and a rebuild's */
    shouldCache: (url: string) => boolean,
};

/**
 * The bytes of `url`: from the cache if it has them, else fetched, and kept only when whole (a good status, the body
 * read to its end, the length the server announced). A cache that cannot be opened or written (quota, private
 * browsing) costs the cache, not the load.
 */
export async function loadModelBytes(url: string, ports: StemModelCachePorts): Promise<Uint8Array> {
    let cache: Cache | undefined;
    if (ports.caches && ports.shouldCache(url)) {
        try {
            cache = await ports.caches.open(StemModelCacheName);
            const hit = await cache.match(url);
            if (hit) return new Uint8Array(await hit.arrayBuffer());
        } catch (e) { /* no usable cache: fetch */ }
    }
    const res = await ports.fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    // a compressed body's announced length is not the bytes' length
    const announced = Number(res.headers.get('content-length'));
    if (!res.headers.get('content-encoding') && announced > 0 && announced !== bytes.byteLength) {
        throw new Error(`${url}: ${bytes.byteLength} of ${announced} bytes`);
    }
    if (cache) {
        try {
            await cache.put(url, new Response(bytes));
        } catch (e) { /* quota: used this time, downloaded again the next */ }
    }
    return bytes;
}

/** Forgets every cached model file; true if there was a cache to delete */
export function clearStemModelCache(caches: Pick<CacheStorage, 'delete'> | undefined): Promise<boolean> {
    return caches ? caches.delete(StemModelCacheName) : Promise.resolve(false);
}
