/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The dev server's request-to-file rule, kept apart from build.mjs so it can be tested
 * (scripts/dev-server-path.test.mjs, `node --test`).
 *
 * The URL parser folds `..` segments (literal or `%2e`-encoded), but it keeps `%2f` encoded, so `/..%2f..%2fetc%2fhosts` reached the old
 * `decodeURIComponent` + `path.resolve` as `../../etc/hosts` and served any file the user can read, on every network
 * interface (Ludo, 2026-12-03). Now a decoded path must stay inside `root` (403 otherwise), a malformed escape or a
 * NUL is a 400 instead of a throw that killed the server, and the server listens on this machine unless `--host`.
 * Binding to 127.0.0.1 alone does not stop a web page that rebinds its own name to 127.0.0.1 (DNS rebinding) from reading
 * the repo through the browser, so without `--host` a request whose Host is not this machine's is refused (`hostAllowed`).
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
        const target = rawUrl || '/';
        // an origin-form target (`/...`, `//...` too) is a path: prefixing it keeps `//build/...` from parsing `build` as a host
        requestPath = decodeURIComponent(new URL(target.startsWith('/') ? `http://localhost${target}` : target).pathname);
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


const LocalHostNames = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether to answer a request with this `Host` header: any, when `--host` opened the server to the network; otherwise
 * only `localhost`, `127.0.0.1` or `[::1]`, with or without a port (a DNS-rebound page sends its own name).
 */
export function hostAllowed(hostHeader, openToNetwork) {
    if (openToNetwork) return true;
    if (!hostHeader) return false;
    const host = hostHeader.toLowerCase();
    const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
    return LocalHostNames.has(name);
}
