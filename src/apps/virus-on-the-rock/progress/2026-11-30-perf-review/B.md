# Reviewer B: jank (rebuilds, state commits, per-event work beyond uniform writes)

Read-only review of /Users/ludovicautin/molstar-votr-lanes/perf-overnight (branch virus-on-the-rock). Paths are under `src/`.
Severity: jank = visible hitch; steady = per-frame cost or garbage; minor = small.
"unverified" = read from code, not measured or run.

## Answers to the four questions (short)

1. Per beat or kick: nothing beyond uniforms reaches Mol*. `animation-loop.ts:56-113` (tick) runs `audioReactive.tick`
   (`audio-reactive-animation.ts:1045`), then `syncStructureAssemblyAxes` (:62) and `syncAudioAffect` (:63), then
   `canvas3d.setAudioFrame` (:79 -> `renderer.setAudioFrame`, `renderer.ts:959-1000`, `ValueCell.updateIfChanged` on global
   uniforms, a 2 x 8 array updated only when a value changed), then `canvas3d.tick`. A redraw is forced only by
   `AudioRedrawTracker` (`mol-canvas3d/audio-redraw.ts`). The kick path does no state commit, no `setProps`, no
   `getRenderObjects` and no rebuild. The only per-frame waste is B5 and B6 (polling and allocation).
   The `status` BehaviorSubject emits at most every 32 ms (`audio-reactive-animation.ts:657`). Its app-side subscriber
   (`app.tsx:143-160`) does `updateAxisCycle`, which on a candidate step calls B1/B2, then the song detector and `patchState`
   (`patchIfChanged`, no emit when unchanged).
2. Symmetry-axis cycle: a step is NOT uniform-only (B1 and B2). Preset change: 2-4 state commits (B3). Route Who narrowing:
   uniform-only (B9 for the UI side). Membrane drive: uniform-only. It is `uAudioWaveRadial`, written once per object, keyed,
   in `assembly-symmetry-axis.ts:172-181`. Glow and hue drives are global uniforms (`renderer.ts:984-985`). cpu-channels: see B4.
3. ValueCell updates per frame: none touch scene state. `uAudio*` globals and per-object `uAudioAffectRanges` /
   `uAudioAssemblyAxes` / `uClipObject*` are uniforms. The one heavy path is `canvas3d.setProps({renderer:{backgroundColor}})`
   (B4a), which calls `scene.setGlobals` and so `r.update()` on every renderable. Bounding spheres: the fork neither inflates
   nor recomputes them. `git diff master...HEAD -- src/mol-gl/scene.ts` touches only `calculateHasAnimation`. The shader reads
   `uInvariantBoundingSphere` (`common-animation.glsl.ts:231,336,354`) and nothing writes bounds from motion. Cost: zero.
   Side effect, correctness not perf: frustum culling, LOD distance and camera fit use the undisplaced sphere (unverified
   visually).
4. Song change and load: B7 and B8.

## Findings, ranked by expected gain

### B1  setParams resets the whole audio analyser on every axis-cycle step and every knob change   [jank + behavioural bug]
- File:line: `mol-plugin-state/manager/audio-reactive-animation.ts:647-654` (`setParams`) -> `audio-reactor.ts:307-313`
  (`reactor.setParams`: new `AudioProminenceTracker`, `rebuildCaches` :493-503, `reset()` :315) and `:627-645` (`syncAnalyserConfig`).
- Trigger: every Beat Cycle step on an assembly target (`app.tsx:254`, `applyCycleTarget`), every manual axis pick (:239),
  every slider input of the effect scales / beat threshold (`setEffectScale` :1116, `setBeatThreshold` :1120, `setLodScaleEnabled`
  :1124, per input event while dragging), every preset apply (:1026), every load (`applyAudioPreset(..., 'keep')`).
  A cycle step happens once per N kicks, at least 400 ms apart.
