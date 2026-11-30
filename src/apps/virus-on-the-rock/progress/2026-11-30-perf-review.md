# Performance review, overnight 2026-11-30

Lane `votr/perf-overnight` (worktree `~/molstar-votr-lanes/perf-overnight`). Ludo, 2026-11-30: "explore the code
slowly and review every part, we want to optimize the performance as much as we can so the experience is really
smooth".

## Brief

- **Goal:** find what costs frame time or causes jank in VotR, rank it, fix what tests or a measurement can prove, and
  leave the rest as proposals with file:line and an expected gain.
- **Rules for the night:** every code change has a before/after number or stays a proposal. Changes that alter the look
  stay proposals (Ludo decides). The audio `_spec` suites pass before and after. One branch, one PR, not merged.
- **Models:** six Sonnet reviewers, one area each (read-only; notes in
  [2026-11-30-perf-review/](2026-11-30-perf-review/) A–F); Opus for the fixes, the browser probes and the gate.

## Result in one line

Machinery of Life playing, headless Chromium (Metal, M1, 1600×1000): **25.1 ms a frame (40 fps, half the frames over
25 ms) → 16.7 ms (60 fps, none over 25 ms)**; paused: **45 draws/s → 0**. The HIV virion (Petworld, 37.7 M atoms) is
still ~52 ms a frame; `approximate` spheres take it to 19 ms, but change the look (proposal P1).

## Measured (headless Chromium, `--use-angle=metal`, M1; probes in [2026-11-30-perf-review/](2026-11-30-perf-review/) as `*.mjs.txt`: rename to `.mjs` to run, `node probe.mjs <port> <label>`)

Base = `origin/virus-on-the-rock` 6c8a737906 (worktree `~/molstar-votr-lanes/perf-base`, port 1352); lane on 1350.
`probe.mjs`: the default scene (Machinery of Life, 608 render objects), paused then `angine.mp3` playing, measured
after the 25 s stem delay (before it every drive is 0 and nothing should move).

| Build | Paused: draws/s, frame mean | Playing: draws/s, frame mean / p95, frames > 25 ms |
| --- | --- | --- |
| base | 45.0, 22.3 ms | 40.1, 25.1 / 37.4 ms, 160 of 320 |
| lane | 0.1, 16.7 ms | 60.1, 16.7 / 20.1 ms, 0 of 480 |

Where the time went (`overlay4.mjs`, one effect removed at a time while playing, before the overlay fix):

| Removed | Frame mean |
| --- | --- |
| nothing | 25.5–27.2 ms |
| the radial glow blurs (56 lines, `blur(10px)` each) | 16.9 ms |
| the bar reflection blurs (56 rects, `blur(8px)` each) | 17.7 ms |
| the wave filters / the bar-group drop-shadows / the inline route drop-shadow | 26.5 / 25.5 / 24.5 ms |
| `mix-blend-mode: screen` | 33.7 ms (worse while playing; better while paused: 30.7 → 18.5 ms) |

GPU settings (`gpu.mjs`, deviceScaleFactor 2): on Machinery of Life, SSAO at half resolution, 16 samples, blur 9,
multisample off, bloom off, even SSAO off: all 16.6–16.7 ms: not GPU-bound there. On the HIV virion (`lod.mjs`,
21 render objects, camera 2660 Å from a 783 Å radius): 52–55 ms, and neither `enableAnimation: false` (52.6) nor
`pixelScale 0.5` (55.0) changes it; SSAO off gives 50.2. The cost is the sphere impostors themselves:

| HIV virion, spacefill params on all 21 reprs | Frame mean / p95 | Look |
| --- | --- | --- |
| as built (balanced LOD from `LargeStructureLodLevels`) | 53–55 / 84–95 ms | reference |
| LOD 'quality' | 102–107 ms | same |
| LOD balanced + `approximate` | 19.0–19.3 / 30 ms | ring artifacts on every sphere |
| LOD performance + `approximate` | 16.7 / 20.6 ms (60 fps) | rings, coarser surface, gaps |

Screenshots (not in git): `~/molstar-votr-lanes/perf-overnight/.perf-notes/scratch/hiv-{asis,balanced,
balanced-approx,performance-approx,quality}.png`, and the overlay before/after `shot-base.png`, `shot-lane-grouped.png`.

## Built (one commit each, tests first)

