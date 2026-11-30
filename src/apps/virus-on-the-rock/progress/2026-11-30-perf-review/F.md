# F: load time and scene size (VotR)

Reviewer F. Read-only review; nothing measured in a browser (no run). All costs are estimates from code unless marked
"measured". Line numbers are in /Users/ludovicautin/molstar-votr-lanes/perf-overnight/src.

Paths: A = `apps/virus-on-the-rock/app.tsx`, C = `apps/virus-on-the-rock/catalog.ts`,
R = `mol-plugin-state/builder/structure/representation-preset.ts`.

Probe for measuring (the app exposes `window.__vorProbe` / `window.virusOnTheRock`, A:~207, A:1212):
```js
const p = virusOnTheRock.viewer.plugin;
// wall time of one load, split by phase: wrap with performance.mark in the console, or
// p.behaviors.state.isBusy + p.state.data.events.cell.stateUpdated timestamps
p.canvas3d.webgl.stats            // drawCalls, instanceCount, ... per frame (see mol-gl/webgl/context.ts)
p.canvas3d.scene.renderables.length   // render objects in the scene
[...p.state.data.cells.values()].filter(c => c.obj?.type.name === 'Representation3D').length  // reps
```
Chrome DevTools Performance (record the load, look at long tasks) and Network (waterfall) answer most of the rest.

Ranking by expected gain: F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11.

---

## F1. A PDB capsid is built three times: preset spacefill, preset spacefill again, then the blob (default mode)

- Severity: load time (and jank at load). Biggest avoidable work in the PDB path.
- Where:
  - A:~214 `config.set(DefaultRepresentationPreset, PresetStructureRepresentations['mesoscale'].id)`: `viewer.loadPdb` (extensions/plugin/loaders.ts:76 `DownloadStructure`) already builds the mesoscale preset (spacefill, `graphics: 'quality'`, R:505-545) for the new structure.
  - A:512-517 `ensureSpacefillRepresentation` then does `hierarchy.remove(existingComponents)` and `applyPreset(... ['mesoscale'])` again: the identical preset, built a second time (the first is discarded). `styledStructureVersions` is empty for a new structure, so it always runs.
  - A:~690 / A:1082-1093 `setRepresentationMode('blob-surface')` (default mode, C:`DefaultRepresentationMode`) sets `old.type = getBlobSurfaceTypeParams()`; `mol-plugin-state/transforms/representation.ts:160` returns `Recreate` when `type.name` changes, so the spacefill geometry is torn down and the blob mesh built from scratch.
- Cost: for 2TBV / 2PLV (assembly of 60+ copies, ~10^5 to 10^6 elements) two full spacefill builds (CPU: position/size/group buffers, GPU upload, instance grid) plus component creation, all thrown away, before the blob (marching cubes on CPU) starts. Estimate 0.3 to 2 s of main-thread work on a laptop; with the 250 ms yield (F6) it is felt as stalls. Unverified: no profile.
- Fix: (a) skip the remove + `applyPreset` when the structure already has the preset's `all` component (tag 'all'): run only the update step (ignoreLight, animation, LOD). That removes one build for every PDB load. (b) Build the right representation first: register a small custom preset (or pass `representationParams`/`graphics`) that reads `representationMode` and emits `blob-surface` directly (use `builder.buildRepresentation(update, comp, { type: 'blob-surface', typeParams: getBlobSurfaceTypeParams() })`), so the blob mode never builds spacefill. Keep `spacefillTypeCache` seeded with `getSpacefillTypeParams()` so switching back works.
- Measure: Performance trace of `virusOnTheRock.loadPdb('2tbv')`: count `Build Structure Representation` / `Spheres`/`createGeometry` tasks (expect 2 sphere builds + 1 blob; target 0 sphere builds in blob mode). Or `console.count` in `ElementSphereImpostorVisual` create.
- Risk to look: none for (a). For (b) none; the end representation is identical. Verify the selection-subscription re-entrancy (A:~641, `syncSuspended`) still holds, since `setRepresentationMode` is the guard against it.

## F2. Mesoscale preset is built with graphics 'quality' (approximate = false, wide LOD), then patched

