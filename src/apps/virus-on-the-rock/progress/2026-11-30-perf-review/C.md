# Reviewer C: GPU / render path

Read-only review of branch virus-on-the-rock in /Users/ludovicautin/molstar-votr-lanes/perf-overnight. Paths are under `src/`.
Severity: jank = visible hitch; steady GPU / steady CPU = per-frame cost; minor = small.
"unverified" = read from code, not measured. No numbers here were measured; all gains are estimates from the code.
All proposals are for Ludo to try in the browser. Nothing was edited.

Measuring in the browser (applies to every finding): `setTimingMode(true)` is exported by the viewer bundle
(`apps/viewer/app.ts:29`, `mol-util/debug.ts:48`). It turns on `webgl.timer.mark(...)` around `Canvas3D.render`,
`DrawPass.render`, `PickHelper.render`, `MultiSamplePass.*` (GPU timer queries, printed with `consoleStats()`).
Otherwise: Chrome Performance panel with the GPU track, or toggle the setting and compare FPS at a fixed window size.

## Answers to the six questions (short)

1. Uniforms. The audio frame is global: `renderer.setAudioFrame` (`mol-gl/renderer.ts:959-1003`) writes 33 `globalUniforms`
   cells (`:325-359`) with `updateIfChanged`. They are uploaded by `program.setUniforms(globalUniformList)` at
   `renderer.ts:418-423`, once per program switch per pass (`globalUniformsNeedUpdate` is set true again when the program
   changes, `:412-415`, and at the start of each pass, `:554`). The per-object axes (`uAudioAssemblyAxes` v3[32] = 96 floats,
   `uAudioAssemblyAxisCenter`, `uAudioAffectRanges` v4[8] = 32 floats, and ~25 scalars) are `'material'` uniforms
   (`mol-gl/renderable/schema.ts:454-486`). They are uploaded on a program change or when `materialId` differs from
   `state.currentMaterialId` (`webgl/render-item.ts:243-251`). `materialId` is one per representation
   (`mol-repr/structure/units-representation.ts:45`), so all units of one representation share one upload per pass.
   Per renderable (not material) uniforms are re-uploaded on every `render()` (`render-item.ts:239,253`).
   Mol* has NO value cache for uniforms: `webgl/program.ts:242-249` calls `gl.uniform*` for every entry, arrays included
   (`uniform.ts:57-70`). The fork adds nothing to the per-renderable list. Cost per renderable per pass is about 30 scalar
   calls + 2 array calls (axes, ranges) when its material changes: small (estimate 10-30 us per renderable per pass,
   unverified). Uniforms that the compiler drops (`uAudioWiggleSource/Strength/Floor`, `uAudioTumble*`,
   `uObjectTransformSource/Strength/Floor`, `uAudioAffectCount/Instances`, `getAudioSource` / `getSoftAudioDrive` are declared
   but never read) get `location === null` and are skipped (`program.ts:247`), so they cost nothing per frame.
2. Vertex cost: see C2, C4, C8. It is real ALU work per vertex, not per instance. No `#ifdef` gating, all runtime branches.
   No runtime shader recompile comes from the audio features (C8).
3. Fragment cost: negligible (C9).
4. Pick: the scene is marked pick-dirty on every rendered frame (C5). A hover event then re-renders the scene in the pick
   pass with the animated vertex shader. No pick work happens without pointer movement.
5. Post: SSAO multi-scale runs every rendered frame and is the biggest fixed cost (C3). Temporal multisample costs 2 extra
   full-screen blits per frame while the scene changes, not extra scene renders (C7).
6. `calculateHasAnimation` is cached (`mol-gl/scene.ts:480-485`, dirty only at add/remove/visibility/update,
   `:200,228,394`), not per frame. But what it says drives a full redraw every frame (C1).

## Findings, ranked by expected gain

### C1  `scene.hasAnimation` is static config, so with the presets every frame is a full re-render, even in silence   [steady GPU]
- File:line: `mol-canvas3d/canvas3d.ts:701-703` (`activeAnimation = renderer.props.enableAnimation && scene.hasAnimation;
  shouldRender = ... || activeAnimation`), `mol-gl/scene.ts:328-348` (the test only reads amplitude, speed and frequency
  uniforms and the Enabled flags), presets set `tumbleAmplitude: 6-9`, `wiggleAmplitude: 0.2-0.7`
  (`mol-plugin-state/helpers/audio-reactive-presets.ts:76-80,115-119,...`).
