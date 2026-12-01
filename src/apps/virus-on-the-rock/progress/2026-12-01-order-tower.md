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

(filled in as the lane goes)
