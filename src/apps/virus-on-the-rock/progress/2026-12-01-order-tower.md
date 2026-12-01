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

## Rework (Ludo's review, 2026-12-01)

Ludo: "you scaled the object and its not doing what I have in mind. The idea is there is loop animation applied to all
instance, its get distort by the audio reactive route. 1-the parts tower, things fly to a tower at scale. 2- fluid
dynamics particle swirl in a vortex and back to their origin. 3-gravity fall and up. The rise event is a good idea keep
it." (rule added to AGENTS.md)

### Design (advisor-checked before the shader)

- **Parts keep their real size**: `orderScale`, the matrix scale and the shrink-to-fit are gone. The tower is laid out at
  true scale: slot = 2 x bounding radius x 1.15, tower width = sqrt(sum of the slot areas) (roughly square), shelves
  stacked largest first. It may be many times the scene.
- **Three loops**, one global kind (`Tower`, `Vortex`, `Gravity`), each a closed form of home position, rank and phase
  `t` (0..1). Per part `u = clamp(t (1 + s) - s rank, 0, 1)` (s = 0.5, the shelf order staggers), so every part is home
  at t = 0 and at t = 1. `e(u) = smoothstep(0, .35, u) (1 - smoothstep(.65, 1, u))`: out, hold, back.
  - **Tower**: offset `(slot - home) e A` plus an arc toward the camera `sin(pi e A)`.
  - **Vortex** (axis = the camera's up at departure through the scene centre): angle `2 pi 1.5 w(r) e A`, with a
    Lamb-Oseen angular speed `w = (1 - exp(-x)) / x`, `x = (r / 0.35 R)^2` (solid core, 1/r^2 outside); radius grows by
    0.5 e A, spiral lift up to 0.4 R. The part is rotated with the swirl and unwinds on the way back.
  - **Gravity** (down = minus the same up): fall to a floor 1.2 R below the centre as `w^2` over the first 0.3,
    a bounce (12 % of the drop) to 0.42, rest to 0.58, a smoothstep rise back.
- **The routes act on top**: the loop is added to the matrix after tumble / symAxis / object motion, from the *home*
  transform, so every route keeps shaking the parts while they fly and hold (a mix to a target would have erased them).
- **Its own clock** (CPU, `MotionLoopClock`, O(1), allocation-free): `phase += dt (1 + 1 x d) / period`; when the tempo
  is locked the period is the nearest whole number of bars (rate only, the phase never snaps). Amplitude
  `A = clamp(strength + d, 0, 1)`. **Mapping of the route target `Motion loop` (was `order`)**: the drive `d` adds to the
  phase speed (up to 2x) and to the amplitude (how far along the loop parts go). Clock **Continuous**: the phase runs
  while A > 0.001 and rests at 0 (home) below it. Clock **On rise**: the phase rests at 0; the drive crossing 0.5
  upward starts one run (0 to 1), re-armed below 0.2, a kick during a run is ignored. Parts tower / Parts vortex /
  Parts gravity presets: On rise, strength 1, `Section (rise)` -> `Motion loop`.
- Per-object uniforms, the culling relaxation and the LOD fix stay, driven by `A > 0.001` for all kinds. Complex /
  baked objects stay put in all kinds. The redraw tracker now draws every frame while a loop runs (it has a time term).
- **Camera**: untouched. The tower stands to the right of the scene's bounding sphere on its floor; at the default view
  it may be mostly out of frame (far clip and fog follow the camera's focus, not the tower; reported below).
- Old saved routes with `order` load as `motionLoop` (alias at parse time).

### Tests

`order-tower.spec.ts` (layout at scale, loop math per kind: home at 0 and 1, continuity, no scaling, amplitude;
the GLSL carries the TS constants), `audio-motion-loop.spec.ts` (clock, rise kick, tempo lock, mapping, alias).

### Ludo checks

Pick each loop kind (Motion Targets card), play angine, load Parts tower / vortex / gravity (or raise Loop strength
with a beat route on Motion loop): the parts run the loop at real size, the beat routes visibly distort it, a section
rise kicks a run. Machinery of Life and 6CGV.

### Measured (rework; headless Chromium, Metal, `--prd` build, uncapped rAF with a camera nudge per frame, 5 s, angine playing, scripts `shots-rework/loop.mjs.txt`)

Continuous clock, strength 1 with the phase held at 0.5 (every part mid-loop, amplitude 1); "rest" = strength 0 (loop idle).

| scene | rest | Tower | Vortex | Gravity |
|---|---|---|---|---|
| 6CGV (mean ms, p95) | 2.7, 3.8 | 1.7, 3.3 | 3.3, 5.0 | 2.5, 4.0 |
| Machinery of Life, 608 objects | 7.2, 8.2 | 7.9, 9.5 | 7.9, 9.0 | 8.3, 10.0 |

6CGV tower is faster mid-loop than at rest: the parts left the view (the tower is beside the scene, most of it off screen
at the default framing), so fewer fragments are shaded. Machinery of Life: +10 to +15 % while out (the instance grid is
no longer culled, every cell is drawn), the same cost the first version had (+5-8 %) plus a few sin/exp per vertex.
Screenshots (start phase 0.2, mid 0.5, end 0.85), `shots-rework/{6cgv,meso}-{tower,vortex,gravity}-{start,mid,end}.png`.

### Decisions on the camera and the clip

The camera is not moved: the tower stands beside the scene sphere on the gravity floor, at its real size, so for 6CGV
(60 copies of 21 chains, a tower ~12 x the capsid's width) most of it is outside the default view; Machinery of Life's
shows its large parts in a column at the right. Near/far come from the camera's focus; no part was clipped in the six
mid-loop screenshots at the default framing. Zooming out to see the whole tower is the user's; a "frame the loop" button
would be a one-line follow-up (Ludo's call).

### Review (rework)

`lane-reviewer` (Opus): 1 must-fix, 3 should-fix, 7 nits; `lane-skeptic`: must-fix down to a nit (trackball keeps up orthogonal; reachable only by a hand-set camera), N1 new (basis stale while a continuous loop stays out), loop settings not saved with routes up to should; strength-slider pop refuted. Fixed (one commit): degenerate camera basis (test), GLSL rotation columns and pivot pinned plus vortex "routes on top" (tests), clock switch mid-loop no longer snaps home (test), basis placed again where the phase wraps (test), `#define` constants as float literals (test), ui.md entry moved to Motion Targets.
Left open: a kind swap mid-loop jumps parts (no crossfade); loop settings (kind, clock, strength) are not saved with a route list, so an old Parts tower list loads under the current loop settings (Ludo: save them with the list?); the LoopRest pop (about 1 px); a continuous loop with strength > 0 redraws every frame even where nothing is laid out; names `uOrderDrive` / `driveOrder` still carry the amplitude.

## Always-on loop (Ludo on #92, 2026-12-01)

Ludo: "the motion should always be on and looping. the motion accelerate it or slow it down. we could also have a
cycle through the 3 motions."

Built: the loop is always on at full amplitude whenever a kind is chosen (Tower, Vortex, Gravity, **Cycle**; the VotR app
starts on Cycle, the core default is Off so no other Mol* app draws every frame). The strength and the Continuous / On rise
switch are gone. **Speed** = `2^(2 (d - 0.5))` of the route drive d (0.5x at 0, 1x at 0.5, 2x at 1; never stops or
reverses; a 0.3 s time constant keeps the phase continuous); period tempo-locked to whole bars. **Cycle** advances every
round (tower, vortex, gravity), a new kind or Off takes effect at the wrap, when every part is home. **Rise**: a Section
(rise) route to Motion loop is a speed kick; I chose not to make it advance Cycle (it moves on every round anyway).
**Presets**: one featured chip, **Parts cycle**; Parts tower / vortex / gravity stay defined (not chips; the kind is also
chosen in the card). All send the loudness (`amplitude`, gain 1.5, floor 0.2) and the section rise to the loop's speed.

### Measured (always on, no sound, headless Metal, `--prd`; `shots-rework/loop2.mjs.txt`; machine busier than the first run, compare rows within this table only)

| scene | off | Tower | Vortex | Gravity | Cycle |
|---|---|---|---|---|---|
| 6CGV frame mean ms (uncapped, camera nudged) | 6.8 | 5.6 | 8.4 | 7.3 | 6.1 |
| 6CGV draws/s with no nudge | 0.3 | 129 | 116 | 121 | 135 |
| Machinery of Life frame mean ms | 7.5 | 7.7 | 7.8 | 8.3 | 7.6 |
| Machinery of Life draws/s with no nudge | 0.3 | 144 | 125 | 123 | 123 |

Honest reading: the cost is **never idle any more**: with a loop on the canvas draws every frame (here ~120-145/s, the
uncapped rAF of the harness; 60/s on a 60 Hz display) where an Off scene draws 0.3/s. Per frame the loop costs 0-10 % on
Machinery of Life (culling relaxed, every instance-grid cell drawn) and is within noise on 6CGV (parts leave the view).
So the real price is the continuous draw (battery, fan) and, on Machinery of Life, ~10 % of a frame. Possible fix, if Ludo
wants it: a `Pause` while the tab is hidden (the rAF already stops), or cap the loop's redraw to 30 Hz (loop motion is
slow); not built.

### Review (always-on)
`lane-reviewer`: 1 must-fix, 4 should-fix, 5 nits. **Must-fix, fixed (tests first-class in the same commit): a group that appears mid-round (every mesoscale load, boot on an empty scene) re-laid the whole tower and popped every part in flight**; now a changed or new group stays home and joins at the next wrap. Also fixed: smoothing test, core-default-Off test, stale comments, an unreachable line. Left open: a rebuilt render object draws home for one frame (the stale walk runs after the draw); "VotR boots on Cycle" has no test (needs the app); at no drive the loop runs at 0.5x so the period slider reads double; a stale walk per frame (O(objects), no allocation) is now always paid.

## Grid tower and a fixed reach sphere (Ludo, 2026-12-01)

Ludo: "1- tower should be multi colum / multi raw so its not outisde the view. 2- camera near-far should not change, and we should always see everything right it clip too much."

**Tower layout rule** (`layoutOrderTower`): parts at real size, slot = 2 x radius x 1.15; total slot area S; block height `1.1 sqrt(S / aspect)`, width = aspect x height, `aspect` = the viewport's width / height. Shelves (largest radius first) fill a *stack* from the bottom up to that height, the next stack starts to its right; a stack is as wide as its widest shelf, a shelf holds as many copies per row as fit the stack's nominal width. The stack count (1..32) is the one whose block comes out nearest the aspect (score also prefers the smaller block). So a grid of several columns and rows; the shader reads the stack's x offset from `uOrderLayout.w`. The block is centred on the scene's height at its right.

**Fixed near/far**: Mol* derives near/far/fog from `camera.state.radius` / `radiusMax` (`updateClip`, camera distance +- radius), and the controls cap the camera distance at 10 x the scene radius. Core change (own commit, `core-changes.md`): `Camera.clipSphere` (xyz, radius), a sphere `updateClip` keeps inside the clipping radius, far and fog. The app computes it once per layout (`loopReach`): the scene sphere, the tower block plus its arc, the vortex (1.5 R out, 1.4 R up) and the gravity floor (1.2 R down), each plus the largest part radius; near, far and fog then depend only on the camera, never on the loop's phase. A bug found by the screenshots: a camera inside the sphere got `near = 0` (a projection that cannot be inverted: the view froze); near now keeps `far / near <= 1e4` (test, failing without the fix).
**Framing (built, as proposed in the brief: Ludo, say if you do not want it)**: at the first layout with parts, and again when the reach has grown by a quarter, the camera moves once (600 ms) to see the whole reach sphere along its present direction (the distance fits the sphere in both directions of the viewport; the controls' max distance is raised to it). At real size the tower of 6CGV (60 copies of 21 chains) is about 9000 wide against a scene of 1000, so after the framing the capsid is a small object in the left of the view; Machinery of Life's tower is about 2x the scene. A tower no taller than the scene's height is impossible at real size (it would be a ribbon 25 x the scene wide): decided against. Near/far and fog: constant at 1.1 / 10911 for 6CGV (10194 / 21886 after the framing), 14067 / 30201 for Machinery of Life, at every phase of every kind (the log of `shots.mjs.txt`).
Screenshots (every kind, phases 0.2 / 0.45 / 0.6 / 0.8, both scenes): `shots-grid/`. Known cost: the fog (default 50) now starts at the camera and ends at the far plane of the larger sphere: thinner than before while a loop runs.

### Review (grid tower and reach)
`lane-reviewer`: 0 must-fix, 4 should-fix, 5 nits; no position found that escapes the reach sphere. Fixed: the reach and the framing hold only what the chosen loop reaches (Vortex / Gravity no longer carry the tower block; Cycle and Tower the union), framing again when the scene changes (another structure resets the camera), the controls' raised max distance restored when the loop goes Off, stale comments, the reach recomputed after a mid-round layout, `core-changes.md` note on the near clamp. Left open: the framing's 600 ms move can fight a drag; near is clipped at far x 1e-4 while a loop runs.
