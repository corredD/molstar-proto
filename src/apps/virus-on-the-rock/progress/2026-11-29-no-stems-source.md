# no-stems-source: a route's source when no stem model runs

Lane `votr/no-stems-source`, worktree `~/molstar-votr-lanes/no-stems-source`, port **1360**. Base `virus-on-the-rock`
after #84.

## Brief

**Ludo (2026-11-29):** "make the most appropriate decision" on flux-hpss's open item (PR #84): Drums & Bass Burst with
no stem model should hit on the flux onset, which measured better on every clip (hits / extra, today → flux: angine
48/41 → 67/26, vitalic 41/18 → 43/13, maple-leaf 35/4 → 42/3, fip 30/56 → 66/26, plusfm 40/25 → 58/18). Swapping the
route's source would also drop the model's drum level when a model runs without live events (12 goldens move).
Coordinator's decision: a per-route **`noStemsSource`** (optional; absent = today).

- **Router** (`audio-routing.ts`): a route with `noStemsSource` reads that source instead of its own while **no stem
  model is running** (separation off, or the model not ready). A model running, with or without live events: the
  route's own source, exactly as today. Saved and loaded with the other fields; a saved set without it loads as before.
  Who reads "no model running": the existing stems input the router already gets (find the narrowest port; no new
  singleton).
- **Preset**: Drums & Bass Burst's `stemDrums` onset route gets `noStemsSource: 'onsetFlux'` (Onset (flux) is an onset
  already: check whether its mode should stay `onset` or read as a level, and pick what the scorer favours; record it).
  Only the no-model goldens of Burst move; list each.
- **UI**: the route editor shows "No stems: <source>" (a select with "same" as the default) in the route's Tune row.
- **Spec**: `audio-routing-spec.md` (the field and when it applies), `features.md`, `ui.md`, `core-changes.md`.

### Tests

Model off → the route reads `noStemsSource`; model on (events live or not) → its own source, bit-exact today; saved
round-trip; a set without the field loads unchanged. Burst's no-model goldens: the new numbers. Score Burst without
stems before/after on the clips (`PRESET_SCORE=1`, Burst only), and with stems unchanged.

### Ludo checks (1360)

A radio stream with Separation off, Drums & Bass Burst: the capsid hits on the drums, not the vocals. Turn HTDemucs on:
same as today.

### Size

~40 production lines.

### Lane model and usage

Sonnet; `advisor` once before the design, once before the PR. Gate: one `lane-reviewer`, one `lane-skeptic`. Offline
first; one headed check at the end, close Chrome after. Never touch 1338 or `~/molstar-votr`. clicksync on 1360 in the PR.

## Built

- `AudioRoute.noStemsSource` (optional): the router reads it in place of the route's source while its `stemModel` argument
  (last, default true) is false and no stem is listened to; saved and loaded, left out when unset, an unknown source dropped.
- The manager passes `hasStemModel()` (model not off, not loading / warming / failed) once per tick.
- Burst's drums route: `noStemsSource: 'onsetFlux'`. Four goldens re-recorded.
- The route editor's "No stems:" select (same / every source), in its own row.
- Specs: audio-routing-spec, features, ui, core-changes.

## Decided

- **Model signal** (advisor): `stemModel !== 'off'` and status not loading / warming / error, not the per-frame
  `stemsSeparated`: a model behind keeps its own source (else the source would flip frame to frame with holes).
- **Mode stays Hits** (coordinator's brief, scorer): the flux variants in `/tmp/votr-presets-clips/flux-variants.txt`:
  Onset(flux) in Hits 67/26 on angine, Level 58/8 and lower on four of five clips.
- Listening to stems (mix muted) keeps the own source: a stem player means a model runs.
- **Why Hits, not Level**: mode and threshold are the route's, shared by both sources; only the current mode keeps the
  model-on route exact (Level with threshold 0.3 scored 60/11 but would change the model-on drums route).
- A reset of the route's previous value when the read source changes: no spurious hit when the model comes or goes.

## Learned

- Only 4 goldens move, not the 12 the flux-hpss lane counted: its 12 were a swap of the source (7 of them only because the
  harnesses select the route by `source === 'stemDrums'`, 5 real). Here the harnesses still select by the own source and the
  route keeps the field, so the model-on runs are untouched (the model-on tests pass unchanged: that is the evidence).
- clicksync copies the routes by `updateRoute` (a spread): the field stays, so its drums-only and full-preset rows (stems
  off) now measure the flux path: kick to peak (heard) median 34 ms drums-only, 55 ms full, within the spec's bound.
- `state.source` suppresses the onset spike when a user edits any route's source (a small change for every route).
- Burst's route set is `getDefaultAudioRoutes` (audio-routing.ts), not the presets file; the Defaults button and
  `drumsOnly()` get the field too.
- The scorer needed no change: its no-stems runs go through the manager with the model off.

## Size

About 45 production lines (routing 30, manager 8, UI 9), against ~40.

## Review

Gate: one lane-reviewer, one lane-skeptic. Must-fix 0.

| # | Finding | Verdict | Outcome |
|---|---|---|---|
| 1 | peak / songAverage keep the other source's scale on a source change | confirmed (low: pre-lane carry-over too) | fixed: reset on change, test fails without it |
| 2 | the transition test passes without the reset | confirmed | fixed: drums 0.1 inputs, mutant fails |
| 3 | one failed worker run flips the source until the next run | confirmed (medium-low) | fixed: 'error' counts as a model while a timeline still separates |
| 4 | spec row criterion contradicts its result | confirmed | fixed |
| 5 | select offers stem-event sources (read 0 with no model) | confirmed | fixed: filtered out |
| 6 | wording (ui.md, test name) | nit | fixed |
| N1 | songAverage stale on switching back to a loudness source | plausible (low) | fixed by the reset in 1 |

Open: a test for error-then-running in the manager (3 is checked by reading, not by a test); the Ludo check on 1360 (radio, Separation off).
Not run: the headed browser check, a second scoring pass after the review fixes (the router change only resets state on a source change).