- What: once a preset has set those amplitudes, `hasAnimation` is true for the rest of the session. `render()` then
  draws every rAF tick (60/s) whether or not any audio drive is above 0, whether paused or silent. The fork's
  `AudioRedrawTracker` (`mol-canvas3d/audio-redraw.ts`) was written to avoid exactly this redraw, but `activeAnimation`
  bypasses it. (With default amplitude 0 the tracker is the only gate; with presets it is dead code.)
  In the fork every motion term is drive-gated: `applyWiggle` amplitude is 0 unless `wiggleDrive > 0` or a wiggle texture
  layer exists (`common-animation.glsl.ts:183-186,189-192`), `applyTumble` returns the input transform unless some drive is > 0
  (`:221-229`), `applyObjectTransform` scales by `uAudioDriveObject` (`:330-332`). So a frame with all drives 0 renders the
  same pixels as the last one.
- Cost: a full frame (opaque pass + SSAO + SMAA + temporal-AA blits) per tick for nothing. Scales with pixels x scene vertices.
  It is 100% of the GPU load when paused or between songs, and any quiet passage. During loud music the drives are mostly
  above 0, so the gain there is small.
- Proposal: keep the tracker as the only gate for audio, and make the static flag audio-aware. In `Canvas3D.setAudioFrame`
  (`canvas3d.ts:1270-1273`) compute `audioMotion = any(drive* > 0) || scopeCount>0 with a motion kind and drive > 0`
  (extend `AudioRedrawTracker.next` to return that; it already has the frame), keep one extra frame after it falls to 0 (the
  tracker already does that for the wave), and use
  `activeAnimation = enableAnimation && scene.hasAnimation && (audioMotion || sceneHasWiggleLayers)`.
  `sceneHasWiggleLayers` is the upstream `wiggleAverage > 0` part of the test (`scene.ts:333`) because wiggle-theme layers
  move without audio. Gate the uTime-only terms the same way: the wave (`:295-308`) is already in the tracker.
- Measure: pause audio, open the Performance panel or `consoleStats()`: GPU frames per second should drop from 60 to ~0
  (`didDraw` stops firing; the `didDraw` subscriber `app.tsx:182` calls `channels.update()` on every draw, so its CPU
  cost also drops). Check by counting `canvas3d.didDraw` emissions per second.
- Risk to look: none while drives are 0. Risk is a missed redraw if a drive source is not in the frame (check every
  `uAudioDrive*`, scopes, and `uObjectTransform` with `drive` coming from `scopedDrive(7)`). Also the beat-flash background
  route needs `requestDraw` itself (it does, via `setProps`).

### C2  Instance tumble (and the symmetry-axis search) is evaluated per vertex, 6 vertices per sphere, though it only depends on the instance   [steady GPU, scales with atoms]
- File:line: `mol-gl/shader/spheres.vert.ts:124` (`applyTransformAnimation(aTransform, aInstance, ...)` runs in `main`,
  once per vertex; `VertexID % 6` at `:104-112` makes 6 vertices per sphere, `geometry/spheres/spheres.ts:355`), same call
  in `cylinders.vert.ts:50`, `lines.vert.ts:52`, `assign-position.glsl.ts:5` (meshes: once per mesh vertex, so a "blob"
  surface mesh pays it per triangle vertex). Body: `common-animation.glsl.ts:218-325` (tumble), `:327-381` (object).
- What: for each vertex, with `driveRandom > 0`: 6 `fbm` calls (3 for angles `:239-241`, 3 for offset `:259-261`), each
  3 `noise` = 24 `sin` hashes (`common.glsl.ts:287-309`) = 144 `sin` plus 6 sin/cos for the rotation. With `driveSym > 0`:
  `getResolvedAssemblyTumbleAxisVector` loops up to 32 axes (`:137-150`), each iteration doing a `mat3 * vec3`, `length`,
  divide, `dot`, `abs`: ~25 flops x 32 = ~800 flops per vertex. With the wave on: 3 `sin` (`:304-306`). `scopedDrive` is called 5 times
  (`:221-226`) but loops 0 times when no route is narrowed (cheap).
  All of this is identical for every atom of the same instance, so it is repeated (atoms per instance x 6) times.