- Severity: steady GPU (fragment cost of non-approximate impostors) and load time (second commit per structure).
- Where: A:~512-545. `applyPreset([...], PresetStructureRepresentations['mesoscale'])` has no params, so `graphics` defaults to `'quality'` (R:508-510): `approximate = false`, `alphaThickness = 12`, LOD levels = `quality` (strides 1/10/50/200 at 1000/4000/10000 Å, mol-geo/geometry/spheres/spheres.ts:265). The app then overrides `lodLevels` with `LargeStructureLodLevels` (the "balanced" copy, C:~150) only if `elementCount > 500_000` (A:~525-533); `approximate` stays false. The fallback `getSpacefillTypeParams` (C:~165) has `approximate: true`, so the look differs depending on path (first load vs. round trip without cache entry).
- Cost: `approximate: false` writes sphere depth per fragment and solves exact sphere/ray intersection incl. interior (`solidInterior`); the mesoscale explorer's balanced/performance modes set approximate true precisely for large scenes. For the 4.5 to 37 M atom examples, fill cost at close range is the steady-state GPU load. Estimated 10 to 30 % of the sphere pass (unverified; measure).
- Fix: pass `{ graphics: 'balanced' }` (or `'performance'` for the 13 to 38 M atom virions) to `applyPreset`: gives `approximate: true`, balanced LOD, and removes the need for the LOD patch (A:~525). Also pass `ignoreLight` / animation through the same builder to drop the second `update.commit()` per structure (A:~535-541; param updates only, no geometry rebuild, but one commit and a re-render per structure; serial over N structures). For capsids below 500 k elements, the choice of LOD is moot because the default is blob.
- Measure: `p.canvas3d.webgl.stats` is not enough; use Chrome GPU timeline or `EXT_disjoint_timer_query` around `canvas3d.draw()`; or compare frame time (rAF delta over 5 s) with `approximate` toggled live via the Spacefill params panel. Test on Machinery of Life and SARS-CoV-2.
- Risk to look: approximate spheres show small artifacts at intersections and when the camera is inside a sphere; in the explorer "balanced" this is the accepted look. Check the capsid close-ups on Machinery of Life before shipping. `ultra`/`quality` keep the exact look.

## F3. Symmetry fetch blocks camera reset and the audio preset; one structure at a time; no cache

- Severity: load time (PDB path); time-to-framed-scene.
- Where:
  - A:~683-686: `for (const s of allStructures) await this.ensureAssemblySymmetry(s)`: serial per structure.
  - A:738-780 `ensureAssemblySymmetry`: `AssemblySymmetryDataProvider.attach` = one GraphQL POST to `https://data.rcsb.org/graphql` (extensions/assembly-symmetry/prop.ts:88-103, `fetchRCSB`), then `AssemblySymmetryProvider.attach`, then `tryCreateAssemblySymmetry` + hide (a hidden rotation-axes representation is still built).
  - A:~998-1003 `loadPdbNow`: `syncSelectedStructure()` (includes the fetch) then `applyAudioPreset` then `resetCamera`: the camera frames the new capsid only after the RCSB round trip (typically 100 to 600 ms warm, seconds on a slow link or a failing server until timeout).
  - For mesoscale examples `AssemblySymmetryData.isApplicable` is false (`models.length !== 1` or no PDB id, prop.ts:76-79), so there is no fetch: only PDB loads (and Random PDB ids) pay it.
- Cache: none. It is a POST, so the HTTP cache does not help; `ctx.assetManager` keeps the result only while the structure lives (`assets: [result]`), and `clearScene`/`replaceCurrent` delete it. Random mode cycling through the same short list (`random-structures.ts`) re-fetches the same JSON each time. Unverified: whether the GraphQL client uses `fetch` cache hints (it does not appear to).
- Fix:
  1. Reorder `loadPdbNow`: `resetCamera` (and the audio preset) before the symmetry step, or run `ensureAssemblySymmetry` without awaiting it in the load chain (it only feeds the axis options, A:~690-720).
  2. Start the fetch in parallel with the structure download: the entry id and assembly id are known from the PDB id before download ends; or, after the structure appears, `Promise.all` over `allStructures` instead of the serial loop.
  3. Persist `{entryId, assemblyId} -> rcsb_struct_symmetry` JSON (tiny) in `localStorage`/IndexedDB with a long TTL, or switch to the PDBe GET endpoint (`serverType: 'pdbe'`), which the browser can cache. Pre-seed for the entries in `RandomStructurePdbIds`/`ExamplePdbIds` (2tbv, 2plv).
- Cost saved: 0.1 to 1 s per PDB load (more when RCSB is slow); zero on a repeat.
- Measure: Network panel, filter `graphql`; time from the `bcif` response end to `resetCamera` (add `performance.now()` marks in `loadPdbNow`).
- Risk to look: none. Axis options appear a bit later than the framing (the HUD already tolerates `hasAssemblyAxes` false).

