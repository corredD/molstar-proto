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

## Decided

## Learned

## Size

## Review