- Cost: vertex ALU, steady, only while those drives are above 0. A capsid of ~60k spheres: 360k vertices x ~200 sin ~= 70M sin
  per color pass (and again in every other pass that draws the scene, see C5/C6). A mesoscale scene of 5M atoms (30M vertices),
  only if its instances are whole objects with many atoms each. Estimate ~1-2 ms for one capsid on M1-class, ~10 ms+ for
  mesoscale (unverified; order of magnitude only).
- Proposal, cheap (A): resolve the axis in the instance's model frame. If the instance transform is a rigid motion,
  `dot(radial, basis*axis_i) == dot(transpose(basis)*radial, axis_i)`: compute `radialLocal = transpose(basis) * radial`
  once and loop `dot(radialLocal, uAudioAssemblyAxes[i])` against axes the CPU has normalized (do the
  `length/normalize` once on the CPU in `syncStructureAssemblyAxes`, `assembly-symmetry-axis.ts:181`).
  Removes ~80% of the loop cost; then `bestAxis = basis * axes[bestIndex]` once. Valid only if `basis` has no
  non-uniform scale (instance transforms from assemblies and cellPACK are rigid; verify by `determinant`).
  Proposal, larger (B): move the per-instance part to a tiny pre-pass: render N instances (N = instanceCount, tens to
  thousands) to a float texture (4 texels per instance = the animated transform), then in the vertex shader replace
  `applyTransformAnimation` by 4 `texelFetch`. Removes tumble ALU for all vertices (gain ~100% of the tumble cost). One
  pre-pass per frame per renderable that animates; share it across color/pick/depth passes within a frame (key on `uTime` and
  the audio uniforms). Biggest engineering (new renderable, schema, per-pass sharing), only worth it if (A) is not enough.
- Measure: temporarily set `driveSymAxis`/`driveInstanceRandom` only (one route) on a one-capsid scene and watch the
  GPU time in timing mode; compare A on/off. Mesoscale scene: same with random drive.
- Risk to look: (A) none if transforms are rigid (identical result in exact arithmetic). (B) same math, so none.

### C3  Multi-scale SSAO: 4 levels x 32 samples at full resolution, plus a 15-tap blur, every rendered frame   [steady GPU, scales with pixels]
- File:line: app default `apps/virus-on-the-rock/catalog.ts:215-240` (`getDefaultMultiScaleOcclusionProps`: `occlusion` on,
  `multiScale: on` with 4 levels, otherwise `SsaoParams` defaults: `samples: 32`, `resolutionScale: 1`, `blurKernelSize: 15`,
  `mol-canvas3d/passes/ssao.ts:32-57`), applied at `app.tsx:207-210`.
- What: depth changes every frame while the geometry animates, so SSAO is fully recomputed every frame (nothing is cached
  across frames; `reuseOcclusion` only helps between jittered multisample frames, `multi-sample.ts:186-192,265-272`). Cost is
  pixels x samples x levels (a multi-scale `dLevels` define, `ssao.ts:367`), independent of scene size, so it dominates for
  small scenes and stays constant for big ones.
- Proposal: during playback use `resolutionScale: 0.5` (4x fewer pixels, ~-75% of SSAO cost), `samples: 16`
  (~-50%), `blurKernelSize: 9` (~-40% of blur). Optionally 3 levels. Apply them when audio starts and restore at pause, via
  `canvas3d.setProps({ postprocessing })` (one call each on play/pause, never per frame; it hits `scene.setGlobals` only if
  `renderer`/`dLightCount` change, which `updateIfChanged` skips).
- Measure: FPS in a fullscreen window with SSAO resolutionScale 1 vs 0.5; timing-mode `PostprocessingPass`. Also try SSAO
  off to see the upper bound.
- Risk to look: softer, slightly noisier occlusion in crevices; the half-res AO is upsampled by the blur (depth-aware), so
  edges stay fine.