## F4. loadMesoscaleExample empties the screen, and re-downloads and re-parses on every load (no cache, no overlap)

- Severity: load time (time to first pixel) and jank. Known item, sized here.
- Where: A:810-870.
  - A:~817-822: old structures removed (`hierarchy.remove`) and `pruneDataWithoutStructures` run before the download (`builders.data.download` A:~823). The canvas is empty for the whole download + parse + build.
  - Serial chain: download (2.5 to 19 MB bcif, mesoscope.scripps.edu) -> `parseTrajectory` (bcif -> CIF frame -> Model creation; main thread, chunked) -> `getPetworldGroups` (A:~823-830, C:`getPetworldGroups`: loads every model via `getFrameAtIndex` just to read chain/entity ids) -> `StructureFromPetworld` per group (`apps/mesoscale-explorer/data/petworld/model.ts:35-110`: `Structure.ofModel(model)` re-made per group, so twice per model when a membrane exists) or `buildCellpackParts` (A:~872-905) -> `syncSelectedStructure` (one `ensureSpacefillRepresentation` per structure, serial, each with its own preset commit and its own update commit; two further `setRepresentationMode` commits over all reps) -> `applyAudioPreset` -> `resetCamera`.
  - Re-download: `pruneDataWithoutStructures` deletes the data; the next load of the same example (Random, song change) fetches and parses again. Whether the browser serves the bcif from HTTP cache depends on mesoscope.scripps.edu's `Cache-Control`/`ETag` headers: unverified (check the Network panel, "(disk cache)").