- Cost: `setParams` always (verified by reading, no diff of values): rebuilds the Hann window and bit-reverse tables, allocates
  5 Float32Arrays of fftSize, a new `AudioFluxHpss` (log ring and history) and a new prominence tracker. It then zeroes `state`,
  `beatFluxBaseline`, `previousMagnitudes`, HPSS history and prominence. `syncAnalyserConfig` reallocates 3-5 typed arrays
  (fftSize floats each) even when fftSize is unchanged. `syncStems` and `updateStatus(force)` also run. Order of magnitude
  0.2-1 ms plus about 100-300 KB of garbage per call (unverified). The behavioural cost is larger:
  adaptive state is wiped right at a kick (the cycle fires on a kick), so the next frames see baseline 0, bands 0 and prominence 0.
  That can cause missed or false beats just after each step (unverified, plausible from `reset()`).
- Fix: in `setParams`, diff `getReactorParams()` against the last applied set. Call `reactor.setParams` only when a reactor
  field changed, and `syncAnalyserConfig` only when fftSize / analysisSampleRate changed. Give `assemblyAxisOrder`,
  `wiggleEffectScale`, `tumbleEffectScale`, `objectTransformEffectScale`, `assemblyAxisAmplitudeScale`, `lodScaleEnabled`
  (none are reactor inputs) a path that only does `state.params.next`. Even `beatThreshold` should be a setter that does not
  reset adaptive state.
- Test: a spy on `AudioReactor.setParams` / `AudioFluxHpss` construction: `setParams({ assemblyAxisOrder: '3' })` must not call
  them. A second test: feed N frames, call `setParams({ wiggleEffectScale: 2 })`, assert `analyze` output continues
  (`beatFluxBaseline` not 0).
- Risk: low. Check that nothing relies on the reset side effect to re-arm the beat on a new preset (a preset's
  `analysis` fields do change reactor params, so the diff still resets then).

### B2  A local-axis cycle step (and preset) is a state-tree commit over every representation, plus a hierarchy re-sync   [jank]
- File:line: `app.tsx:244-262` (`applyCycleTarget`), `:264-274` (`updateAnimationOptions`), `:543-563`
  (`applyCurrentAnimationToScene`), `component.ts:68-94` + `:96-119` (`setOptions` / `updateReprParams`), then
  `hierarchy.ts:108-146` (`sync`) -> `app.tsx:140-141` (selection subscriber) -> `:632-651` (sync) -> `:653-736`.
- Trigger: per step when the active target is a Local X/Y/Z (`tumbleAxis` changes) and once when switching local <->
  assembly (`tumbleAxisSource`). The default targets are the assembly folds (`state.ts:118-121`), so the steady default step
  commits nothing real (see B1 for what it does cost). Local axes and the "axis mode" toggles hit this path.
  Also per preset change, per motion-flag follow (`route-motions.ts` -> `setMotionTargetEnabled` :1050), per Axis Mode click.
- What happens (verified): `setOptions` builds `update.to(repr.cell).update(...)` for every repr of every current structure
  whose animation differs. `StructureRepresentation3D.update` (`transforms/representation.ts:158-178`) runs, per repr,
  `Theme.releaseDependencies` / `ensureDependencies` / `Theme.create` and `repr.createOrUpdate`. For animation-only changes
  the visual does not rebuild geometry: `units-visual.ts:267` only calls `updateValues` -> `updateAnimationValues`
  (`animation.ts:256-281`, uniforms). So the work is N reprs x (theme + createOrUpdate + `Canvas3D.add` -> `scene.update(ros, false)`
  at `canvas3d.ts:1043`, which sets `boundingSphereDirty`, runs `renderItem.update` on each renderable, and forces a
  synchronous `draw({force:true})` at :879). Cell versions bump, so `buildStructureHierarchy` reports `changed`
  (`hierarchy-state.ts:177`) and `behaviors.selection.next` fires, which re-enters `syncSelectedStructure`
  (`setRepresentationMode` itself warns about this re-entry, `app.tsx:1070-1074`). The sync rescans every repr
  (`setRepresentationMode` twice), may call `applyCycleTarget` again (:715, a second `setParams` reset per B1) and ends with
  `patchState({loadedEntries: allStructures.map(...)})` (:728), a new array each time, so every React slice on it re-renders.
  The app calls `commit` then `applyCurrentAnimationToScene` (a scan over all state cells) afterwards (:273).
