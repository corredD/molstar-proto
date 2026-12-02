# Lane stem-cache (2026-12-01)

Branch `votr/stem-cache` from `virus-on-the-rock`. Port 1357.

## Ludo's ask, in his words
"click off and back htdemucs, reload again the model cant we cache it for the current session ?"

## Brief

**What Ludo sees.** He turns Separation to HTDemucs, waits for the load, then turns it off and on again. The second
time the model is ready in a few seconds, with no new download, and the same after a page reload.

Check: in DevTools Network, the second turn-on, and a reload, fetch no `.onnx` from huggingface.co. The status shows
ready quickly.

**Where.** `src/mol-plugin-state/manager/audio-stems/`:
- `stem-models.ts`: `InferenceSession.create(url)` and the manifest `fetch`.
- `stem-separator.ts`: the worker is created at 242 and terminated at 516. The base URLs are local
  (`models/stems/<id>/`) first, then the remote one.

This is a core change: its own commits, listed in `_spec/core-changes.md`.

**Approach to weigh** (the advisor before you settle):
- (a) The worker fetches each weight file through the Cache Storage API (`caches.open('votr-stem-models-v1')`). The
  key is the full URL. It hands the bytes to `InferenceSession.create(Uint8Array)`. This survives page reloads, which
  is more than "the current session"; say so in the PR.
- (b) Keep the worker and its sessions alive when Separation goes Off. Measure what that costs in idle memory.
- Probably (a), plus (b) only if it is cheap.
- Pin the remote URLs to a commit, not `main`. The comment already says "pinned to a commit"; the code does not.
  HTDemucs is at a4a57cc0cf707e5b9a3e6ad3c2c4b21fcbe608c1. Look up the others' revision SHAs through the HF API
  (`https://huggingface.co/api/models/<repo>`).
- Handle a failed or partial download: never cache an incomplete response.
- Handle storage quota errors: fall back to the URL.
- Give a way to clear the cache: a small "Clear cached models" control in the Stem Separation card, if it is cheap,
  else a note in the PR.

**Done when.** The check holds. Tests: a cache hit makes no fetch, a miss stores, a failed response is not stored.
Use a fake `caches` and a fake `fetch` in jest. These pass:
- lint;
- `npx tsc --noEmit -p tsconfig.json`;
- `npx jest src/apps/virus-on-the-rock src/mol-plugin-state src/mol-repr/structure`;
- `node ./scripts/build.mjs -a virus-on-the-rock --prd`.

Update `_spec/core-changes.md`. The review gate runs (lane-reviewer, then lane-skeptic). Open a PR:
`gh pr create -R corredD/molstar-proto --base virus-on-the-rock`. Never merge.

**Size.** About 80–150 production lines.

## Log

- **Design** (advisor, Opus): (a), not (b). `stem-model-cache.ts` (ports: `caches`, `fetch`, `shouldCache`), `StemRunnerContext.loadBytes`, the manifest through it too, `InferenceSession.create(Uint8Array)`. Pinned SHAs: spleeter 4866..., scnet e71b..., htdemucs a4a5...; all files return 302 under the pins.
- **Measured** (headless Chromium, Metal WebGPU, fresh profile, lane server 1357, HTDemucs): cold 21.6 s (21 `.onnx` downloads); Off then On 6.6 s (load 1.7 s + warm-up 4.9 s, 0 downloads); after reload 5.1 s (0.9 s + 4.2 s, 0 downloads). 22 cache entries. Probe: scratchpad `stemprobe/probe.mjs`, not committed.
- **(b) not done**: the worker already survives Off; only the runner (21 sessions, 126 MB of weights) is disposed. Keeping it would save the 5-7 s of Off-to-On but holds the weights on the GPU and wasm heap idle (not measured: estimate 126 MB+, plus buffers). Left to Ludo's call.
- **Review gate** reviewer: 0 must-fix, 5 should-fix. Fixed: bad cached entry (a refused file is fetched again once, `createSession`), content-length check (dropped: a short body already rejects, and Content-Encoding is hidden cross-origin), cache rule (`isPinnedStemModelUrl`, tested), `features.md`, this Log. Skeptic: 4 confirmed (bad manifest entry; createSession retried every error, masked the runtime's error and doubled local 404s; docs overstated the retry), 1 refuted for today's hosts (length check, removed anyway). Fixed in the next commit: the retry only follows cached bytes, covers the manifest, keeps the runtime's error, refetch bypasses the HTTP cache. Open: clear control (the card is in `app.tsx`, another lane's), (b), old entries after a pin bump, sessions already created are not released when a later one throws (before this lane).
- **Size**: 96 lines added in `mol-plugin-state` (comments included; about 75 of code), against 80-150. Review fixes went in as batched commits (no `-p`), not one per finding.
