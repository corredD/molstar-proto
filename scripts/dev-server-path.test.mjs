/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The dev server's request-to-file rule (scripts/dev-server-path.mjs). Run: `node --test scripts/dev-server-path.test.mjs`.
 */

import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as path from 'node:path';
import { resolveRequestPath, listenHost } from './dev-server-path.mjs';

const root = path.resolve('/tmp/repo');

test('a path inside the root resolves to its file', () => {
    assert.deepEqual(resolveRequestPath(root, '/build/virus-on-the-rock/index.html'), { file: path.join(root, 'build/virus-on-the-rock/index.html') });
});

test('the root path opens the VotR page', () => {
    assert.deepEqual(resolveRequestPath(root, '/'), { file: path.join(root, 'build/virus-on-the-rock') });
});

test('an encoded slash cannot climb out of the root', () => {
    // `..%2f` survives URL parsing and became `/etc/hosts` after decodeURIComponent (Ludo, 2026-12-03)
    assert.deepEqual(resolveRequestPath(root, '/..%2f..%2f..%2f..%2fetc%2fhosts'), { status: 403 });
    assert.deepEqual(resolveRequestPath(root, '/build/..%2f..%2f..%2fsecret'), { status: 403 });
});

test('an encoded backslash or a sibling folder with the same prefix cannot escape', () => {
    assert.deepEqual(resolveRequestPath(root, '/..%2frepo-other%2ffile'), { status: 403 });
    assert.deepEqual(resolveRequestPath(root, '/%2e%2e%2f%2e%2e%2fetc%2fhosts'), { status: 403 });
});

test('plain dot segments are normalised by the URL parser and stay inside', () => {
    assert.deepEqual(resolveRequestPath(root, '/build/../../etc/hosts'), { file: path.join(root, 'etc/hosts') });
});

test('a file whose name starts with two dots stays served', () => {
    assert.deepEqual(resolveRequestPath(root, '/build/..notes.txt'), { file: path.join(root, 'build/..notes.txt') });
});

test('a malformed escape is a 400, not a throw', () => {
    assert.deepEqual(resolveRequestPath(root, '/%E0%A4%A'), { status: 400 });
    assert.deepEqual(resolveRequestPath(root, '/%'), { status: 400 });
});

test('a NUL byte is refused', () => {
    assert.deepEqual(resolveRequestPath(root, '/build/a%00.html'), { status: 400 });
});

test('the server listens on this machine only unless --host asks for the network', () => {
    assert.equal(listenHost(false), '127.0.0.1');
    assert.equal(listenHost(undefined), '127.0.0.1');
    assert.equal(listenHost(true), '0.0.0.0');
});
