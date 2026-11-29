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

- Scorer fix: `runAudioPipeline` records `trace.scoped` (the scope slots' drives summed by target), `scoreRoutes` reads `drives + scoped`; a narrowed route on a click track now scores as the same route on All (test).
- 1. Pitch: source `dominantFrequency`, "Pitch (dominant frequency)", a log scale A2-A7 as 0-1; `toRouteSource` maps the legacy source to it (no preset used it).
- 2. `songLoudnessSoft`, "Loudness (vs. the song, soft)": `r / (1 + r)`; the old source untouched (it reads 0.5 exactly as before).
- 3. `sectionRise` / `sectionFall`, short 1.5 s over long 12 s; a target `cameraStepEach` "Camera step (every rise)" that turns the camera on every rise of its route (`RiseTrigger` in `cpu-channels.ts`, shared with the every-16th channel).
- 4. `attackMs` on a route (exponential rise, default 0 = the old instant rise, saved and loaded, clamped 0-10000), an Attack slider (0-2000 ms) in the route editor.
- Presets: Spectral Garden's hue from the pitch (gain 2.5, attack 250, release 800); Phrase Tour's camera on every section rise (threshold 0.4) and a hue turn per section (attack 400, release 4 s); Soft Focus attack 400-500 ms on its sustained routes.
- Spec pages: audio-routing-spec, features, ui, core-changes.

## Decided

- **Pitch on a log scale, not the reactor's normalized value** (advisor's check, then measured): `dominantFrequencyNormalized` is a share of Nyquist and read 0.03-0.07 (p10-p90) on maple-leaf and 0.007-0.037 on vitalic, too little for a hue. 110 Hz to 3520 Hz in five octaves reads 0.47-0.65 on maple-leaf. (Sonnet, advisor agreed; Ludo to confirm the range.)
- **A new target for the every-rise step** (`cameraStepEach`) instead of a channel-wide mode: it has to be set per route, saved, and coexist with a preset's every-16th hit routes without one counter counting both.
- **Phrase Tour's every-16th-hit camera step is replaced by the section step**, not kept beside it: the brief's check says "turn on the drop, rest between", the proposal says "on top of". On a clip without a section the camera now does not step (9 of the 11 scored clips have none). Ludo to say whether to keep the hit step too.
- **Hit threshold 0.4 on Phrase Tour's section route**: the rise decays over ~20 s, and the step re-arms only when the drive is under 0.3 of its running peak; with the threshold the rise reads 0 after ~15 s, so a second drop fires. Without it a second drop within ~55 s did not.
- **Section sources: the first 4 s heard read 0 and the averages are the mean so far until a window has passed**: a first near-silent frame weighed the 12 s average for 10 s, so every track started with a drop (rise 1.0 from 4 s to 14 s on vitalic, maple-leaf, angine). Found by replaying Phrase Tour over the real clips.
- Section averages advance only while heard (a pause is not a drop); they ignore Level / Hits.
- `dtMs <= 0` with an attack snaps to the target, as today's immediate rise does.

## Learned

- The scorer's sway `rho` is the correlation with the loudness, so a pitch route, a section route and a 400 ms attack read worse by construction (Spectral Garden's hue rho 0.4-0.7 to about 0: it follows the melody, not the loudness). Read its `dead`, `sat` and `pin`, and listen.
- The pitch source is only as good as the loudest FFT bin: on speech and bright clips it sits above A7's 0.9 for up to 25 % of the music (`sat`/`pin` 25 % on speech, 13-21 % on momB/momD); on bass-heavy angine it is under A2 and reads 0 for 57 %. It is a melody source: a low drone leaves the hue warm, as the proposal says.
- Real 60 s clips have few sections: only maple-leaf (one rise at 44 s) reaches a rise over 0.4. The drop behaviour is tested on a synthetic quiet-loud-quiet-loud tone (one turn per drop, none at the start).
- A narrowed route read dead in the scorer (open item of #81); fixed, so scores of narrowed routes mean something now.

## Size

Brief ~120 production lines. Production: `audio-routing.ts` +60/-16, `cpu-channels.ts` +40/-19, presets +14/-11, the route editor +6: ~130. Tests ~250 lines, spec pages ~20.

## Review

(gate table filled below)
