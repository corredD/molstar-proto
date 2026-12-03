# One registry for sources, motions and presets (2026-12-02, lane `motion-registry`)

## Brief

- **Asked** (Ludo's words, 2026-12-02): "I also need a good spec for describing audio route and features impacted and
  preset motion, so it will be easy to add more in the features." Then a landing page of preset cards and shareable
  presets (lanes share-link, preset-gallery) build on this page.
  **Check:** open `_spec/motion-registry.md`: every audio source, every motion (route target), every motion loop and
  every preset of the menu is a row, with what it does; the "Add a motion" and "Add a preset" recipes name the files
  to touch. Add a fake preset name or route target in the code: `npx jest src/apps/virus-on-the-rock/_spec/motion-registry.spec.ts` fails, naming it.

- **Spec:** new `_spec/motion-registry.md`, the one place for these tables:
  1. **Sources** (`AudioRouteSources`, `mol-plugin-state/manager/audio-routing.ts`): id, label, what it measures
     (band, onset, prominence, beat, tempo LFO, stem level, stem event, section), its range, whether it needs a stem
     model, its stand-in when there is none.
  2. **Motions / route targets** (`AudioRouteTargets`): id, label, what moves on screen, the uniform(s) or CPU channel it
     drives (schema.ts, common-animation.glsl.ts, cpu-channels.ts, canvas3d-channel-target.ts), the animation switch
     that gates it (`MotionFlagOfTarget`), whether Who can narrow it, its shader file.
  3. **Motion loops** (`MotionLoopKindOptions`, `MotionLoopCycle`): kind, what the parts do, layout file, state
     (closed form or texture), Cycle membership. (PR #99 adds `shape`: if it has merged when you start, include it; if
     not, the lane that merges second adds the row: say so in the PR.)
  4. **Presets** (`AudioReactivePresetDefinitions`): name, label, chip or menu, its routes (source -> target, mode,
     gain), the motions it turns on, its loop, its analysis base (BurstAnalysis or own), where it came from (Ludo's
     saved routing, the literature, a progress file).
  5. **Recipes**: "Add a source", "Add a motion", "Add a loop", "Add a preset": the files, in order, and the tests.
  6. **A preset as data** (the part the share-link lane will serialize): the fields of a preset definition and which
     are plain data (analysis, animation, routes as `AudioRouteDraft`, loop) vs code (`routes?: () => AudioRoute[]`),
     and the existing JSON the Routing card's Save/Export writes (`serializeAudioRouting`). Describe, do not change.
  `audio-routing-spec.md`, `preset-proposals.md`, `preset-research.md` and `features.md` keep their content and link to
  the registry for the tables (no duplicated tables: if a table there is the same list, replace it with the link).
- **Tests:** `_spec/motion-registry.spec.ts` reads the markdown and fails, naming the id, when a source, a target, a
  loop kind or a preset name in the code has no row (and when a row names an id the code does not have). Failing first:
  write the test against an empty page.
- **Touches:** `_spec/*.md` and the new spec test only. **Stays off:** code (entry-card is running beside it; #99 is
  open).
- **Size:** ~80 lines of test, the page itself is docs (no production lines).
- **Lane model:** Sonnet: reading code into tables. One Opus subagent reviews the recipes for correctness.
- **Steps and models:** 1. tables from the code (Sonnet) 2. spec test, failing first (Sonnet) 3. recipes (Sonnet,
  then an Opus subagent checks each against the code) 4. checks (Sonnet) 5. gate (Opus) 6. PR.
- **Memory (Ludo, 2026-12-02):** every jest run is `node --max-old-space-size=2048 node_modules/.bin/jest -w 1 <files>`.

## Built

- `_spec/motion-registry.md`: tables of the 28 sources, 21 motions (targets), 6 loops, 25 presets; recipes to add a
  source, a motion, a loop, a preset; "A preset as data" (fields, plain data vs code, the Save/Export JSON).
- `_spec/motion-registry.spec.ts` (5 tests): ids, labels, the Switch column (`MotionFlagOfTarget`), the Cycle column,
  the chip/menu column (`FeaturedPresetNames`), and that every `src/` path of the page exists. Red first (commit 9eac1e7db4: it failed on the missing page file, not on named ids), green with the page.
- features.md Sources row, routing spec, preset-proposals, preset-research, README link to the page.

## Decided

- Table markers are `<!-- registry:<name> -->` lines; the first column is the id in backticks; the test also pins labels.
- No `shape` loop row: PR #99 had not merged. Whichever merges second adds it (said in the PR).
- Presets not in `FeaturedPresetNames` are called `menu`, though VotR has no menu for them (Opus review): said so on the page.

## Learned

- Sonnet drafted tables and recipes from the code; an Opus pass found 10 wrong claims (a hand-written test line number, `motionLoop`
  drives the loop speed not its distortion, `full-spectrum` reads Loudness not a mix source, a new motion switch touches state.ts and the uniform chain). All fixed.
- Bands read 0-1 (the curve comment saying "past 1" is looser than the code); only `midsTreble` goes up to 2.
- Silent gaps worth a later lane: two hand-copied target-to-switch maps in specs, `audio-redraw.ts` for a new GPU channel, `sameRouteDrafts` ignores `noStemsSource`.

## Size

Brief: ~80 test lines, no production lines. Test 84 lines; no production code touched; the page is ~520 lines of docs (the
recipes took the room).

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
| 1 Add a source recipe sent to a features.md list that is now a link | should-fix | confirmed | 91f442b3e5 |
| 2 features.md Preset chips lists 7 of 12 chips (stale, duplicate of the table) | should-fix | confirmed | 6cb1ec854d |
| 3 parts-gravity origin "unverified" | should-fix | confirmed | 727ff2667d |
| 4 shader consumers "unverified", image.vert.ts misleading | should-fix | confirmed | 4198cf6d34 |
| 5 ScalarSetSize outcome "unverified" | nit | confirmed | 4198cf6d34 |
| 6 stem-drift origin repeats a claim marked Broken | nit | confirmed | fixed in the closing commit |
| 7 Loop column not pinned by the spec | nit | confirmed | left open |
| 8 red commit fails on ENOENT | nit | confirmed | recorded above, history not rewritten |
| 9 Routes header promises a mode some rows omit; performance wiggle reason | nit | header confirmed, performance refuted | left open |
| 10 file test skips bare names | nit | confirmed | left open (all exist today) |