### C4  Atom wiggle: 3 fbm (72 `sin`) per vertex, 6 vertices per sphere   [steady GPU, scales with atoms]
- File:line: `mol-gl/shader/chunks/common-animation.glsl.ts:211-213` (3 `fbm` = 9 `noise` = 72 `sin`), group-mode seed `:204-208`
  (3 more `sin`), called from `spheres.vert.ts:123`, `cylinders.vert.ts:51-52` (start and end: x2), `lines.vert.ts:51-52`.
- What: runs only when `wiggleDrive > 0` (`:183-186`) and the Atom Wiggle flag is on. It is per atom, so it cannot be hoisted
  per instance. The same value is recomputed for the 6 vertices of one impostor quad.
- Cost: with wiggle on, spheres cost ~72 `sin` x 6 per atom per pass = ~430 `sin` per atom. Mesoscale (millions of atoms) this
  is the dominant vertex cost; one capsid is small (~25M `sin` for 60k atoms).
- Proposal: (a) 3 octaves -> 2 in the `fbm` used for audio wiggle (`/0.4375` becomes `/0.75`... keep the normalisation
  correct: max of 2 octaves is 0.75) saves a third; (b) use one `fbm` and offset its argument for y and z only by sampling
  `noise` at two shifted points (saves ~2/3 at some loss of decorrelation); (c) 4 vertices per sphere instead of 6
  (indexed quad or triangle strip) cuts ALL vertex work of every sphere by 33%, wiggle and tumble included, but it
  changes `spheres.ts` buffers (`drawCount`, `uVertexCount`, `VertexID` use) and is the largest edit. (c) has the best
  return for spacefill mesoscale, but it is not Mol* upstream behaviour and breaks `texture-mesh`-style assumptions
  (unverified what else reads `VertexID/6`).
- Measure: wiggle-only route on a 1M-atom scene; GPU time with wiggle on vs off.
- Risk to look: (a)/(b) change the character of the wiggle (smoother or more correlated). (c) none.

### C5  Pick buffer is invalidated on every rendered frame, so every hover re-renders the scene with the animated shader   [steady GPU while the mouse moves]
- File:line: `mol-canvas3d/canvas3d.ts:720,747` (`pickHelper.dirty = pickHelper.dirty || shouldRender`), consumed by
  `helper/pick-helper.ts:155-161,169-176` (re-render + read-back when dirty), driven by
  `helper/interaction-events.ts:110-131` (at most `maxFps` = 30 times/s, only if the pointer moved, `:78-85`), pass in
  `passes/pick.ts:262-282` (one MRT pass when `drawBuffers`, else 4 passes).
- What: with C1's every-frame redraw (and during real motion) `dirty` is always true, so each hover tick runs a pick pass:
  all renderables, full vertex work including the fork's tumble/wiggle, at `pickScale` 0.25 (1/16 pixels, so fragment cost
  is small), then a blocking `buffers.read()` for the sync `identify` (click) or async read for hover. Animated picking is
  needed for correct hits, so it cannot be cached; but it is rarely wanted.
- Cost: one extra scene pass per hover tick (<= 30/s) in vertex-bound scenes, plus a GPU read-back stall for clicks.
  Zero when the pointer is still or outside the canvas.
- Proposal: if VotR does not use hover loci, set `interaction: { maxFps: 10 }` (`interaction-events.ts:30`) while audio plays,
  or skip `canvasAsyncIdentify` while `audioPlaying`. If it does use hover, keep as is. (After C1, the dirty flag also stops
  being set in silence.)
- Measure: move the mouse over the canvas during playback and watch GPU time with/without `maxFps: 10`.
- Risk: slower hover highlight response.

### C6  Extra full-scene passes: marking depth pass whenever anything is highlighted; transparent depth because bloom is on   [steady GPU, conditional]
- File:line: `mol-canvas3d/passes/draw.ts:470-476` (`renderMarkingDepth` over all primitives when `markerAverage` is neither 0 nor 1
  and `ghostEdgeStrength < 1`, default 0.3, `passes/marking.ts:32` says "When set to 1, one less geometry render pass is done"),
  `passes/postprocessing.ts:167-169` (`isTransparentDepthRequired` is true if `BloomPass.isEnabled` and the scene has
  transparency; `BloomParams` default `bloom: on`, `postprocessing.ts:154-157`; VotR inherits it in
  `catalog.ts:215-222`).
