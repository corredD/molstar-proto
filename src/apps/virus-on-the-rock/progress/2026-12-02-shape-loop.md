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

## Decided

## Learned

## Size

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
