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
import { resolveRequestPath, listenHost, hostAllowed } from './dev-server-path.mjs';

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

test('a sibling folder with the same prefix or encoded dots cannot escape', () => {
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

test('an encoded backslash and a double-encoded slash stay inside the root (review S3)', () => {
    for (const url of ['/..%5c..%5cetc%5chosts', '/..%252f..%252fetc%252fhosts']) {
        const r = resolveRequestPath(root, url);
        const rel = r.file ? path.relative(root, r.file) : '..';
        assert.ok(rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel), `${url} -> ${JSON.stringify(r)}`);
    }
});

test('a protocol-relative target is a path, not a host (review N6)', () => {
    assert.deepEqual(resolveRequestPath(root, '//build/virus-on-the-rock/index.html'), { file: path.join(root, 'build/virus-on-the-rock/index.html') });
});

test('without --host, only a local Host header is answered: a DNS-rebound page cannot read the repo (review S1)', () => {
    for (const h of ['localhost', 'localhost:1338', '127.0.0.1', '127.0.0.1:1338', '[::1]', '[::1]:1338', 'LOCALHOST:1338']) assert.equal(hostAllowed(h, false), true, h);
    for (const h of ['attacker.example', 'attacker.example:1338', '192.168.1.169:1338', '', undefined, 'localhost.attacker.example', '127.0.0.1.nip.io:1338']) assert.equal(hostAllowed(h, false), false, String(h));
    assert.equal(hostAllowed('192.168.1.169:1338', true), true);
});