1. **`AudioReactor.setParams` keeps the running analysis** (B1/A2, core). Every axis-cycle step (every few beats by
   default), effect-scale or beat-threshold slider move and preset re-sent the params; the reactor rebuilt its tables and
   reset, zeroing every band envelope (a dip every cycle step) and the beat baseline. Now: same params, nothing; scalar
   params, applied in place; fft size / rate / bands, rebuild and reset as before. The manager keeps its analyser
   buffers when the size holds. Test: `audio-reactor-params.spec.ts` (3; the first two fail on the base reactor: bass
   0.40 after a no-op `setParams` against 0.72 before it; a lowered gain shows in the output against a control).
2. **Draw only while an audio motion drive is up** (A1/C1, core; fixes core-changes regression 3). `scene.hasAnimation`
   counted the wiggle, tumble and object amplitudes, so the presets made the canvas draw every frame at rest and paused,
   though every fork motion is gated by its drive in the shader (`common-animation.glsl.ts` 183, 228, 329). The
   `AudioRedrawTracker` now draws while any global motion drive is above 1e-6 and once on the drop (also the A10
   denormal tail); `hasAnimation` keeps only the time-driven wiggle texture. Tests: 2 new in `audio-redraw.spec.ts`.
   The predicate is `movesWithTime` (scene.ts), tested in `mol-gl/_spec/scene-has-animation.spec.ts` (the old predicate
   returns true on all three drive-gated cases). Probe: paused 45 → 0.1 draws/s; playing still 60 draws/s. New, small:
   a drive above 0 now draws even when its motion is switched off (a symmetry-axis route with Instance Beats off).