- What: (1) any hover/selection highlight adds one more pass over the whole scene with the animated vertex shader. (2) When
  a transparent representation exists (a translucent blob/membrane; `opacityAverage < 1`) a transparent depth pass runs
  (`draw.ts:361-366`), another full pass, because bloom or SSAO needs it. Bloom itself is skipped for VotR because
  `emissiveAverage === 0` (`draw.ts:203`; VotR sets no emissive, grep in `apps/virus-on-the-rock` finds none), but the
  transparent depth requirement does not check that. Unverified whether VotR scenes use transparency.
- Cost: +1 vertex-bound pass each (full scene vertex work incl. fork shader), steady while the condition holds.
- Proposal: set `marking.ghostEdgeStrength: 1` (or marking off) while audio plays; set `postprocessing.bloom: { name: 'off' }`
  in `getDefaultMultiScaleOcclusionProps` unless emissive is used (note the glow is `audioGlow` in the color pass,
  `apply-light-color.glsl.ts:12-19`, not emissive bloom, so bloom does not affect it).
- Measure: timing mode shows `Renderer.renderMarkingDepth` / `renderDepthTransparent` marks; compare FPS with a hovered
  structure and with bloom off.
- Risk: no ghost edges of highlights hidden behind other geometry; no change to the glow look.

### C7  Temporal multisample is idle-time work, small extra cost during animation   [minor]
- File:line: `mol-canvas3d/canvas3d.ts:724-739`, `passes/multi-sample.ts:54,213-310`. Default `mode: 'temporal'`, `sampleLevel: 2` (4
  samples), `reuseOcclusion` on. VotR does not override it (grep of `apps/virus-on-the-rock` for multiSample: no match).
- What: when the scene changes (`changed` true each frame) `sampleIndex = -1` (`multi-sample.ts:365`): one normal scene
  render plus a copy into `holdTarget` (`:220-233`) and the final compose blits (`:293-307`): ~2 extra full-screen
  passes per frame, no extra scene renders. When the scene stops changing (silence between beats, after C1) it accumulates 3
  more full renders (scene + SSAO each) to converge: that is the opposite of what a gated redraw wants right after a beat
  (a burst of 3 full frames). Never converges while moving, so the jitter AA is unused during playback and SMAA does the
  work.
- Cost: ~2 blits per frame (estimate <0.3 ms at 1080p, unverified) plus 3 full frames after each stop.
- Proposal: while audio plays set `multiSample: { mode: 'off' }` (SMAA stays); restore on pause. Saves the blits and the post-beat
  accumulation burst.
- Measure: FPS and the `MultiSamplePass.renderTemporalMultiSample` mark in timing mode.
- Risk: slight edge shimmer on thin features while moving (SMAA only); after pause the image is no longer super-sampled
  unless restored.

### C8  Everything is runtime-branched in one uber vertex shader; no define compiles the features out; no audio-driven recompile   [minor, with a verified negative]
- File:line: `common-animation.glsl.ts:179-325,383-392` (uniform `if`s only; only `#ifdef dWiggle` for the wiggle texture and
  `#define dAudioScopedLight` which is unconditional, `:384`). Used in every vertex shader through `assign_position`.
- What: when a feature is off the cost is a few uniform compares (coherent across the draw call, cheap). The costs are register
  pressure and instruction-cache size of a big shader (fbm, 32-axis loop, trig) in every pass (color, pick, depth,
  marking) for every renderable, even for non-animated reps (labels, helpers go through `assign_position` too except image).
  Verified: no define changes from audio. `scene.setGlobals` only does `updateIfChanged` on `dColorMarker`/`dLightCount`
  (`scene.ts:364-371`), so even the background-flash route's `setProps` does not recompile (it still costs `r.update()` per
  renderable, B reports it). The only runtime define that causes a recompile is `dWiggle` / `dWiggleType`
  (`mol-repr/visual.ts:443-444`, `geometry/wiggle-data.ts:47-49`), triggered when a wiggle theme layer appears or disappears
  (multi-100 ms stall). `setTransparency` also rebuilds programs (`render-item.ts:229-236`). If VotR uses neither
  wiggle layers nor transparency changes during playback, no stall comes from here.
