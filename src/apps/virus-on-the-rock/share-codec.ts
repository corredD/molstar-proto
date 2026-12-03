/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The share link's wire format, with no dependency on the plugin: base64url of the deflated JSON, in a `#p=` fragment.
 * Split from share-link.ts (lane preset-gallery) so the gallery page, which builds a link per preset, does not pull the
 * plugin into its bundle; share-link.ts re-exports it.
 */

export const ShareVersion = 1;
/** the fragment's key: a hash without it is not a shared link (an anchor, someone else's) */
export const ShareKey = 'p=';

/** base64url: base64 with `-` and `_` for `+` and `/`, no `=` padding. In chunks: one spread argument per byte overflows the stack */
export function toBase64Url(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** throws on a character outside the alphabet or an impossible length (a cut in the wrong place) */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
    if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url');
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

export class ShareSizeError extends Error {}

/** bytes through a (de)compression stream, at most `maxBytes` out. Read in a loop: a truncated input rejects here, not unhandled */
export async function pipeBytes(bytes: Uint8Array<ArrayBuffer>, transform: CompressionStream | DecompressionStream, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
    const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > maxBytes) {
            await reader.cancel();
            throw new ShareSizeError();
        }
        chunks.push(value);
    }
    const out = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}

/** the payload of a `#p=` hash (with or without the `#`); undefined for any other hash. startsWith/slice: a `+` stays a `+` */
export function readShareFragment(hash: string): string | undefined {
    const body = hash.startsWith('#') ? hash.slice(1) : hash;
    return body.startsWith(ShareKey) ? body.slice(ShareKey.length) : void 0;
}

/** any JSON value as a `#p=` fragment; `encodeShareDocument` is the one the app uses */
export async function encodeSharePayload(value: unknown): Promise<string> {
    const json = new TextEncoder().encode(JSON.stringify(value));
    const deflated = await pipeBytes(json, new CompressionStream('deflate-raw'), Infinity);
    return `#${ShareKey}${toBase64Url(deflated)}`;
}
