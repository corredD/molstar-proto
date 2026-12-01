# order-tower: the parts fly to a tower on the right, ordered, and back

Lane `votr/order-tower`, worktree `~/molstar-votr-lanes/order-tower`, port **1352**. Base `virus-on-the-rock` at 9ae3a78b25.

## Brief

**Ludo (2026-11-30), TODO "Ordering animation":** the parts of a scene fly out to a tower on the right, ordered (one
shelf per entity, copies side by side), then fly back; the audio drives it (a route target `order`, 0 = assembly,
1 = tower). Check: 6CGV and the Machinery of Life scene, a section rise sends the parts to the tower and the next fall
brings them back.

### Decisions (mine, before code; challenged by the advisor, see Decided)

- **No per-instance attribute.** The brief's `aOrderTarget` would cost 16 B per instance on every render object (a
  quarter of `aTransform`) and an upload per scene change. The slot is a function of the instance index the shader
  already has (`aInstance`) and two per-object `vec4` uniforms (`uOrderLayout` = columns, pitch, row pitch, first row's
  y; `uOrderRank` = scale, rank base, rank span): `col = i mod K`, `row = i / K`. Layout cost is O(render objects),
  not O(instances); the n/4n guard is on the layout over objects and on the per-object slot math.
- **The tower basis is global uniforms**, `uOrderOrigin` (xyz, w = arc height), `uOrderRight`, `uOrderUp`; capturing
  the camera's right when the parts leave changes three vec3, never instance data. `uOrderDrive` gates everything
  (`<= 1e-3` returns the transform: one uniform branch at rest).
- **Flight:** `p = clamp(d*(1+s) - w*s, 0, 1)`, s = 0.5, smoothstep, an arc toward the camera (`sin(pi p)`), the part
  keeps its orientation (and its tumble) and shrinks by the layout's scale about its own centre: the destination is the
  slot's centre, reached exactly at p = 1.
- **A shelf is a part, not a render object:** one per (structure, symmetry group) from `getAudioAffectBinding`, so the
  cartoon and the surface of one chain go to the same slot. Complex ("serial") visuals bake every unit into one mesh and
  stay put; so do objects whose `uAudioAffectInstances` is 0.
- **Culling (D18):** while `uOrderDrive > 1e-3`, objects with a slot are tested against the frustum, hi-Z and the
  object LOD with an open frustum and no occluder, the instance grid is culled with the open frustum too (every cell
  drawn; the cell LOD stays by the home position); the scene's bounding sphere includes the tower (camera near/far, fog).
- **Redraw:** the order drive has no `uTime` term, so the audio redraw tracker draws on a change of it, not every
  frame at rest at 1.

### Spec sections changed

audio-routing-spec.md (target `order`: value and unit, no motion to turn on), features.md (Ordering animation row, the
culling row), architecture.md (the culling line), core-changes.md (core entries), ui.md only if the editor needs a label.

### Tests

- `order-layout.spec.ts`: shelves per group, sorted by size then name, one shelf per (structure, group) however many
  representations, ranks 0..1 in order, serial/baked objects skipped, n and 4n scaling guard with a quadratic control.
