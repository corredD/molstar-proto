# The dev server serves only the repo, on this machine (2026-12-03, lane `dev-server-safe`)

## Brief

- **Asked** (Ludo, 2026-12-03, "yes" to the fix): the dev server (`npm run dev`, `scripts/build.mjs`, 1338 and the lanes'
  ports) served any file the user can read through an encoded `../` (`%2f..`), on every network interface, and a bad `%`
  escape threw in the request handler. **Check:** `/..%2f..%2f..%2f..%2fetc%2fhosts` is 403; `/%E0%A4%A` is 400 and the
  server keeps answering; the LAN address does not answer; `localhost` does; `--host` opens it to the network on purpose.
- **Touches:** `scripts/build.mjs`, new `scripts/dev-server-path.mjs` and its `node --test` file, `_spec/core-changes.md`.
- **Size:** ~30 production lines. **Lane model:** coordinator (Opus), small.

## Built

- `scripts/dev-server-path.mjs`: `resolveRequestPath(root, url)` (a file, or 400 for an undecodable URL or a NUL, 403
  for a path outside `root`; containment by `path.relative`, so a sibling folder with the same prefix and a file named
  `..notes` are handled) and `listenHost(--host)` (`127.0.0.1`, or `0.0.0.0` with `--host`). `build.mjs` uses both;
  `--host`'s help says it now opens the server to the network.
- `scripts/dev-server-path.test.mjs`, 9 tests, red first on the old logic (5 failing, commit before the fix).
- Probed a real server on 1360: `/` 200, the page 200, the escape 403, a bad `%` 400 then `/` 200, a NUL 400, a missing
  file 404, the LAN address refused, `localhost` 200, listening on `127.0.0.1:1360`.

## Decided

- Contained in the repo root, not `build/` only: the apps fetch from paths beside the build (examples); the repo is the
  server's root as before. (Coordinator.)
- `--host` keeps its name and gains the meaning "serve on the network" (it only printed the addresses before).

## Learned

- The old crash on a bad escape was confirmed as a throw from `decodeURIComponent`, not by crashing a running server.
- Node's `URL` folds `..` segments, literal or `%2e`-encoded, but keeps `%2f` encoded in `pathname`: decoding after
  parsing reopens `..%2f`. (Corrected by the review, N5.)
- Binding to 127.0.0.1 is not enough on its own: a page that rebinds its own name to 127.0.0.1 (DNS rebinding) reads
  the server through the browser; the Host check closes it.

## Size

~70 production lines against ~30 (the Host check and the open-before-headers send took the room), tests ~80.

## Review

Reviewer (lane-reviewer, Opus): 0 must-fix, 4 should-fix, 4 nits; no containment escape found (raw-socket probes,
double encoding, backslashes, absolute-form targets, `path.win32` simulation). Each should-fix was re-probed by the
coordinator before its fix (the skeptic step: the reviewer's probes were concrete and re-ran).

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
| S1 a DNS-rebound page reads the repo through 127.0.0.1 (any Host answered) | should-fix | confirmed (curl with `Host: attacker.example` gave 200) | Host check, red test first |
| S2 an unreadable or vanished file ends the server (stream 'error' unhandled) | should-fix, pre-existing | confirmed (a `chmod 000` file) | headers once the file is open: 500, server keeps going |
| S3 the "encoded backslash" test had no backslash | should-fix | confirmed | `%5c` and `%252f` cases added |
| S4 `node --test 'scripts/**/*.test.mjs'` is not in the done-list (jest runs `.spec.ts` only) | should-fix | confirmed | AGENTS.md done-list |
| N5 the comment said `%2e` stays encoded | nit | confirmed | comment and Learned fixed |
| N6 `//build/...` parsed `build` as a host | nit | confirmed | origin-form targets parsed as paths, test |
| N7 symlinks are followed (node_modules) | nit | accepted: not attacker-made; realpath would break node_modules fetches | open |
| N8 `[::1]` refused (IPv4 bind), `IsLocalHost` lists it | nit | confirmed, harmless: `localhost` falls back to 127.0.0.1 | open |
