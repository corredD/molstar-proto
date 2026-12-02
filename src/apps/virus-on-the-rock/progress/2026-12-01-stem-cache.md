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