- Cost (estimates): download 1 to 10 s depending on link (19 MB Machinery of Life is the default boot model: the first thing every visitor waits for); parse of 4.5 to 37.7 M atoms several seconds of chunked main-thread work (the catalogue notes a 0.7 to 1.1 GB JS heap for the heavy ones); then the build phase. Empty screen for the full duration.
- Fix:
  1. Keep the old scene until the new trajectory has parsed, then swap right before building structures (peak memory rises by one file: the heavy ones were marked `notRandom` for heap, so keep the early-remove only for those, or remove after parse). Show the previous scene dimmed or a progress label rather than black.
  2. Cache the raw bcif in the Cache API / IndexedDB (key = url + ETag) so a repeat load is parse + build only; set long-lived `Cache-Control` on the mesoscope server for `/explorer/examples/*.bcif`. Also prefetch the next Random choice (`pickRandomModel`) while the current song plays: `fetch(url)` warms the HTTP cache so the song-change load starts at parse.
  3. Start the boot download of Machinery of Life before `Viewer.create` finishes UI setup (it already starts early in `initializeDefaults`, but only after `setParams(DefaultAudioSync)` which starts F9's model download at the same moment).
  4. In `getPetworldGroups`, read chain/entity columns from the CIF frame (`atom_site`/`entity` ids) instead of materialising every Model; minor.
- Measure: Performance panel with a marker per phase (`download`, `parseTrajectory`, `getPetworldGroups`, `commit Petworld`, `sync`, `resetCamera`); Network for cache hits; `performance.memory.usedJSHeapSize` before/after.
- Risk to look: none for visuals. Risk is memory (old + new file together) on 37.7 M atom virions; mitigate with the order in step 1.

## F5. Representation count and draw-call estimate per example; membrane split adds objects

- Severity: steady GPU (draw calls / state changes), minor to medium.
- Where: A:~880-905 (cellPACK: one `CellpackStructure` per placed entity) and A:~833-847 (Petworld: one structure per model, plus a second one for its membrane entities when present: C:`getPetworldGroups` pushes `membrane` and `other` as separate groups). Each structure gets one `all` spacefill (or blob) representation (R:~535), hence per structure: 1 Representation3D, 1 sphere renderable (instance granularity: `instanceGranularity: true`, one renderable with an instance grid, not one per unit) or `units` blob meshes (one renderable per unit symmetry group).
- Estimates (unverified, from the catalogue: Machinery of Life "106 proteins", Petworld "one model per protein"):
  - Machinery of Life: ~106 structures, 106 sphere renderables.
  - Petworld SARS-CoV-2 / HIV: tens of models, up to 2 structures each (membrane split): ~2 x models renderables.
  - Per frame each renderable is drawn in several passes while the scene animates: depth/normal prepass for SSAO (multi-scale with 4 levels, `getDefaultMultiScaleOcclusionProps`, C:~207-230), color pass, plus marking/pick passes on demand. So roughly renderables x 2 to 3 draw calls per frame: ~200 to 400 for Machinery of Life; Petworld ~100 to 250.
  - The hidden `AssemblySymmetry3D` representations (A:~767) are built per PDB structure but hidden: no draws, small build cost.
- Why it matters: with audio animation every frame is redrawn, so state changes (program switch per renderable, per-renderable uniform upload incl. animation uniforms) are a CPU-side cost of the render loop, not only GPU.
- Fix (only if the count measures high): (a) merge the Petworld membrane-split structures when no route targets the membrane alone (the split exists so a route can move the membrane apart: keep it only if `affect` uses it, else one structure per model); (b) group the proteins of cellPACK parts that share a compartment into one structure/representation when per-entity Who routing is not in use; (c) lower the SSAO levels (4 -> 2) for large scenes. (a)/(b) change routing granularity, so gate on usage.
- Measure: `p.canvas3d.scene.renderables.length`; `p.canvas3d.webgl.stats.drawCalls` (accumulates per frame; reset between samples); Spector.js capture of one frame for the real pass count.
- Risk to look: none for (c) beyond slightly less ambient occlusion detail; (a)/(b) risk the routing features ("Who" per entry, A:~1190-1215).

## F6. 250 ms task yield stalls frames during builds

- Severity: jank at load. Known; here is where it bites.
- Where: `mol-task/execution/observable.ts:19,25` `updateRateMs = 250`: a task only yields to the event loop when 250 ms have passed (`shouldUpdate`). A repcreate/parse step that checks `shouldUpdate` only per chunk can hold the main thread up to ~250 ms+ per slice, i.e. 15 dropped frames at 60 fps, repeatedly during: bcif parse, `Structure.ofModel`, spheres geometry creation per structure (F1/F2), blob marching cubes (computeMarchingCubesMesh), symmetry processing.
- Fix: lower `updateRateMs` for plugin tasks (e.g. 16 to 50 ms) by passing it where the plugin runs tasks (`plugin.runTask(task, { ... })` / `ExecuteObservable(task, observer, 33)`), or insert `await runtime.yield()` calls in the VotR-owned loops (`ensureSpacefillRepresentation`, `buildCellpackParts`, `getPetworldGroups`: a `setTimeout(0)`/`scheduler.yield()` between structures). While audio is playing and the scene animates, shorter slices keep the render loop alive during the load.
- Measure: Performance panel "Long tasks"; `PerformanceObserver({type:'longtask'})` count and total during a Machinery of Life load; rAF delta histogram.
- Risk to look: none; total load time rises slightly (more yields) but frames keep flowing.

## F7. Sphere LOD is configured and compatible with the vertex-shader animation, with two caveats

- Severity: steady GPU (confirmation, plus small risks).
- Where: A:~525-533 sets `lodLevels` only above `LargeStructureElementThreshold` = 500 000 elements (C:~147): strides 1/15/70/200 at 500/2000/6000 Å, scale bias 1/3/2.7/2.5. `lodLevels`, `ignoreLight` and `animation` updates do not recreate geometry (`mol-geo/geometry/spheres/spheres.ts:433-440` updates the LOD value cell; element-sphere.ts `setUpdateState` ignores them).
- Compatibility with animation: LOD selection and instance culling (`mol-gl/renderer.ts:380-412`: `uLod` distance test on the renderable bounding sphere, `r.cull(...)` with the instance grid) use static (undisplaced) bounds; the features spec lists this as "Partial" (_spec/features.md, geometry stays visible while it moves, D18: bounding spheres grown by the largest motion while audio drives). So LOD works, but: (1) strides are distance-bands from the static centre, so a large burst moves instances across bands without re-selection (looks like popping or wrong density, not a perf cost); (2) growing bounds by the motion amplitude reduces culling effectiveness on a big scene (more instances drawn): check the amplitude used, because `assemblyAxisAmplitudeScale: 15` (C:`DefaultEffectKnobs`) can move instances hundreds of Å.
- Cheaper but same-looking: (a) apply LOD also between 100 k and 500 k elements (capsid scale scenes with several PDBs loaded on the grid, A:~965 `placeNewStructuresOnGrid`, can cross the threshold in sum but not per structure: the threshold is per structure `elementCount`, not for the scene); use the scene total or per-structure with the performance preset when many are loaded. (b) For cellPACK fibers or tiny proteins use the explorer's C-alpha/coarse representation at distance: not done here; the explorer's own preset (`mesoscale-explorer/data/...`) is not used: unverified whether it has a coarse level.
- Measure: toggle LOD live (Spacefill params) and compare draw-call `instanceCount` and frame time at the default framing for Machinery of Life; watch `webgl.stats.instanceCount` while a burst plays to see culling effectiveness.
- Risk to look: raising strides makes distant proteins sparser (visible as dust at the default framing); stay with the balanced levels.

## F8. Blob surface: params and cost model

- Severity: load time (CPU mesh), steady GPU is low (good).
- Where: C:~120-135 `getBlobSurfaceTypeParams`: `BlobSurfaceRepresentationProvider.defaultValues` + `ignoreLight: true` + `quality: 'lowest'`. Effective values (mol-repr/structure/visual/util/blob-surface.ts:20-100, mol-repr/util.ts:138-): `blobSize` 30 Å, `blobMethod` clustering (2 k-means iterations), `blobShape` ellipsoid, `smoothness` 1.5, `radiusOffset` 0, `adjustResolution` true: the grid resolution comes from `quality: 'lowest'` (coarsest level, exact number unverified: read `getQualityProps` `QualityLevel.Lowest` case) then scaled by `0.5 * (blobSize/2 + 1.6)/1.6` up to 20 Å (`BlobResolutionScale`, `BlobMaxResolution`). The mesh is built per unit symmetry group (`UnitsMeshVisual`, blob-surface-mesh.ts:56-76) and instanced over the copies, so a capsid of 60 identical chains builds one mesh once: cheap, and the per-frame cost is `triangles x instances`. `ignoreLight: true` avoids lighting cost.
- Where it is heavy: mesoscale files are forced to spacefill (A:~826 comment: "one CPU mesh per unit, no LOD"), so blob never applies to them: right call.
- Cheaper knobs if the capsid triangle count is high (check `mesh.triangleCount * instanceCount`): raise `blobSize` (30 -> 45), `smoothness`, or lower `resolution` (more coarsening); set `clustering.iterations` 2 -> 1 (k-means is the main CPU part of the build, unverified); avoid `quality: 'auto'` (comment says it triggers a boundary calc).
- Measure: Performance trace of the blob task ("Blob Surface"), `mesh.triangleCount` via `p.canvas3d.scene.renderables` geometry, frame time with the blob on vs. spacefill for 2TBV at framing.
- Risk to look: a larger `blobSize` or lower resolution makes the capsid rounder and loses the subunit bumps (this is the look the mode exists for); iterations 1 gives slightly less coherent clusters.

## F9. The 126 MB HTDemucs weights start downloading at t = 0, competing with the structure download; no app-level cache

- Severity: load time (bandwidth contention on boot), not frame time.
- Where: A:~277 `initializeDefaults` calls `audioReactive.setParams(DefaultAudioSync)` first, before any await (comment: the delay lines are made from it). `DefaultAudioSync` (C:~95) sets `stemModel: 'htdemucs'`; `audio-reactive-animation.ts:595` `separator.setModel(...)` then loads the 21 `htdemucs_pNN.onnx` pieces (126 MB, `audio-stems/stem-models.ts:61`) plus `htdemucs_split_manifest.json` (stem-worker-core.ts:360 `fetch`) through `ort.InferenceSession.create(url)`. The machinery bcif (19 MB) is fetched right after, so both compete for the same link on first boot; the structure is the thing the visitor waits for.
- Cache: only the browser HTTP cache (ORT fetches by URL; no Cache API / IndexedDB in `audio-stems/*`, grep for `caches`/`indexedDB` found none). Whether it caches depends on response headers of the host serving the weights (`baseUrl`, audio-reactive-animation.ts:435): unverified. ORT also re-creates the sessions (graph optimisation/WebGPU compile) every page load.
- Fix: delay the weight fetch until the structure is on screen (apply `stemModel` after `loadMesoscaleExample`, keeping the delay-line sizes, which the comment says must exist first: set `stemDelaySeconds`/`lookahead` first and the `stemModel` after the model load); or throttle it to idle (`requestIdleCallback`, or start the audio chain only when audio begins, A:~296-304 `loadDefaultAudio`). Serve the weights with `Cache-Control: public, max-age=31536000, immutable`; optionally store them in the Cache API so a second visit does no network at all. Pre-warm ORT sessions only after first frame.
- Measure: Network waterfall on a cold load: time-to-last-byte of `machineryoflife.bcif` with and without the `stemModel` set at boot (throttle to Fast 3G / 20 Mbit to see it); expect the bcif to finish much earlier.
- Risk to look: none visually. Risk to sync: the first seconds of music run on band analysis until the model is ready (already the "Behind (bands meanwhile)" state).

## F10. Selection-driven re-sync and per-commit overhead in the sync pipeline

- Severity: load time / jank at load, minor.
- Where: A:~641-672 `syncSelectedStructure` loop (up to 3 passes), A:~640 `runSelectedStructureSync`: `setRepresentationMode` is called at the start and again after the styling loop (A:~665), each running `update.commit()` over every `Representation3D` cell even when nothing changes (the per-cell update lambda returns early, but the commit still schedules a state update for each of N cells and re-evaluates dependents). With 100+ structures (Machinery of Life) each commit walks all reps. `applyCurrentAnimationToScene` (A:~547-565) walks all state cells in each `applyAudioPreset` call; `loadMesoscaleExample` calls `applyAudioPreset` once more after the sync.
- Fix: in `setRepresentationMode`, collect the cells whose type name actually differs from `mode` first and skip building/committing when the list is empty; fold the second call into the first for presets (see F1). Batch the Petworld structure creation and their representation presets (one `update` for all structures) instead of one preset commit per structure.
- Measure: count `state.data.events.object.updated` or `console.time` around the commit with N reps; expect tens of ms per call with 100+ cells.
- Risk to look: none.

## F11. Minor

- `placeNewStructuresOnGrid` (A:~570-615) loops all structures to find the max radius on every PDB add: negligible.
- `Structure.ofModel(model)` per Petworld group (model.ts:78): done twice for models with a membrane; could share one structure per model: small.
- UI chips are disabled during a load (state.loadingModel) only for the Mesoscale chips, not for PDB/Load/Random (load-structure.tsx:44-53 vs :61): a second load during a download is accepted ("Load while loading: Partial" in features.md). Queued work then doubles load time. Disable or cancel the first (cancel via `syncToken` already exists for sync only).
- Assembly symmetry `isApplicable` calls happen for every `ensureAssemblySymmetry` even for mesoscale structures (cheap, returns false): fine.

---

## Direct answers to the five questions

1. Load paths. PDB: `loadPdb` -> `viewer.loadPdb` (download of the assembly bcif from the PDB provider, parse, model, assembly structure, mesoscale preset = spacefill; all inside `DownloadStructure`) -> `placeNewStructuresOnGrid` -> `syncSelectedStructure` { `setRepresentationMode` (blob Recreate, F1), `ensureSpacefillRepresentation` (remove + preset again, F1), mode again, serial symmetry fetch per structure (F3) } -> `applyAudioPreset` -> `resetCamera`. Mesoscale: remove old (empty screen) -> download -> `parseTrajectory` -> `getPetworldGroups` -> structures (Petworld groups or cellPACK base + parts) -> sync (serial per structure) -> audio preset -> camera. Serial that could overlap: symmetry fetch with download (F3); stem weights vs structure download (F9); download of the next example with playback (F4). Built and thrown away: first spacefill build for PDB (F1), double preset (F1), spacefill before blob (F1), the old scene removed before the new exists (F4), parsed data deleted after each load (F4).
2. Capsid default is the blob mesh (F8: `quality: 'lowest'`, blobSize 30, clustering 2 it, ellipsoid, smoothness 1.5, resolution adjusted, one mesh per unit symmetry group, instanced). Mesoscale is spacefill, 1 sphere per atom: 4.5 M (Machinery), 13.5 M (SARS-CoV-2, exosome), 21.8 M (HIV cellPACK), 37.7 M (HIV Petworld), 80.7 M (Nipah, local); impostors, instance granularity, LOD configured only above 500 k elements (F2, F7), compatible with the animation but on static bounds (F7). Cheaper same-looking: `graphics: 'balanced'`/`'performance'` for approximate spheres (F2); a coarse level at distance is not configured (F7).
3. Hidden/duplicate reps: hidden axis-symmetry representation per PDB structure (small); Petworld membrane split doubles structures per model (F5); the first PDB preset's components are removed and recreated (F1) so they do not remain, only churn.
4. Fetched each load: RCSB GraphQL symmetry JSON (POST, uncacheable, F3), the example bcif (cache depends on server headers, unverified; deleted after prune, F4), PDB bcif (HTTP cache only), ONNX weights 126 MB (HTTP cache only, F9).
