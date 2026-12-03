/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The dev server's request-to-file rule, kept apart from build.mjs so it can be tested.
 */

import * as path from 'path';

/** the page `/` opens */
export const DefaultRequestPath = '/build/virus-on-the-rock/';

/** the file a request names, under `root` (the server's logic as it was, before the fix) */
export function resolveRequestPath(root, rawUrl) {
    const url = new URL(rawUrl || '/', 'http://localhost');
    let requestPath = decodeURIComponent(url.pathname);
    if (requestPath === '/') requestPath = DefaultRequestPath;
    return { file: path.resolve(root, `.${requestPath}`) };
}

/** the address the server listens on */
export function listenHost(host) {
    return '0.0.0.0';
}
