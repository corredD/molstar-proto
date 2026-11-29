# route-shaping: pitch, a soft song loudness, sections, attack

Lane `votr/route-shaping`, worktree `~/molstar-votr-lanes/route-shaping`, port **1357**. Base `virus-on-the-rock` at
3304b17e8 (#80 and #81 merged).

## Brief

**Ludo (2026-11-29):** "merge 80 and 81, and implement the proposals." The proposals are
[_spec/preset-proposals.md](../_spec/preset-proposals.md); this lane builds **1, 2, 3 and 4** (all in the router), one
commit series per proposal, in that order, each as the proposal's "The change" says:

1. **Pitch source** `dominantFrequency` ("Pitch (dominant frequency)"), and the preset-side `toRouteSource` fix.
2. **Soft song loudness**: a new source `songLoudnessSoft` ("Loudness (vs. the song, soft)"), `r / (1 + r)`; the old one
   unchanged.
3. **Section sources** `sectionRise` / `sectionFall` (short 1.5 s over long 12 s loudness average), and a Camera step mode
   that turns on every rise of its route (default: today's every 16th rise).
4. **Attack on a route**: `attackMs` (default 0 = today), saved and loaded, a field in the route editor.

Also: **the scorer reads Who-narrowed routes** (open item of #81: it reads only `drives`, so routes in the router's
scope slots read dead). Fix it first, test first, so the scores below mean something.

Then wire them where the proposals say they enable something: Spectral Garden's hue from pitch, Phrase Tour's colour turn
per section, Soft Focus with attack on its sustained routes; re-score those three presets (before/after table).

### Tests

Each proposal's test from the doc (pitch follows a sweep; soft knee 4x burst reads 0.8, steady 0.5; section fires once on a
quiet-then-loud synthetic and rests; attack 0 = goldens exactly, 400 ms reaches 63 % at 400 ms). Scorer: a narrowed route
on a click track is not dead.

### Ludo checks (1357)

Spectral Garden on Maple Leaf Rag: the hue follows the melody. Phrase Tour on vitalic: the camera and colours turn on the
drop, rest between. Soft Focus on a pad: swells in, no snap. Route editor shows Attack.

### Size

~120 production lines (12 + 8 + 60 + 40), scorer fix tooling.

### Lane model and usage

- Sonnet. `advisor` once before the design, once before the PR; more only when stuck. No Opus subagents for authoring.
- Gate: **one** `lane-reviewer` and **one** `lane-skeptic` (Opus) on the whole diff.
- Offline first: unit tests and the preset scorer (`PRESET_SCORE=1 npx jest src/mol-plugin-state/manager/_spec/preset-score`,
  clips in `/tmp/votr-presets-clips`; score only the presets you touch, not all). One headed browser pass at the end; close
  Chrome after (~3 GB). Never touch 1338 or `~/molstar-votr`.
- Three lanes run at once (route-shaping, tempo-bar, flux-hpss) and all add sources to `AudioRouteSources` /
  `getAudioRouteSourceValue` in `audio-routing.ts`: keep those hunks small, append at the list end, and merge
  `origin/virus-on-the-rock` before the PR (the coordinator merges route-shaping, then tempo-bar, then flux-hpss).

### Rules that hold

New sources and fields are additions: every existing source, route and golden reads exactly as before (routing spec rules
1-2). Saved routes without the new fields load as before. The per-frame path allocates nothing (rings preallocated).
Spec pages updated in the same PR: `audio-routing-spec.md`, `features.md`, `ui.md` for labels; `core-changes.md` for
every change outside the app folder. clicksync re-run on the lane port, numbers in the PR.

## Built

## Decided

## Learned

## Size

## Review