- Cost: scales with the number of reprs R. A mesoscale example has about 30-300 reprs; estimate 5-60 ms main-thread plus a
  forced extra draw (unverified, not measured). Once per cycle step in local mode, once per preset click: visible hitch.
  `updateBehavior(StructureFocusRepresentation)` (component.ts:82) also runs each time (params equal; not measured).
- Fix (a): treat the animation motion params (`tumbleAxis`, `tumbleAxisSource`, `tumbleTranslationMode`, enabled flags, speeds,
  amplitude, `audio*Source/Strength/Floor`, `objectTransform*`) as render-time uniforms. Write them straight into all render
  objects, `for ro of canvas3d.getRenderObjects(): updateAnimationValues(ro.values, props)` (once, at the click or step, not per
  frame), and update `state.options.animation` in the manager without the commit. New reprs already read `options.animation`.
  Keep one lazy tree sync (e.g. before a snapshot save). (b) Cheaper partial fix: suppress the app's hierarchy re-sync during
  its own commits (`syncSuspended = true` around `updateAnimationOptions`), and skip `applyCurrentAnimationToScene` when
  `setOptions` already covered the hierarchy structures. Make `loadedEntries` go through `patchIfChanged`-style equality.
- Test: jest with a `PluginContext` stub: count `state.data.updateTree` calls and `StructureRepresentation3D.update` calls on
  `applyCycleTarget('local:y')`; target 0 for (a). A render-object assertion that `uTumbleAxis` changed.
- Risk: medium. Snapshot/session state shows stale `tumbleAxis` until synced. Anything that reads the repr params to decide
  the axis (UI) must read `options.animation`. (a) touches core; (b) is app-only and safe.

### B3  Preset change = 2-4 sequential commits + setParams reset   [jank per click]
- File:line: `app.tsx:1022-1050` (`applyAudioPreset`): `setRoutes` (route follower may fire `setMotionTargetEnabled`, each a
  commit, `route-motions.ts:46-53`), `setParams` (B1), `setOptions` commit (B2), `clearStructureWiggle`
  (`structure-wiggle.ts:47-67`, a `selectQ` per repr and a commit even when nothing to delete), `applyCurrentAnimationToScene`
  (another full cell scan + possible commit).
- Cost: one real repr commit (animation params differ) and 2-3 empty or near-empty commits and tree scans. Each commit
  also emits `hierarchy` and `Canvas3D.commit`. Click frequency only. Estimate as B2.
- Fix: one `state.build()` with the animation, wiggle-delete and flag changes, one commit; or B2(a). Skip
  `clearStructureWiggle` when no wiggle cell exists (the `eachRepr` already knows; return before `update.commit`).
- Test: count `updateTree` calls during `applyAudioPreset('club-pump')`; expect 1.
- Risk: low to medium.

### B4  cpu-channels: what it is, and two per-frame costs when its routes are on   [steady, only when a CPU route is enabled]
- What it is: `cpu-channels.ts` is the app's after-draw (`app.tsx:182`, `didDraw`) loop for channels with no shader path: clip
  position/size, camera FOV/spin/rock/step, opacity, background flash. It moves NO atom or instance positions on the CPU.
  Frame at rest (default routing has none of these targets, `catalog.ts:113-118`) is a few comparisons and no allocation.
- B4a Background flash: `setBackgroundColor` -> `canvas3d.setProps({renderer:{backgroundColor}})`
  (`canvas3d-channel-target.ts:30-33`, `canvas3d.ts:1301-1410`). Per frame while the flash moves (`cpu-channels.ts:updateBackground`,
  every time share changes by 0.004): this passes `props.renderer`, so line 1382-1386 calls `scene.setGlobals`
  (`scene.ts:364-371`), which does `r.update()` for EVERY renderable (`renderable.ts:345-348`: `renderItem.update` version scans
  over defines, attributes, textures + `updateLodLevels`). Also `syncCanvasBackground` (DOM style write, line 1397),
  `shaderManager.updateRequired`, and `requestDraw`. Cost O(renderables x values) per frame during a flash (about 10-20 frames
  per flash, up to 2.5 per second, WCAG-capped at 3/s): estimate 0.1-1 ms per frame at 300 renderables (unverified).
  Fix: call `renderer.setProps({backgroundColor})` directly via a narrow Canvas3D method (or `setProps` with a `doNotRequestDraw`
  and no `renderer` globals), skipping `setGlobals`; or write the fog-colour uniform plus the clear colour only.
  Test: spy `scene.setGlobals` calls during a 30-frame flash; expect 0.
