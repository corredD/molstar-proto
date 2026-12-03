# Shape loop: the parts rearrange into a shape or a face (2026-12-02, lane `shape-loop`)

## Brief

- **Asked** (Ludo's words, 2026-12-02): "Drew Berry made a really nice animation for Björk, he used proteins to build
  Björk's face. This is a nice motion. We should prepare several examples of motion like this that rearrange (properly)
  pieces and proteins into well known shapes and faces. This should be feasible using FFT (like super fast docking) but
  we use it to fit a shape or a face. Or simply use some protein diffusion models that would do it for us. Find the best
  approach, and build some preset motions that we will add to the cycle of motion."
  **Check:** play a song on 2TBV (and on Machinery of Life); pick the Shape loop (or let Cycle reach it): the capsid's
  parts leave home, fly and settle into a heart / a face / a word, nothing overlapping, every part at its real size and
  never mirrored; the beat routes keep shaking them while they hold; they fly home at the end of the round. Load your
  own picture as the shape (a face photo): the parts draw it.

- **Approach (coordinator, after reading the code; the lane re-checks it):**
  - **Not a diffusion model.** Chroma's ShapeConditioner (Ingraham et al., Nature 2023) generates a *new* protein whose
    backbone takes the shape; it does not rearrange the virus's own pieces, needs a CUDA GPU and licensed weights, and
    runs minutes per sample. Kept for static glyphs (the alphabet's digits), not for this motion.
  - **Targets from a shape, placed at real size, FFT where it pays.** A shape is a 2D density (an image: grey = how
    dense; a silhouette; a word drawn with a canvas font; a user-dropped picture) with an optional relief (depth from
    brightness) so it is a shallow 3D bas-relief facing the camera.
    1. Size: the shape's area is set by the parts' total slot area (the tower's rule: slot = bounding diameter x
       SlotPadding), so the shape grows to fit the parts; parts are never scaled (AGENTS.md rule, Ludo 2026-12-01).
    2. Placement, largest kind first: the free space of the shape is a grid; for each kind, the correlation of its
       disc footprint with the free, dense-enough grid (one FFT correlation per kind, the Katchalski-Katzir 1992 docking
       trick, doi:10.1073/pnas.89.6.2195) gives every position where a copy fits at once; copies take the best positions
       by density, each placed copy is stamped out of the grid. Then a few Lloyd steps of weighted Voronoi stippling
       (Secord 2002, doi:10.1145/508530.508537) per kind even out the spacing without overlap. Mol* has an FFT
       (`mol-math/linear-algebra/fft` or the one VotR's analyser uses); read before adding any.
    3. Assignment: which copy goes to which target: short paths, no crossing swarm. O(n log n): sort homes and
       targets along the same axes (a space-filling curve or projections on the view's right/up), match by rank, within
       each kind. No Hungarian over 100k parts.
    4. Orientation: parts keep their home rotation (never mirrored); optional later: turn an elongated part to the
       shape's local contour.
  - **Motion: reuse the loop machinery, not a new path.** Attract (#93) already holds a per-part offset texture that a
    fragment pass advances and `applyLoop` reads, with collisions. The Shape loop is a new `MotionLoopKind` `'shape'` whose
    per-part target offset (target - home) is uploaded once per round to a texture; the shader eases home -> target ->
    home as a closed form of the loop phase (like Tower), or, if it reads better, Attract's spring toward the target
    with its collisions. The lane measures both on 2TBV and picks; the routes stay on top (added, never replacing).
  - **Shapes shipped:** procedural only (no downloads): a heart, a star, a smiley face, a five-point "Mol*" word, a
    stylized face drawn from canvas paths (eyes, nose, mouth, hair outline, shaded), the AUTINLAB greeting via the
    canvas font; plus **Shape from picture**: the user drops an image (a face photo) and it becomes the density.
    No real person's likeness is shipped (no Björk face); a picture is the user's own, kept in memory only.

- **Spec:** `_spec/features.md` (a Shape loop row and one per shipped shape), `_spec/ui.md` (the Shape option in the loop
  select and Cycle, the "Shape from picture" control), `_spec/core-changes.md` (each mol-gl/mol-geo change as its own
  commit). If `_spec/motion-registry.md` exists by then (lane motion-registry), add the rows there instead.
- **Tests:** `_spec/shape-loop.spec.ts`: no two placed slots overlap (pairwise via a grid, n and 4n with a quadratic
  control); every target inside the shape's mask; slot size = the part's real bounding diameter x SlotPadding (never
  scaled); the assignment is a bijection per kind and its mean path is shorter than a random matching's; home at phase
  0 and at the loop's end (the order-tower spec's rule); deterministic for one seed. A `mol-gl` spec if the shader or
  texture path changes (`attract` has one to follow).
- **Touches:** `src/mol-geo/geometry/motion-loop.ts` (the kind), `src/mol-gl/shader/chunks/common-animation.glsl.ts`
  (`applyLoop`), `src/mol-gl/renderer.ts` / `src/mol-gl/attract-sim.ts` or a sibling (the target texture),
  `src/mol-gl/renderable/schema.ts` (its uniforms), `src/apps/virus-on-the-rock/order-tower.ts`, `order-tower-ports.ts`
  (the layout input), a new `src/apps/virus-on-the-rock/shape-targets.ts` (shapes, placement, assignment: pure, tested),
  `audio-reactive-presets.ts` (a preset or two that open on the Shape loop), the loop select UI. **Stays off** `app.tsx`
  beyond the wiring of a port (lanes entry-card and share-link will touch it); if more is needed, stop and report.
- **Size:** ~600 production lines (shape-targets ~300, shader/texture ~120, wiring/UI ~100, presets ~40), tests apart.
- **Lane model:** Opus: mostly design and hot-path (shader, the placement over 100k parts).
- **Steps and models:** 1. read Attract / order-tower / applyLoop and the FFT available (Sonnet) 2. shape-targets.ts
  with its spec, failing first (Opus) 3. the shader/texture path (Opus) 4. presets + UI (Sonnet) 5. headless check
  with screenshots on 2TBV and Machinery of Life at the hold, the near/far reach unchanged (Sonnet) 6. checks (Sonnet)
  7. gate (Opus) 8. PR to `virus-on-the-rock`.
- **Port:** 1356.

## Built

- **Shape loop** (`MotionLoopKind` `'shape'`, shader id 5, fifth of Cycle): every part flies from home to a target in a
  shape facing the camera at the scene's centre, holds, flies home; a closed form of the phase added to the routes'
  transform, translation only (no scale, no mirror). Stagger 0.15, hold 0.25-0.8: every rank is on its target together over
  phases 0.348-0.696 (`shapeHoldWindow`), so the picture is whole for about a third of the round.
- **Placement** (`shape-targets.ts`, pure): a density raster; the shape is sized from the slots' area (slot radius =
  bounding radius x SlotPadding, as the tower's) at 40 % fill of the weighted area, grown 15 % (area) per try until every
  copy fits (one try on every shape and scene measured). Grid of half the smallest slot radius, capped at 2^20 cells;
  kinds in radius classes (ratio 1.25), largest first; per class one exact Euclidean distance transform of the taken
  cells is the fit map, cells taken densest first (counting sort, a seeded hash mixes equal densities), a spatial hash keeps a
  class's copies apart, the placed discs are stamped conservatively (radius + half a cell diagonal). Copies of a class are
  dealt to its kinds interleaved, so each kind spans the shape.
- **Assignment**: homes (on the view's right/up) and targets sorted along one Hilbert curve over their own boxes, matched by
  rank, per kind: a bijection, mean path < 0.75 x a random matching's in the spec. O(n log n).
- **Runtime** (`OrderTower`): at a departure with Shape in the chosen loop, the 2D layout (cached by shape and kinds) and
  its radius in the reach; at the start of a round of Shape, the world targets (one base per group, shared by its
  representations) written once into the manager's `shapeTargets`, uploaded by `ShapeTargetTexture` when the version
  changes. Nothing per frame. Camera framed again when a round of Shape reaches past the framing (the 25 % rule stays for
  the other loops).
- **Shapes**: heart and star (dense rim, lighter inside), smiley, a stylized line face (no likeness), Mol* and AUTINLAB
  in a canvas font, Shape from picture (file picker or drop; darkness x alpha, contrast-stretched, 160 px, in memory only).
  Cycle takes the next shape each round of Shape.
- **UI**: Shape chip in the loop row; with Shape or Cycle, a Shape row and a Shape from picture chip. **Preset** Parts shape.
- Screenshots at the hold (phase 0.5, Zen, a song loaded, routes on), in `2026-12-02-shape-loop/`: `2tbv-home`,
  `2tbv-{heart,smiley,face,autinlab}-hold`, `mol-home`, `mol-{heart,smiley,face,autinlab}-hold`.

## Decided

- **Closed form, not the spring** (lane, with the advisor): exactly home at 0 and 1, exactly on target at the hold, no
  state, no pass a frame. Attract's collisions are a shell around the attractor, not part against part, so its spring could
  not promise "nothing overlapping" at the hold; the overlap guarantee comes from the placement. The spring was not built or
  measured on 2TBV (the brief asked to measure both): the closed form met the check on both scenes, so building a second GPU
  path to compare was not worth its size. Open if Ludo wants the springy settle.
- **Distance transform, not FFT** for the fit map: the footprint is a disc, for which the distance transform of the taken
  cells is exact and O(cells); an FFT correlation (Katchalski-Katzir 1992) gives the same map at O(cells log cells) with a
  float threshold. Mol*'s `mol-math/fourier-transform/fft.ts` is not used.
- **No Lloyd steps** (Secord 2002): the densest-first random sequential placement on a grid is already irregular and
  evenly spaced at the scales seen; Lloyd would need a Voronoi pass per step and an overlap check per move. Open.
- **Shapes centred on the scene**, in the plane facing the camera at departure; a part's rank is the tower's (largest
  shelves leave first).
- **Rim-dense heart and star** after the first 2TBV shot: a filled heart of 360 parts read as a round cloud.
- `SlotPadding` moved to `shape-targets.ts`, re-exported by `order-tower.ts` (no import cycle).
- New ports on `OrderTowerPorts` are optional (`active`, `shape`, `shapeTargets`, `OrderPart.transforms`): without them
  there is no Shape loop and the tower specs' fakes are unchanged. `app.tsx`: one field (`shapes`) and the port argument.

## Learned

- 2TBV is 360 parts in 3 kinds; Machinery of Life 15,036. Layout in node: 24 ms (180 parts), 72 ms (2k), 90 ms (20k,
  grid capped); jest is ~30x slower than node for this code (ts-jest), so the scaling guards use ratios.
- Touching discs (distance exactly 2s on the grid) fail a float32 pairwise check by 1e-5: the class hash rejects touching.
- Headless (Metal), while the loop runs: 2TBV median 15.8 ms / p95 19.6, Machinery of Life 16.2 / 19.0.
- Reach (clip sphere radius) at the hold: 2TBV 1653 (heart) to 3479 (AUTINLAB, a long word), MoL 6379 to 13331; near/far
  follow it, nothing clipped in the shots. A long word makes the camera pull far back.
- clicksync on 1356 (the frame gained one field): drums only HEARD median 23 ms, bass only 62 ms, full preset 50 ms,
  gain x2 peak ratio 1.98 (expect 1.9-2.1).

## Size

Brief ~600 production lines; built ~890 (+~45 removed): `shape-targets.ts` 379 (brief 300: the procedural shapes, the
distance transform and the Hilbert sort took the room), `shape-sources.ts` 145 (not in the brief's split: the words, the
picture and the cycle of shapes), `order-tower.ts` +113, core ~175 (brief 120), UI 46, presets 18. Tests ~540 lines.

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
| M1 a representation rebuilt mid-round keeps `uShapeBase` -1 (stays home while its sibling holds the shape) | must-fix | confirmed | `83149b2105` |
| N1 (skeptic) an object hidden at the departure, shown mid-round, keeps an earlier round's base (reads another group's targets) | must-fix | confirmed | `83149b2105` |
| M2 the class hash sized by the class's own slot: a tiny part beside large ones allocates GBs | must-fix | confirmed | `f27afd1df8` |
| N2 (skeptic) radius 0 (FastBoundary single-point unit) throws a RangeError in didDraw | should-fix | confirmed (synthetic) | `f27afd1df8` |
| S3 one-entry layout cache: Cycle of shapes lays out every round (233-784 ms on 40 kinds) | should-fix | confirmed | `4ab1801ac3` |
| S5 scaling guards without a quadratic control; no guard on a round's cost | should-fix | confirmed | `c3babfbdc3` |
| S6 inside test counted density <= 0, not <= mask level | nit (was should-fix) | confirmed, test gap | `9fb5057696` |
| S4 no float textures (WebGL1 without OES_texture_float): parts fly to (1,1,1) | nit (was should-fix) | confirmed by reading | open |
| silent result if 16 tries fail | nit | plausible, not triggered | open |
| `uShapeBase` set before the transforms guard | nit | refuted (units objects carry aTransform) | — |
| `layShape` with no source keeps stale targets | nit | refuted for the UI, plausible via API | open |
| file input `display: none` vs `vor-file hidden` | nit | confirmed | `ebc53d001c` |
| `ShapeSources.choice`/`picture` public BehaviorSubjects (two write paths) | nit | confirmed | open |

Gate: lane-reviewer then lane-skeptic (Opus). A first failing-first test for M2 (20,000 parts beside a 0.05 radius) grew a
jest worker past 80 GB before it was killed; the test was shrunk to read `layout.cells`, and the spec now runs under
`node --max-old-space-size=2048 jest -w 1`. Screenshots predate the review fixes (none changes the picture at the hold).