- `order-flight.spec.ts` (the shader's math mirrored in TS, the GLSL string checked to contain the same constants):
  drive 0 = identity, 1 = every part on its slot, staggered, monotone, returns exactly.
- routing: old saved route files load unchanged; `order` is a known target and a zero drive.
- culling: the renderer's moving test and the scene's extra bounds (`scene` spec).

### Ludo checks

6CGV and the Machinery of Life scene, Parts tower preset: a section rise sends the parts to a tower on the right, the
next fall brings them back; the camera stays where it is.

### Size and models

Core ~250 lines (schema 12, shader 60, renderer 60, scene 30, canvas3d/redraw 25, routing 10, loop 15, preset 20),
app ~220 (layout module, wiring ~25 in app.tsx), tests ~350. Design and shader/culling: Opus (this session advised);
measuring and the checks: scripts; review gate: Opus agents.

## Decided

- **Advisor (before shaders):** keep the slot-from-`aInstance` design; do not grow the scene bounding sphere (camera
  reset on a bounds jump, `lodMotionScale` divides by its radius, the tower would drift right on every departure);
  one pivot per shelf, not `uInvariantBoundingSphere` (cartoon and surface have different ones and would split);
  check every vertex path calls `applyTransformAnimation` and that impostor radii follow the scale; check the meso
  objects have a `units` binding; `Section (rise)` is a pulse; exempt `order` from the duck; relayout when a render
  object is rebuilt; integer-safe `floor((i + 0.5) / K)`. All taken; the answers below.
- **Slots from `aInstance`, no attribute** (me, brief). 21 shelves x 60 copies on 6CGV, 608 render objects on the Machinery
  of Life scene: nothing uploaded per instance, layout O(shelves).
- **Not the scene sphere** (advisor): near/far come from the camera's focus (`camera.ts updateClip`), not the scene
  sphere, so a tower inside the view needs no grown bounds. Culling is relaxed per object instead (`renderer.ts`).
- **The tower is placed in the view, not beside the scene** (me): on the camera's right at the target's depth, 62 % of
  the half width wide, 85 % of the half height up and down, so it is on screen however the user framed the scene.
  Ludo's "right is the camera's right when the parts leave": captured at departure (`placeOrderTower`).
- **Per-object uniforms are not `'material'`** (found in the first run: all 21 shelves collapsed onto one row, since the
  objects of one representation share a material id and a material uniform is set once per id).
- **A shelf = (structure, symmetry group)**, sorted largest bounding radius first (bottom), ties in unit order; one band
  per shelf, its height following the root of the area its copies take (equal bands made a hundred-shelf Machinery of
  Life tower unreadable, the first try); each shelf scaled alone to its band; orientation kept; leave order = shelf order
  (stagger 0.5 of the drive), return reversed by the same math.
- **Impostor radius** scales with the part (`orderScale` in `spheres.vert`, `cylinders.vert`): the matrix scale does not
  reach them. Text, images and volumes are not moved; points and lines run the animation chunk and move (review nit, corrected).
- **Complex visuals and baked meshes stay put** (`units` bindings only, `uAudioAffectInstances` 0 skipped).
- **`Section (rise)` is a pulse**: the preset's route has a 0.7 s attack and a 6 s release, so the parts return as the
  section settles, not on a fall event; a true "out until the next fall" needs a latch (open question for Ludo).
- **Order is not ducked** (advisor): a state, like Camera step.
- **A preset chip** (me, advisor: otherwise Ludo cannot load it in VotR): Parts tower in `FeaturedPresetNames` after Phrase Tour. The 6CGV tower reads well; the Machinery of Life one is a table of dots (hundreds of shelves, parts under a pixel). Ludo's call to drop it.

## Built

Core commits (`core: ...`, listed in `_spec/core-changes.md`): schema, shader chunk, renderer (global uniforms, relaxed
culling), redraw tracker, route target, loop, manager's `orderBasis`, the preset. App: `order-tower.ts` (layout, placement,
the state machine), `order-tower-ports.ts` (the plugin's parts), one subscription in `app.tsx` (a dozen lines). Tests:
`_spec/order-tower.spec.ts` (17), `audio-order-route.spec.ts` (5), `audio-redraw.spec.ts` (+1).

### Measured (headless Chromium, Metal, uncapped rAF with a camera nudge per frame, 6 s, `tower.mjs.txt`)

| scene | build | drive | mean ms/frame | p95 |
|---|---|---|---|---|
| Machinery of Life (608 objects) | base | 0 | 8.2, 7.9 | 11.9, 10.5 |
| | this lane | 0 | 8.2, 8.3 | 10.8, 11.3 |
| | | 0.5 | 8.9, 8.4 | 10.8, 10.5 |
| | | 1 | 8.8, 8.6 | 10.6, 10.5 |
| 6CGV (24 objects) | base | 0 | 2.9, 2.9 | 5.3, 5.4 |
| | this lane | 0 | 2.8 | 5.0 |
| | | 0.5 | 3.0 | 5.5 |
| | | 1 | 2.5 | 4.9 |

No regression at drive 0 (the two extra per-object uniforms cost nothing measurable). At drive 1 the Machinery of Life
scene costs +5-8 % (every instance-grid cell is drawn, none culled). A second 6CGV run overlapped with `tsc` and `jest`
and is discarded. At rest nothing draws (0.2 draws/s with a held drive, redraw on change only).

### Culling proof

The Machinery of Life scene is 608 instanced LOD **spheres** (`dump.mjs.txt`: all 608 have `lodLevels` and an instance
grid), so it exercises the instance-grid culling and the per-instance LOD. The CPU picks an instance's level by its home
distance and the vertex fade used its moved position: spheres now fade by the home position while the parts are out
(a core commit). Mesh, cylinder and line objects with an object-level distance band (`uLod.w` 0) fade in the fragment
shader by the moved position, which is not changed (none in either scene).

`meso-close-culling-relaxed.png` (the camera 0.3 of its distance from the tower): the tower is drawn.
`meso-close-culling-off.png`, the same view with the relaxation off (`cull.mjs.txt` sets a global the renderer read
temporarily): the instance grid culls the parts, the view is empty. `meso-close-final.png` and `meso-far-final.png` (the camera at 0.3 and 4 times its distance, after the LOD change), `meso-far-culling-off.png`; `meso-tower.png`, `6cgv-tower.png`,
`6cgv-flight.png` (drive 0.5, the stagger).


## Review

`lane-reviewer` (Opus): 1 must-fix, 7 should-fix, 3 nits; `lane-skeptic` confirmed 7 of 8, split one, found one more (N1).
Fixed (tests added with the fix, not before it, for this batch):
- ortho tower size (always the field of view and distance); a shelf wider than the tower (scale capped by width / slot);
  no draw after a layout and N1 (`requestDraw` after each layout); redraw rest 1e-6 vs 1e-3 (core commit); groups kept
  after a clear (map cleared after layout, scratch blanked); hidden objects skipped; tests: rebuild with changed copies,
  quadratic control on the walk, the draw request, the width cap.
Left open, for the queue:
- **Parts whose home is behind or inside the camera on LOD-level objects** (meso, camera inside the scene) are dropped by the
  cell LOD band in `renderable.ts cull()` and by the sphere fade; fix is a bypass of the band in `cull` while flying.
- A scene change while the parts are out lays the new parts into the old tower (the drive survives Clear).
- No automated test of the renderer's `flying` bypass (proven by the screenshot pair); GLSL slot math only substring-checked.
- `parts-tower` shows in the Mesoscale Explorer's list where its route does nothing.

`requestDraw` inside `didDraw` does draw: `forceNextRender` is cleared before the render (`canvas3d.ts` 703), so the
request survives to the next frame (read, not screenshotted).

## Size against the brief

Brief: core ~250, app ~220, tests ~350. Built (`git diff --numstat origin/virus-on-the-rock...HEAD`): see the PR body;
the layout module took more than planned (two layouts, the bands) and the tests about as planned. The `uOrderRank` of the
Decisions above is superseded by `uOrderPivot.w` and the rank span in `uOrderRight.w`. What was learned: a material
uniform is set once per material id (the objects of one representation share it); mesoscale spheres are all instanced
LOD objects; equal bands made the many-shelf tower unreadable; do not write fixes and their tests in one commit.