- B4b Opacity: `getRenderObjects()` allocates an array of all renderables each frame while factor != 1 and walks them
  (`cpu-channels.ts:updateOpacity`, `canvas3d.ts:1416-1420`). Setting `state.opaque=false` moves the whole scene into the blended
  (WBOIT/DPOIT) pass for the entire decay of each kick: a GPU cost, not a CPU one (unverified). `scene.hasOpaque` is cached
  and not invalidated by `state.opaque` writes (`scene.ts:315-325`, dirty only on commit/visibility): possibly stale
  (unverified). Fix: hold a cached list updated on `commited` / repr add-remove; write alpha via the `alphaFactor` uniform only
  and keep `opaque` flip hysteresis (flip once per rise, not per frame).
- B4c Clip: `updateClips` rewrites every clip-bearing object's `uClipObjectPosition`/`Scale` each frame
  (`ValueCell.update`, forced version bump) and calls `getRenderObjects` once. Uniform-only, fine; only the allocation
  of the array per frame. Camera channels: `camera.setState` per frame, `stateChanged` is throttled to 500 ms in the UI
  (`viewport.tsx:122`, `left-panel.tsx:151`): fine.
- Risk: low.

### B5  syncStructureAssemblyAxes polls and allocates every frame   [steady]
- File:line: `assembly-symmetry-axis.ts:138-186`, called `animation-loop.ts:62`.
- Trigger: every frame, always (also with no audio). The comment says "cheap when nothing changed" but per frame it:
  builds a `Map` and clones `box.min`/`box.max` per structure (:146-158); calls `getMesoscaleGroup` (tree walk through
  `state.tree.transforms`, `mesoscale-part.ts:getMesoscaleGroup`) twice per mesoscale structure; for structures with no axes
  (every mesoscale part) builds `{...entry, key: template with center.map(toFixed).join}` and a `Vec3` (:160-169); then
  loops structure x component x repr x renderObject with 3 `WeakMap` lookups.
- Cost: O(S + sum of render objects) per frame, about 10-15 small allocations per structure; S = 30-300 gives
  300-4000 allocations per frame at 60 fps, steady GC pressure (unverified estimate).
- Fix: key the whole body on `(hierarchy.current object identity, order, geometry versions)`. Run it from
  `hierarchy.behaviors.selection`, `canvas3d.commited`, and `params` (order) emissions, not per frame; or cache `boxes`/`groupKey`
  per hierarchy object (`WeakMap<hierarchy, ...>`) and build the key string only when the cache is cold. New or rebuilt render
  objects arrive through `commited`, so event-driven is safe.
- Test: allocation count or `Map` constructions over 100 frames with a 100-structure stub: 0 after the first. Output
  equality (uniform values) against the current implementation.
- Risk: low; must still catch visual rebuilds (a new render object has new cells).

### B6  syncAudioAffect polls and does JSON.stringify per frame   [steady]
- File:line: `audio-affect.ts:429-463`, called `animation-loop.ts:63`.
- Trigger: every frame. `scopes.map(resolveAudioAffect)` (can allocate via `canonicalAudioAffect` when the owner ref
  differs), `JSON.stringify(canonicalAudioAffect(...))` per scope (up to 8), then a structure x component x repr x
  renderObject walk with two `WeakMap` gets per object. Skips quickly when unchanged, but the key string is rebuilt per frame.
