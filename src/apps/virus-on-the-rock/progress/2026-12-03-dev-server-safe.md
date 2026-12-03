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
- Node's `URL` keeps `%2f` and `%2e` encoded in `pathname` and folds only literal dot segments: decoding after parsing
  reopens them.

## Size

~30 production lines (the module 30 with its header, build.mjs +8/-6), tests 55.

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
