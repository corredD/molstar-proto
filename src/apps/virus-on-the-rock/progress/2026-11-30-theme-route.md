# Colour theme route (lane `votr/theme-route`)

Ludo, 2026-11-30 (TODO.md "Colour theme route"): beside the hue route, a route that changes the Mol* colour theme:
cycle through themes, or pick the theme from the audio level. A theme change is a CPU colour rebuild, so it fires on
events, rate limited, never per frame. v2 (two themes preloaded, a wave sweep between them) is out of scope.

## Brief

- **Spec sections it changes:** `audio-routing-spec.md` (new target `colorTheme`: edge and interval rules), `ui.md`
  (the route row's mode and theme list), `features.md` (status), `core-changes.md` (the new target).
- **Steps:**
  1. Measure one swap (chain-id to entity-id) on 6CGV and on the Machinery of Life scene: wall time from the call to the
     next drawn frame, and any frame hitch. The numbers set the minimum interval. (Sonnet could run it; Opus here.)
  2. Core commit, no app hunks: target `colorTheme` ('Colors: theme (on events)') in `AudioRouteTargets`,
     `createZeroDrives`; not a shader target and not scoped (like the camera targets). Old saved routes load unchanged (test).
  3. App module `theme-cycle.ts` with narrow ports (read the drive, apply a theme, clock), wired in
     `VirusOnTheRockApp.create`: rising edge with hysteresis (fire above 0.5 after dropping under 0.25), a minimum interval,
     coalesce while an apply is pending; modes Cycle and Pick (drive level quantized to a theme index, applied on change).
     Applied through the component manager's `updateRepresentationsTheme`; checked it is not reverted by
     `updateReprParams` or `setRepresentationMode`.
  4. Default theme list: 4-6 built-in themes distinct on both scenes, by screenshots.
  5. UI: the mode and the theme list on the route's row.
  6. Tests: edge, hysteresis, interval, pending coalesce, Pick quantization, Cycle wraps, old routes load.
  7. Checks: lint, tsc, jest (app, mol-plugin-state, mol-repr/structure), `--prd` build, clicksync on port 1350.
  8. Review gate: lane-reviewer, lane-skeptic; failing test, then fix, one commit each.
- **What Ludo checks:** pick the route, play a song, the theme changes on the hits or the sections, no stall.
- **Size estimate:** core ~10 lines; `theme-cycle.ts` ~120; app wiring ~50; UI ~60; tests ~200; specs ~40. About 480
  production lines with tests and specs, ~240 without.
- **Models:** Opus for design, the module and the review; measurements by me (Opus-class, interactive).

## Ludo's bar (2026-12-01, via the coordinator): no frame hitch on the meso scene

Measured again, carefully (`chunk.mjs.txt`, Machinery of Life, 8-9 swaps per row; commit time / worst rAF gap):

| Change | paused | playing |
| --- | --- | --- |
| one commit, cheap themes (chain-id, hydrophobicity, residue-name) | 125-200 ms / 100-230 ms | 175-260 ms / 100-385 ms |
| model-index (one flat colour) | 45-86 ms / 57-240 ms | 59-91 ms / 74-333 ms |
| entity-id | 280-320 ms / 106-148 ms | 283 ms / 124 ms |
| illustrative | 513-620 ms / 120 ms | |
| commits of 64, 16, 8, 4 representations a frame apart (paused) | total 223, 371, 725, 1067 ms | worst gap 146, 111, 102, 92 ms mean: no shorter |

**The bar is not met**: a swap on the meso scene leaves a gap of 0.1-0.4 s in the frames, whatever the theme, and chunking does
not shorten it (the cost is per commit, not per representation; I did not find which stage: the colour rebuild of the whole
scene, then the draw). What I did, as asked: the default interval is **4 s** (was 2), the default list holds only the cheap themes
(chain-id, hydrophobicity, model-index, residue-name; entity-id and illustrative cost 280 and 510 ms and are offered, off), and
a swap is one commit. Left open for Ludo: is a 0.2 s hitch every 4 s on hits acceptable, or does the route wait for v2 (two themes
preloaded, a wave sweep, which needs no rebuild)? Profiling the stage is the next step if he wants it smooth.

## Review gate (round 1, reviewer): 1 must-fix, 6 should-fix, 7 nits

must-fix 1 clicksync numbers: recorded below. Should-fix: 2 list edit mid-song (Pick kept a removed theme, Cycle skipped one): fixed,
tests, shown theme tracked by name; 3 the route followed the play button, not what is heard: fixed (`heardPlaying`, spec rule 6);
4 a refused re-apply after a structure change was lost: fixed, test; 5 a theme commit queued behind another could write the older
tree back (a clip change lost): fixed, no change while `isUpdating` (by reading, not reproduced); 6 restore emptied the baseline
before its commit: fixed; 7 a failure was swallowed: now logged. Nits taken: spec numbers, rule order, labels, ui.md.

**clicksync (port 1350, 120 BPM click track, lookahead off, no stems):** HEARD median 51 ms (full preset), 25 (drums only), 62 (bass
only), against the row's lookahead-off pass `>= 0 and <= 50 ms + one frame`; gain x2 -> peak ratio 2.01 (1.9-2.1); rest/peak 0.23-0.68
(0.49 for the full preset). This lane changes no part of the signal path: the duck exemption is the only route-math change.

## Built / decided / learned

**Measured** (step 1; headless Chromium, `--use-angle=metal`, M1, 1600x1000; probe `2026-11-30-theme-route/swap.mjs.txt`, the
call is the app's `applyColorTheme`, wall time to the next drawn frame):

| Scene | Swap (commit / to next draw) | Worst frame gap around it |
| --- | --- | --- |
| 6CGV (blob surface, 24 render objects) | 15-40 ms / 20-46 ms | 20-40 ms (a few 110-400 ms gaps in a paused page with no draw before: not the swap) |
| Machinery of Life (608 render objects), paused | chain-id 200-220, entity-id 290-330, hydrophobicity 205, illustrative 620, secondary-structure 285, sequence-id 160 ms / +20-30 ms | 104-181 ms |
| Machinery of Life, playing | 200-560 ms / +20-60 ms | 114-433 ms |

So a swap on the meso scene is a visible hitch of about a quarter to half a second, not a stall; the default minimum
interval is **4 s** after Ludo's bar (first 2 s; the slider goes 0.5-10 s, never above 2 changes a second).

**Decided** (by me, to confirm with Ludo): the route's settings (mode, themes, interval) are app state, not part of the saved
route list (a core change to `AudioRoute` was not worth it for v1); the original themes come back when the route is removed or
turned off **and** when the sound stops (the other channels also rest when the sound stops); the change is one commit with no undo
step (the component manager's `updateRepresentationsTheme` commits with `canUndo`, a song would make hundreds), built with the
same `createStructureColorThemeParams`; the colour theme is written nowhere else (the manager's `updateReprParams` writes `type`
params only), checked on screen: a clip change and a representation-mode swap in the middle of a song keep the theme.
**Default list** (screenshots `2026-11-30-theme-route/themes-meso.jpg`, `themes-6cgv.jpg`): chain-id, hydrophobicity, model-index,
residue-name on (first five with entity-id before the cost measurement); sequence-id, entity-id, secondary-structure, illustrative offered. Distinct on both scenes: chain-id (many
colours), hydrophobicity (yellow and red), model-index (one flat colour: a "flash"), entity-id (the meso scene's own), residue-name
(pink noise). Sequence-id is grey on the meso scene, secondary-structure grey on both, illustrative is entity-id again: off by default.

**End to end** (`e2e.mjs`; the first run, with the earlier defaults of 2 s and five themes incl. entity-id; the run after the heard gating, 4 s, four themes, stemDrums Hits gain 1, the button's route retargeted: chain-id, hydrophobicity, model-index, residue-name at 25-52 s, 4-7 s apart, a pause gave entity-id back, max rAF gap 333 ms; the clean not-reverted check `revert.mjs`, interval 15 s: chain-id kept across a clip change and a blob/spacefill swap; angine.mp3, Amplitude Hits -> theme): Cycle changed chain-id, hydrophobicity, model-index, entity-id, residue-name,
chain-id at 2.2-4 s steps after the stems' 25 s delay; Pick followed the level; a pause gave entity-id back; no page error.

**Learned:** the first test of Pick caught `Math.max(0, NaN)` (a NaN drive made a NaN index); `loadPdb` called 8 s after the default scene
finished left the structure with no components in the probe (the sync did not run); loaded at once it worked: not this lane's, noted
in the report.

## Gate round 2 (skeptic): 0 new must-fix; fixed: the restore dropped baseline entries of representations not ok (now only the restored or gone), a re-apply after a structure change now counts for the interval, doc numbers. Left: Pick tracks its pick by index (nit), a Cycle edge refused during another commit is lost (documented), loads through loadPdb do not hold `themeBusy` (one extra rebuild), the baseline grows with loads while the route is on (cleared at restore).

## Size
Production code: `theme-cycle.ts` 154, app.tsx +~120, ui +31, state +4, core +3 = about 310 lines against the ~240 estimated (the retry, busy and baseline paths the review asked for); tests 215 + 30; specs and progress file on top.

## Round 3 (2026-12-01, the profiling lane's finding): chunks work once the structure sync is held

Why chunks failed before: each chunked commit fired the hierarchy-selection event, so `syncSelectedStructure` ran 14 times a swap
(representation mode twice, symmetry, scene sphere). Built: `theme-commit.ts` `StructureSyncGate` (holds the sync during a swap; at the
last release runs it once, only if a request came in and the structures' signature, ref:version and representation counts, changed)
and `commitInChunks` (chunks of 16, a frame between, waits out another commit or a load; after 600 frames it gives up rather than
commit over another, and the swap is reported not made). Tests first: `_spec/theme-commit.spec.ts` (gate: theme events run no sync,
a real change syncs once after, nesting; chunks: order, wait, cap, failure), `theme-cycle.spec.ts` (a swap that stopped partway still
restores). A representation removed between chunks is skipped.

Prod build, headless Metal, M1, Machinery of Life paused / playing (commit total / worst rAF gap, `chunk.mjs.txt`; one commit before in brackets):

| Theme | total | gap | (one commit: gap) |
| --- | --- | --- | --- |
| chain-id | 245-295 ms | 58-74 ms | (100-130) |
| hydrophobicity | 246-303 | 62-83 | (102-123) |
| sequence-id | 200-260 | 47-58 | |
| entity-id | 345-415 | 87-118 | (105-125) |
| illustrative | 590-640 | 122-127 | (120) |
| residue-name | 225-250 | 160-230 | (270-385) |
| model-index | 120-190 | 180-215 | (75-330) |

6CGV: 13-31 ms, gap 19-33 ms (model-index 351 once). In the song run (Cycle, stemDrums Hits, 3 s) the worst rAF gap over 45 s was 97 ms
(333 ms with one commit). The gap is not zero (a draw of 16 changed representations plus the group colour rebuild), but about a
frame-and-a-half to six frames, not a quarter second. Model Index and Residue Name keep a 160-230 ms gap: Model Index switches the
colour to one flat value (a different shader variant compiles; the 6CGV commit is 5 ms and the gap 350 ms), Residue Name has the
biggest palette. So the **defaults changed**: Chain Id, Hydrophobicity, Entity Id, Sequence Id (gaps 47-118 ms); Model Index, Residue Name,
Secondary Structure, Illustrative are offered, off; interval **3 s** (was 4; a swap ends in 0.2-0.4 s, a 0.1 s gap every 3 s).

Review of this round: 2 must-fix (a swap failing partway left the first chunks on the new theme and the stop did not restore them: now
`dirty` makes the restore run; the busy cap committed over another commit: now it gives up), should-fix: the signature now includes the
representation counts, tests renamed to what they prove; left: a drag-and-drop load that does not suspend the sync gets a second sync
after the hold (extra time, no wrong state).