- Cost: about 8 stringify + 8 object allocs per frame plus the walk: small but constant. When a route is narrowed:
  once per object `packSlot` -> `hierarchyOwners.find` + `rangesForUnits` (`units.filter(unitWanted)`, O(units in group)); a
  capsid group has 60 to a few hundred units. Rebuilt only when the key changes (verified `scopesFor`). One-off per Who edit.
- Fix: memoise `scopesKey` on the identity of `audioReactive.scopes` array (the presented object is stable between route
  edits, `audio-reactive-animation.ts:471`) and the hierarchy object; walk render objects only when it, the hierarchy, or
  `commited` changed. Same events as B5; do both in one helper.
- Test: spy `JSON.stringify` / `resolveAudioAffect` calls over 100 idle frames: 0.
- Risk: low.

### B7  Song change / random model: the whole load is main-thread and the scene is empty meanwhile   [jank at song change]
- File:line: `app.tsx:919-935` (`onSongChange`) -> `:789-803` (`loadRandomModel`) -> `:808-846` (`loadMesoscaleExample`) or
  `:953-965` (`loadPdbNow`). `song-change.ts` itself is cheap (a detector fed at 30 Hz, one `Array.map` per feed, :`feedSongDetector`,
  and a fetch reader that skips audio bytes).
- Stalls (all verified by reading; sizes unverified): (1) previous models are removed first (`hierarchy.remove` +
  `pruneDataWithoutStructures`, :818-823): one commit that disposes every GPU buffer of the old scene, then the screen
  is empty through download + parse (:824-826); (2) mmCIF parse and `StructureFromPetworld`/`CellpackStructure` commits on
  the main thread: Mol* tasks yield only every 250 ms (`mol-task/execution/observable.ts:19,25`), so frames can stall up to
  about 250 ms at a time; (3) `ensureSpacefillRepresentation` (:499-540) removes the preset's components, re-applies
  the mesoscale preset (spacefill built with default LOD), and then commits a second update that sets `lodLevels` for
  large structures, rebuilding the LOD strides (`spheres.ts:updateValues` ~:431-440 re-uploads `tPositionGroup`): double
  build/upload per repr; (4) in the default blob mode (`DefaultRepresentationMode`, `catalog.ts:137`) a PDB load builds
  spacefill via the preset, then `setRepresentationMode` swaps `type` to blob-surface, which is `UpdateResult.Recreate`
  (`transforms/representation.ts:159`): the first spacefill is built and thrown away; (5) `ensureAssemblySymmetry` runs
  sequentially per structure (:660-663) and awaits a PDBe fetch (:738-770) each time; (6) after the load come
  `applyAudioPreset` (B3) and `resetCamera`.
- Fix (ordered by gain): (a) build the target representation directly. Pass `lodLevels` and `ignoreLight`/`animation` into the
  preset params, and pick blob/spacefill before `applyPreset`, so each repr builds once; (b) prefetch the next random
  model's `download` + `parseTrajectory` ahead (when the song is about 70% over, or while idle), and keep the old scene
  until the new structure is ready, then swap in one commit; (c) `Promise.all` the symmetry fetches; (d) split big builds
  with the existing tasks' chunking (nothing to do) or build under `runTask` with a smaller `updateRate`
  (unverified that it helps).
- Test: count `StructureRepresentation3D` create/dispose per `loadPdb` in blob mode; expect 1 create per repr, not 2.
  `loadMesoscaleExample` stub: assert no `remove` before the new trajectory parse completes (for b).
- Risk: (a) medium (preset params are the Mol* mesoscale preset); (b) medium: memory of two scenes at once; (c) low.

### B8  Hierarchy-driven sync re-runs for every commit, not only structure changes   [jank source for B2/B7, steady risk]
- File:line: `app.tsx:140-141` subscribes `hierarchy.behaviors.selection` and calls `syncSelectedStructure` unless suspended;
  `hierarchy-state.ts:177,190` set `changed` on ANY version bump of a hierarchy ref (a repr param update counts).