3. **The per-frame hierarchy syncs allocate nothing in a steady frame** (A3/B5/B6, core). Bench
   `hierarchy-sync-cost.bench.ts` (60 structures × 3 objects): 33.0 → 7.0 µs a frame, garbage 7.7 → 2.9 KB a frame
   (the rest is the symmetry provider's `get`). `syncAudioAffect` resolves and stringifies the narrowed slots only when
   their affects, the hierarchy or the tree change. Both memos are keyed by plugin (a `WeakMap`), so two plugins on a
   page do not evict each other and a disposed plugin's scene is not held.
4. **Overlay glows and reflections share one blur per group** (D1, app). The 56 + 56 per-element blurs, re-rasterised
   every status tick, were the largest cost in the app. One blur over a group is close to, not identical with, one blur
   per element: where neighbouring glows overlap near the ring the blur is of their union, every segment now sits above
   every glow (before, glow i+1 covered segment i), and every bar above every reflection (before, a reflection's blur
   covered its own bar's base). The screenshots are from different moments: Ludo to compare live. Probe: the table above.

Checks (2026-11-30): `npm run lint` clean on the lane's files (2 warnings in `app.tsx` 550/556, as on the base);
`npx tsc --noEmit` clean; jest `src/apps/virus-on-the-rock src/mol-plugin-state src/mol-repr/structure src/mol-canvas3d
src/mol-gl`: 42 suites, 489 passed (the 9 GL suites skip: no `gl` package installed); before: 38 suites, 478 passed;
`node ./scripts/build.mjs -a virus-on-the-rock --prd` done.

## Sync (How we work: the routing contract)

`node scripts/votr-sync/clicksync.mjs --port <port>`, click track 120 BPM, stems off, lookahead off, kick → peak
HEARD median (min, max):

| Build | Full preset | Drums only | Bass only | Full ×2 | Gain ×2 ratio |
| --- | --- | --- | --- | --- | --- |
| base (1352) | 73 ms (33, 117) | 74 (50, 97) | 82 (72, 89) | 100 (57, 123) | 1.89 |
| lane (1350) | 54 ms (38, 58) | 23 (20, 26) | 61 (59, 62) | 47 (46, 49) | 2.03 |

No regression; the spread is much tighter (steadier frames). Both runs on the same machine, one after the other, with
other sessions' tests running; the absolute values differ from the 51 / 32 / 39 ms of 2026-11-27.

## Gate (2026-11-30)

Reviewer (Opus, `lane-reviewer`): no wrong behaviour; must-fix 1 (clicksync not run: run, table above), should-fix 3
(module-level memo caches: keyed by plugin; the `scene.ts` change untested: predicate extracted and tested; the scalar
test did not prove the change applies: control reactor added), nits 5 (the beat assertion passed on base: header
fixed; the overlay draw-order claim: softened above; the new over-draw: noted above; `RestDrive` on the raw drive:
< 1e-3 Å, kept; dead `getSoftAudioDrive` / `getAssemblyAxisDrive` in the shader: not this lane's). Skeptic pass not
run: every finding was taken as is and fixed.

## Proposals, ranked (not built: each changes the look, needs a browser, or is a design change)

1. **P1. `approximate` spheres for large scenes** (F2; measured above). Where `LargeStructureLodLevels` is applied
   (`app.tsx` ~531), also set `approximate: true`: HIV 53 → 19 ms. Ring artifacts are visible at this zoom; a Ludo
   look call (or tie it to camera distance, or a "Performance" toggle).
2. **P2. A local-axis cycle step, a preset and an Axis Mode click are a state commit over every representation** (B2,
   B3, B8): `updateAnimationOptions` → `setOptions` → `StructureRepresentation3D.update` per repr, a forced draw, a
   hierarchy re-sync that rebuilds `loadedEntries`. Uniform-only params could be written straight to the render objects.
   Not on the default path (the default cycle is the assembly folds, which commit nothing since fix 1). Design change.
3. **P3. The PDB capsid is built three times** (F1): `loadPdb` builds the mesoscale preset, `ensureSpacefillRepresentation`
   rebuilds it, then the blob swap is a `Recreate`. Load time only.
4. **P4. Load: the symmetry GraphQL fetch blocks the camera reset and runs one structure at a time; the old scene is
   removed before the download; the 126 MB HTDemucs weights download at t = 0 beside the structure** (F3, F4, F9, B7).
5. **P5. The background-flash route calls `canvas3d.setProps` each frame**, which runs `scene.setGlobals` → `r.update()`
   on every renderable (B4a; `canvas3d.ts` ~1382). Guard `setGlobals` when `dColorMarker` / `dLightCount` hold. Only with
   that route on; needs a GL test or a browser check.
6. **P6. React at the status rate** (A4, B9, D4, D6): the overlay rebuilds ~250 SVG nodes and their path strings each
   tick; the open Routes card re-renders every row at ~30 Hz. Memo rows, a per-route meter child, refs for the overlay.
   Not measured after fix 4 (the frame is at 16.7 ms on this machine).
7. **P7. `backdrop-filter` on the always-visible capsule, pill and drawer over a canvas that redraws** (D3) and
   `mix-blend-mode: screen` on the full-window overlay (D2): paused, removing the blend took 30.7 → 18.5 ms before fix
   4; while playing it made it worse. Re-measure on Ludo's display before touching.
8. **P8. Worker DSP** (E1, E3, E4): ~525 ms of DSP per 5 s HTDemucs run, serial with the GPU inference; one complex
   inverse FFT for both channels (−75 ms), two real frames per FFT in the event detector (−90 ms). Worker only; no frame
   cost on the main thread (E: < 10 µs a frame, buffers transferred, no ONNX on the main thread).
9. **P9. Shader work per vertex** (C2, C4): the tumble and the 32-axis search run per vertex (6 per sphere) though they
   depend on the instance. Measured negligible on HIV (`enableAnimation: false` 52.6 against 53.4 ms): low priority.
10. **P10. Analysis micro-costs** (A5–A8, A11–A13): `analyze` is 35 µs a frame (bench), the whole audio math ≈ 47 µs,
    ~8 KB of garbage a frame. Not a smoothness problem.
11. **P11. The 33 ms frame cap makes releases slow below 30 fps** (A9). Known, open.

## Learned

- The jank was not in the audio code: the math is ~0.3 % of a frame. It was the page (SVG filters over a WebGL canvas)
  and drawing when nothing moved.
- Headless Chromium with `--use-angle=metal` renders on the GPU and gives repeatable frame times; the probes here take
  ~2 min each and need the dev server and Playwright (the probes load it from `~/meso-dev-lanes/planar-lens`'s pnpm
  store; adjust the path).
- With stems on, nothing is heard for the first 25 s: a probe must wait it out or every drive reads 0.
- The fork already makes upstream's wiggle and tumble drive-gated (no motion with audio off, core-changes regressions 1
  and 2); fix 2 keeps that and only stops the empty redraws.

## Size

Production lines: ~180 (core ~130, app ~50), against no size in the brief (a review night). Tests ~90, bench ~45.