- Proposal: add a per-renderable compile-time define `dAnimation` (default on only for renderables of animated reps),
  so that labels, handles and non-moving parts compile the plain `transform`. Decide once at creation, never toggle at runtime
  (that would recompile). Gain is a few percent of vertex time (unverified); not worth the risk tonight.
- Measure: n/a. Low priority.
- Risk: a toggled define means a recompile stall; avoid.

### C9  Fragment side: negligible   [minor]
- File:line: `apply-light-color.glsl.ts:12-19,29,115,122-128`, `assign-color-varying.glsl.ts:142-149`,
  `color-frag-params.glsl.ts:14-18`, `color-vert-params.glsl.ts:6-9`, `common-frag-params.glsl.ts:80-83`,
  `direct-volume.frag.ts:87-88` (declarations only).
- What: glow = one add per fragment on the existing emissive term. Hue rotation is behind `if (audioHue > 0.0)` (uniform
  branch, coherent): when on, ~1 `sin` hash + 1 `sin` + 1 `cos` + a `cross` and a few `dot` per fragment (about 30 flops),
  after lighting, in the color variant only (the file is not used by the depth/pick fragment shaders). No extra texture reads, no
  loops. The new `vAudioLight` varying (vec2, `#if color || tracing`) costs one more interpolant; `audioScopedLight`
  returns early when `uAudioScopeCount == 0` (`common-animation.glsl.ts:386`), otherwise 2 calls of an 8-iteration
  loop per vertex. `vModelPosition` for impostor spheres is per quad corner (flat in effect), so the hue cell is per
  sphere, not per pixel: no per-pixel noise.
- Cost: hue on at 1080p with 2x overdraw: ~4M fragments x 30 flops = ~0.1 GFlop, <0.2 ms (estimate). Not a target.
- Proposal: none. One micro-change if wanted: move `floor/sin/dot` hash of `cellRandom` into the vertex shader as a flat
  varying (per sphere), saving the per-fragment hash: not needed.

### C10  Per-frame CPU on the scene side that scales with representations (pointer to B)   [steady CPU, minor]
- `plugin/animation-loop.ts:62-63` -> `assembly-symmetry-axis.ts:138-187` and `audio-affect.ts:429-463`: each frame loops
  structures x components x representations x render objects; the keyed `appliedAxes` / `scopesFor` caches skip the
  writes, but the loops, `scopes.map(resolveAudioAffect)` and `JSON.stringify(canonicalAudioAffect(...))` per slot
  (`audio-affect.ts:431-433`) and, for structures without axes (mesoscale), `center.map(toFixed).join` string building
  (`assembly-symmetry-axis.ts:165`) run every frame. Reviewer B covers the detail (B5/B6). Scene-side `hasAnimation` and the other
  `calculate*` helpers are cached (`scene.ts:480-485`), not per-frame scans.
- Renderer per-frame, per pass, per renderable (upstream, not fork): frustum + LOD + instance-grid culling and uniform upload
  (`renderer.ts:365-475`). Fork adds only the uniform list items described in answer 1.

## What I did NOT find (verified)
- No per-draw or per-renderable upload of the audio frame; globals once per program per pass (`renderer.ts:412-423`).
- No runtime define change or recompile from audio features (C8).
- `scene.hasAnimation` is not recomputed per frame (cached), but its value is the problem (C1).
- Fork changes do not inflate bounding spheres, so culling and `hiZ` (off by default, `hi-z.ts:107`) are unaffected by the
  displacement (correctness effect only: bursting instances can be culled early at the frustum edge, unverified visually).
- Illumination pass is off in VotR (`app.tsx:207-209`), shadows and outline default to off
  (`postprocessing.ts:132-143`), DOF off. The scene is drawn once (opaque color pass; depth comes from the attached depth
  texture on WebGL2) plus passes in C6.

## Suggested order to try tonight
1. C1 (biggest steady saving when paused/quiet; needs a code change, verify drive coverage).
2. C3 settings (no code change: just `setProps` values) and C7, C6 settings (also no code).
3. C2 (A) if one capsid with symmetric bursts still drops frames.
4. C4 (a)/(b) for big spacefill scenes.
