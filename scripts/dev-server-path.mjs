/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The dev server's request-to-file rule, kept apart from build.mjs so it can be tested
 * (scripts/dev-server-path.test.mjs, `node --test`).
 *
 * The URL parser folds plain `..` segments, but it keeps `%2f` encoded, so `/..%2f..%2fetc%2fhosts` reached the old
 * `decodeURIComponent` + `path.resolve` as `../../etc/hosts` and served any file the user can read, on every network
 * interface (Ludo, 2026-12-03). Now a decoded path must stay inside `root` (403 otherwise), a malformed escape or a
 * NUL is a 400 instead of a throw that killed the server, and the server listens on this machine unless `--host`.
 */

import * as path from 'path';

/** the page `/` opens */
export const DefaultRequestPath = '/build/virus-on-the-rock/';

/**
 * The file a request names under `root`, or the status to answer: 400 for a URL that cannot be decoded (or holds a
 * NUL), 403 for a path that resolves outside `root`. Whether the file exists is the caller's to check (404).
 */
export function resolveRequestPath(root, rawUrl) {
    let requestPath;
    try {
        requestPath = decodeURIComponent(new URL(rawUrl || '/', 'http://localhost').pathname);
    } catch (e) {
        return { status: 400 };
    }
    if (requestPath.includes('\0')) return { status: 400 };
    if (requestPath === '/') requestPath = DefaultRequestPath;

    const base = path.resolve(root);
    const file = path.resolve(base, `.${requestPath}`);
    const relative = path.relative(base, file);
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return { status: 403 };
    return { file };
}

/** the address the server listens on: this machine only, unless `--host` asks for the network (a phone, a second machine) */
export function listenHost(host) {
    return host ? '0.0.0.0' : '127.0.0.1';
}

/** stub: today any Host is answered */
export function hostAllowed(hostHeader, openToNetwork) {
    return true;
}