- Effect: any repr-level commit (animation, theme, a hide/show) triggers a full sync pass (2x `setRepresentationMode`,
  per-structure `ensureSpacefillRepresentation`/`ensureAssemblySymmetry` guards, `loadedEntries` rebuild). The guards
  (`styledStructureVersions`, `configuredStructureVersions`) make the heavy parts no-ops, so it is mostly scans plus the
  React `loadedEntries` churn. Bounded at 3 passes (:640).
- Fix: in the subscriber, compare the set of structure refs and their versions with the last synced set; sync only when a
  structure was added, removed or re-versioned; assign `loadedEntries` only when the label/ref list differs.
- Test: `updateTree` that only changes a repr's `animation` must not call `runSelectedStructureSync`.
- Risk: low to medium (a sync today also re-asserts the representation mode after external edits).

### B9  Routes card re-renders all rows at 30 Hz while open   [steady, UI]
- File:line: `ui/cards/audio-routing.tsx:211-251` (`AudioRoutingCard`): `useBehavior(manager.state.status)` at the card level
  re-renders every route row at the status rate (about 30 Hz); `RouteAffectRow` (:29) is not memoised and renders
  `choices.map(option)` plus `describeAudioAffect` each time (a chain-level choice list for a capsid can be hundreds of
  options); `hierarchy` in the `useMemo` deps (:35-38) recomputes `listAudioAffectChoices` after every hierarchy
  change (B2/B8 make that happen on every cycle step). Same pattern in `visualizer-overlay.tsx:107` (SVG rebuilt 30x/s),
  `cards/prominence.tsx:16`, `cards/stem-separation.tsx:46,70`, `cards/session.tsx:45`, `perform-hud.tsx:112,118`
  (the dot and the badge are small, isolated components: fine).
- Fix: move the meter to a child that subscribes to `status` alone (`HeardInBar` at `perform-hud.tsx:80-90` is the
  model); `React.memo(RouteAffectRow)`; render the choices `<select>` lazily (on focus) when the list is long; drive the
  overlay from a ref + `requestAnimationFrame` instead of React state.
- Test: a render-count test (`react-test-renderer`) with a mocked `status` BehaviorSubject: 100 emissions leave the rows'
  render count unchanged.
- Risk: low.

### B10  Smaller items   [minor]
- `animation-loop.ts:79-113` builds a 33-field object literal per frame for `setAudioFrame` and `scaleScopeDrives` (:40-52)
  mutates a preallocated array (fine); pass a reused frame object. Steady, small.
- `song-change.ts:feedSongDetector`: `DefaultAudioBandDefinitions.map` allocates per status emission (30 Hz) while Random per
  song is on and no title reader. Precompute the key list.
- `app.tsx:481-484`: `updateAxisCycle` is `async` and called for every status emission; it returns at once when not
  `heardPlaying`. The async wrapper allocates a promise per emission (30/s). Make it sync with an inner async step.
- `app.tsx:659-663` `ensureAssemblySymmetry` awaited serially in the sync (see B7c).
- `route-motions.ts` follower is cheap per emission; the cost is only the commit it triggers (B2) when a route is added or
  retargeted to a motion that is off.
- Race (unverified): a cycle step's own commit re-enters the sync before `patchState({ activeCycleTarget })` (the line after
  the commit, `app.tsx:260`). The sync then re-applies the OLD `activeCycleTarget` (:715) and may undo or double the step.
  Verify with a log of `applyCycleTarget` calls per step.

## What I checked and found clean
- `renderer.setAudioFrame`: `updateIfChanged` per scalar; arrays touched only on change. Drives need no commit.
- Axis-cycle between assembly folds after the first step: only `setParams` (B1) + empty commit; the per-object axes arrays
  are swapped once per structure by key (`assembly-symmetry-axis.ts:172-181`), uniform arrays of at most 96 floats.
- Who narrowing: keys on `scopesKey`; one `ValueCell.update` per object (`audio-affect.ts:395-401`).
- Animation props to GPU: `updateAnimationValues` uses `updateIfChanged`; geometry never rebuilt for them
  (`units-visual.ts:267`, `spheres.ts:431`). `scene.hasAnimation` is cached by dirty flags (`scene.ts:480-486`).
- `getRenderObjects()` is used only in cpu-channels (B4), not on the beat path.
