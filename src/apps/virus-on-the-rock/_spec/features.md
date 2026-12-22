# Virus on the Rock features

Every feature the app has or is expected to have, what it is expected to do, and its status. Read at `b1cdfbb72` plus
the uncommitted work of 2026-11-26 (marked **(wip)**).

**Status:**
- **Tested**: built and covered by unit tests (`npm run jest`). Only the reactor, prominence, routing, stem DSP and the
  song-change detector have tests.
- **Measured**: also checked by the headless click-track scripts of the routing spec (`data-local/tests/*.mjs`). They
  read the drives, not the pixels.
- **Built**: in the code, no test. Read for this spec, not run.
- **Partial**: works with a limit, said.
- **Broken**: the code, as read, does not do what the label or help says. Not yet seen in a browser unless said.
- **Expected**: not built. The behaviour written is a proposal; the ones that need Ludo's word are in
  [architecture.md §7](architecture.md#7-decisions-ludo-2026-11-26); a row decided there says so (D1–D18).

References are `file › symbol`, the file relative to `src/apps/virus-on-the-rock/`; other paths are under `src/`.

## 1. Startup

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| A model at once | A random model loads, as the Random button picks it (Ludo, 2026-12-03). Mesoscale preset, SSAO multi-scale, shadows (36 steps, max distance 256, Ludo 2026-12-21), dark background `#09111a`, no illumination. If that fails, Machinery of Life (spacefill, in place), then tomato bushy stunt virus (2TBV) | Built | `app.tsx › initializeDefaults` |
| Music at once | The live stream Le Son Parisien starts; if it fails, `examples/angine.mp3`, copied into the build (D9); if autoplay is blocked, the status says to press Play | **Broken** (fallback) | `app.tsx › loadDefaultAudio`. Served at `/build/virus-on-the-rock/`, the fallback's relative path is `build/virus-on-the-rock/examples/angine.mp3`, which the build does not copy: it 404s |
| The 25 s fill runs during the model download (2026-12-20) | The song starts at once, as before, and the 25 s delay line fills while the stem model downloads (HTDemucs, 126 MB): the separator keeps the audio it is given before the model arrives and separates that backlog once the model is in, so a first visit waits the longer of the two, not their sum (measured: music at t=0, model in at t=12-14, stems separated at t=28 with 21 s of separated audio ahead). A late guard keeps it true on a slow connection: if the model is still `loading` when the music is heard in under 1.5 s and it has never been heard, the song is paused (the delay line freezes, the buffered audio is kept), a toast and the log say so, and it resumes when the model is separating (`running`: the worker starts its first run on the audio kept while paused; 15 s after `warming` at the latest), failed, at the cap (10 minutes) or on Play; a timer covers a hidden tab or a stalled frame; at most once, never if the user paused it, never on a shared link. A load that fails before any runner ("Failed to fetch") retries by itself twice (2 s, 5 s; the retry restarts the fill, the audio heard before it gets no stems), the status staying `loading` and saying "retrying (1 of 2)", then the Retry badge. The badge counts the download; a later visit reads the cache | Tested, Built (wiring); probed headless: the song at once, a real failed-then-retried download, the guard with Off standing in for the model arriving; a model arriving late while paused not probed | `startup-guard.ts`, `app.tsx › guardStemFill`, `_spec/startup-guard.spec.ts`; core `stem-separator.ts › fail` (`_spec/core-changes.md`); [progress](../progress/2026-12-20-stem-first-visit.md) |
| The show at once | HTDemucs, lookahead on, the sound 25 s late. Routes are pump2 (kick level → symmetry axes, gain 7.1, release 220 ms; bass hits → illumination 2.8; other hits → instance wave 6.8; vocals hits → color spectrum 8). Those routes hold only while the model loads: the audio preset is Viruspump with its own routes (Ludo, 2026-12-03), applied before the model so a preset picked while a mesoscale model loads stays. Spacefill, Random (a new model at each song) on, the entry card shown on every visit (the (i) choice lasts while the tab is open), and the motion loop held with every part home until the music is heard. A shared link turns Random off (its model would be replaced). Axis amplitude 15, beat threshold 1.1 | Built | `catalog.ts › DefaultAudioSync`, `DefaultRoutingDrafts`, `DefaultEffectKnobs`, `app.tsx › initializeDefaults` |
| Large structures stay fluid | Above 500,000 elements, LOD strides 1/15/70/200 at 500/2000/6000 Å | Built | `catalog.ts › LargeStructureElementThreshold`, `LargeStructureLodLevels` |
| Framed | The camera frames the visible scene × 1.3 | Built | `app.tsx › resetCamera` |
| URL parameters (`?pdb=`, `?audio=`, `?preset=`, `?routing=`) | A link opens a given virus, song and routing | Not planned (D7) | the app reads no URL |

## 2. Structures

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| PDB entry by id | Type an id, Enter or Load: the entry loads next to what is there, on a 3-column grid (2.75 × the largest radius) | Built | `app.tsx › loadPdb`, `app.tsx › placeNewStructuresOnGrid` |
| Example chips 2TBV, 2PLV | Fill the id and load (add) | Built | `catalog.ts › ExamplePdbIds`, `ui/cards/load-structure.tsx › LoadStructureCard` |
| Files (drag and drop, Browser File) | Any Mol\* structure format, added | Built | `app.tsx › VirusOnTheRockApp` (the drag-and-drop handler), `app.tsx › loadStructureFiles` |
| Random | On (the note says so, D14): a random virus at once, then one at each new song, replacing the current one; never the same twice in a row. Off: the title reader stops | Partial | `app.tsx › setRandomPerSong`, `onSongChange`. The note says "Next model at the next song" while it loads one at once |
| Catalog for Random | 13 icosahedral capsids (`random-structures.ts`) + SARS-CoV-2 and HIV (Petworld) | Built | `app.tsx › pickRandomModel` |
| Mesoscale examples | SARS-CoV-2, HIV (Petworld); HIV (cellPACK), Exosome, Machinery of Life (wip); Nipah on localhost only (wip). Replace all models; built as membrane / surface / interior parts; force Spacefill and give the previous mode back on the next load | Built (wip) | `catalog.ts › MesoscaleExamples`, `app.tsx › loadMesoscaleExample`, `buildCellpackParts`, `restoreModeAfterMesoscale` |
| Mesoscale parts | Petworld: membrane (asym `MEM*`) and protein groups per model. cellPACK: one hidden whole assembly + one structure per entity it places | Built (wip) | `catalog.ts › getPetworldGroups`, `app.tsx › buildCellpackParts` |
| Old downloads freed | Data with no drawn structure left is deleted after a remove, a replace, a clear or a mesoscale load | Built (wip) | `app.tsx › pruneDataWithoutStructures` |
| Representation | Blob Surface (default) or Spacefill for every structure, switched in place; Spacefill forced on mesoscale, the previous mode back on the next load; a pick by the user wins | Built | `app.tsx › setRepresentationMode` |
| Symmetry per virus | Each structure gets its RCSB assembly symmetry (hidden repr) and its own axes in the shader | Built | `app.tsx › runSelectedStructureSync`, `app.tsx › ensureAssemblySymmetry` |
| Loaded structures tree | Mesoscale parts under their example; eye, remove, a Who picker per row | Built (wip) | `ui/cards/entries.tsx › EntriesTree`, `EntryRow` |
| Entry card | Top right, the entry loaded last: name, a sourced summary where there is a verified line, and its provenance read from the loaded mmCIF (title, organism, method, resolution, primary citation with DOI or PubMed link, PDB link; file name and "local file"; paper and atom count for a mesoscale example). The (i) at the end of the top-left row hides or shows it, kept per browser; Zen hides it | Built | `entry-info.ts`, `entry-card-source.ts`, `ui/cards/entry-card.tsx`, `ui/perform-hud.tsx` |
| Load while loading | A second load waits or is refused; every load control is disabled meanwhile | Partial | only the Mesoscale chips are disabled (`ui/cards/load-structure.tsx › LoadStructureCard`) |
| Load a PDB after a virion | The PDB comes into view (D1) | Partial | it goes on the grid 2.75 virion radii away, off screen |
| The model's name in protein letters | At each load (PDB id, chip, file, Random, a mesoscale example) the name flies in from the right, holds 4 bars above the scene (centred on it, a word a line, a word never cut), and flies out to the top; it comes back a minute after its last start (Ludo, 2026-12-01); once an hour, at a random moment, the greeting AUTINLAB / SCRIPPS / 2026 BY LUDO flies by on three lines in its place. Mark Howarth's alphabet, real size, never mirrored, at most 16 glyphs; when the name does not fit above the scene the camera frames the scene and the name once, at the load (never when the name comes back). The name: the Capsid menu's for the Random PDB ids (`CapsidNames`, Ludo: the full name as in the loader), the example's label, else the mmCIF title when 12 glyphs or fewer, else the ID or the file name. Digits: 0 as O, 2 as Z, 6 and 9 from 7phy, others skipped; - _ . / are word spaces. A load cancels the name in flight; Clear scene removes it and its return. The letters move with the audio (the scene's motions but instance tumble) and are outside the state tree and the scene's bounds (no route, theme, loop, camera reset or Entries row sees them) | Built | `name-flight.ts`, `name-flight-ports.ts`, `alphabet.ts`, `alphabet/`, `random-structures.ts › CapsidNames`; core `applyFly`, `excludeFromBounds` |

## 3. Audio input and playback

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| Audio file | Input or drop (`audio/*`, mp3, wav, ogg, m4a, aac, flac): load, play; routes kept | Built | `app.tsx › loadAudioFile` |
| Audio URL | Load URL or Enter; `.pls`, `.m3u`, `.m3u8` resolved to their first entry; routes kept | Built | `app.tsx › isPlaylistAudioUrl`, `resolveAudioUrl`, `loadAudioUrl` |
| Radio presets | Plus FM, Maple Leaf Rag, FIP, Le Son Parisien (Cloudflare proxy); picking one fills the URL, Load plays it | Built | `catalog.ts › AudioUrlPresets` |
| Play / Pause | Pause brings every drive to rest over its release (D2) | Tested | sound-stops: no floor once nothing is heard, exactly 0 below 1e-3 (≈ 2–2.7 s for Drums & Bass Burst); with stems on, the delay line's tail first (`audio-pipeline.spec.ts` › rest once the sound stops) |
| Clear / no audio | Every channel at rest; the router reset (D2) | Tested | sound-stops: Clear resets the router and flushes the delay line, every drive 0 on the next frame. A source removed without Clear still freezes the drives |
| CORS-blocked stream | Say so instead of a still virus | Built | `analysisBlocked` after 2 s of silence while playing, `ui/cards/audio-routing.tsx › AudioAnalysisWarning` |
| Microphone / line in | Dance to a live room | Not planned (D16) | no `getUserMedia` |
| Sync | Kick → symmetry burst peak ≤ 50 ms + a frame | Measured | 35–39 ms median, separation off (routing spec). Separation on: not measured |

## 4. Analysis

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| Six bands | sub-bass 20–60, bass 60–250, low-mids 250–500, mids 500–2k, high-mids 2k–8k, treble 8k–20k Hz; level 0–1 | Tested | audio-reactor.ts:17-24 |
| Loudness, peak, dominant frequency, mix | RMS, max, argmax bin, band mean | Tested | audio-reactor.ts:313-455 |
| Beat | Spectral-flux onset over its EMA baseline × threshold | Tested | audio-reactor.ts:388-395 |
| Tempo (tempo-bar, 2026-11-29) | A causal estimate from the beat pulses: fixed 10 ms bins by the audio clock, the autocorrelation of the last 6 s over 70–180 BPM every 250 ms (parabola between bins, the shorter period when its half lag is 60 % as strong), a phase locked loop on the pulses; confidence 0–1. A lock needs confidence ≥ 0.3 and 55 % of the last ~10 pulses within 0.15 beat of the grid (ragtime and rubato do not lock). Held (the phase runs free) through a breakdown, let go after 15 s with no pulse | Tested | audio-tempo.ts |
| Prominence | level + onsetWeight × leaky onset, softmax with temperature over the active bands; sums to 1 playing, 0 silent | Tested | audio-prominence.ts |
| Loudness (vs. the song) | Loudness over twice its 8 s average, capped at 1 (the song's average reads 0.5) | Tested (wip) | audio-routing.ts |
| Loudness (vs. the song, soft) | r / (1 + r) over the 8 s average: 0.5 at the average, 0.8 at 4×, no clamp | Tested | audio-routing.ts, audio-route-shaping.spec.ts |
| Pitch (dominant frequency) | the loudest bin's Hz on a log scale, A2 to A7 as 0 to 1 | Tested | audio-routing.ts, audio-route-shaping.spec.ts |
| Section (rise), Section (fall) | the 1.5 s loudness over the 12 s one, (short / long − 1) / 0.5, clamped; 0 for the first 4 s heard | Tested | audio-routing.ts, audio-route-shaping.spec.ts |
| Treble above 12 kHz | Read | Partial | most presets analyse at 24 kHz with a linear resampler and no anti-alias filter: treble covers 8–12 kHz, above aliases |

## 5. Stems

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| Separation in the browser | Off, Spleeter 4-stem (4 × 19.7 MB, 6 s late), HTDemucs (126 MB, 10 s), SCNet (12.9 MB int8, 11 s); drums / bass / other / vocals; a model change during a run is safe; HTDemucs' energy is its stems' audio | Tested | stem-models.ts › StemModels, demucsStemEnergies; stem-worker-core.ts. Stem study 2026-11-27 ([progress](../progress/2026-11-27-stem-study.md)): all three on time (kicks within ±5 ms), levels follow the reference 0.94–0.999, live WebGPU matches the offline replay |
| Model files kept | A model's weight files are read from the browser's Cache Storage (`votr-stem-models-v1`) after their first download: turning Separation off and on, or a reload, fetches no `.onnx` (HTDemucs: 126 MB downloaded once, then about 5-7 s to ready, most of it the WebGPU warm-up); only whole responses are stored; a cached file (or manifest) that fails to load is fetched again once; the remote URLs are pinned to a revision; no control to clear it yet (`clearStemModelCache`) | Tested, Measured | stem-model-cache.ts, stem-models.ts › createSession, stem-worker.ts; `_spec/stem-model-cache.spec.ts`; [progress](../progress/2026-12-01-stem-cache.md) |
| Stem events | kicks, snare/hats and bass notes found in the separated drums and bass by every model (the study's reference detector, in the worker, 0.35 s behind each run inside the delay); each fires once on the frame it is heard, its strength against its kind's loud level | Tested, Measured | stem-events.ts, stem-worker-core.ts, stem-separator.ts › sampleEvents. `angine.mp3` on the study's stems: kicks 100 % / 0.5 % extra against the reference; Drums & Bass Burst kicks 77.5 % hit, valley/peak 0.25 (59 %, 0.73 before); Ludo: "working nicely" (study page preview). Spleeter and SCNet events not yet checked on their own separation |
| Listen to a stem | A speaker toggle per stem on the Stem Separation card: the separated stem (mono, 4 stems from each model) is heard instead of the mix, started on the context clock at its start + D, so in time with the capsid; the mix is muted from the first stem chunk while any is on; a stretch the model lost is silence; off by default, not saved; while the mix is muted the routes of the stems not heard and of the mix rest at 0 and the bars and waveform follow the stems heard (heard-sync) | Tested, Measured | stem-player.ts, stem-worker-core.ts › listening, `scripts/votr-sync/listensync.mjs` (numbers in the stem-listen progress) |
| Heard in time with the stems | Playback is delayed by the model's latency, so the bands and stems match what is heard | Built | DelayNode, `ensureAnalyser` |
| Lookahead | The analysis reads the audio ahead of what is heard by its own lag (½ window + band attack + trim), so a hit moves the visuals on the frame it is heard; 0.25 s delay with no model; on at VotR startup | Tested | lookahead-sync: `audio-pipeline.spec.ts` › lookahead (heard kick → peak 0 frames, was 2), clicksync `--lookahead` (heard 9 / 2 / 12 ms, was 51 / 32 / 39); Ludo's Chrome and HTDemucs not run yet |
| Stand-ins without a model | drums = kick onset over its running peak, squared; bass = max(sub-bass, bass); other = mean(low-mids, high-mids, treble); vocals = mids | Built | audio-reactive-animation.ts:105-121. Raw and weak (0.01–0.1) |
| Status | loading (the download: "Downloading HTDemucs — 42 of 126 MB (first visit only).", or "HTDemucs from this browser's cache.", then "starting the model"; never a base URL), warming, running (provider, % of real time, seconds ahead, "behind: x s lost per run"), Behind (bands meanwhile), error (bands) | Tested | `ui/cards/stem-status.ts › describeStemStatus` (`_spec/stem-status.spec.ts`); the progress per file from `stem-worker-core.ts` (`StemSeparatorStatus.download`, `stem-worker-core.spec.ts`) |
| Weights | Local `models/stems/`, else Hugging Face | Partial | no local copy; URLs on `resolve/main`, not pinned as the comment says |
| Provider and delay controls | WebGPU / WASM, delay 0–25 s, in the card (D5) | Partial | delay, Lookahead and Lead Trim in the card (lookahead-sync); the provider has no UI in the app |
| Retry a failed model | The Failed badge's Retry loads it again on a fresh worker; a load that failed before any runner is retried twice by itself first (2 s, 5 s) | Tested | `stem-separator.ts › retry`, `fail` |
| Turning separation on or off on live radio | Smooth | Partial | playback jumps by the model's delay (6–11 s) |

## 6. Routing

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| A route | enabled, source, mode (Level / Hits), curve (Linear / Log / Exp, wip), target, gain, floor, attack, release, Hit threshold, Stand-in, Who | Tested | audio-routing.ts › AudioRoute |
| Hit threshold | the source at or under it reads 0, above it (x − t) / (1 − t); 0 by default | Tested | audio-routing.spec.ts › stem events |
| No stems source | a route reads another source while no stem model runs (separation off, or the model not ready); a model running keeps its own; Burst's drums route reads Onset (flux) | Tested | audio-routing.spec.ts, audio-pipeline.spec.ts › Burst |
| Stand-in | the route rests while stem events arrive, acts again when they stop; Drums & Bass Burst's drums and bass routes | Tested | audio-routing.spec.ts, audio-pipeline.spec.ts › stem events |
| Route math | floor + gain × curve(input); rise at once, fall over release; duck; sum per channel, cap 40 | Tested (curve, duck, slots, cap on parse), Measured (gain, sync); release not tested | audio-routing.ts:180-243 |
| Hits mode | the rise over its own 3 s running peak; on an event source (stem events) the event's strength, as Level | Built (bands), Tested (events) | bands: no test; events: audio-routing.spec.ts › stem events |
| Sources | Every source, with what it measures and its range: [motion-registry.md §1](motion-registry.md#1-sources) | Tested | audio-routing.ts › AudioRouteSources |
| Duck (wip) | A duck route scales every other route by max(0.1, 1 − its value); its own source, other duck and camera-step routes untouched | Tested | |
| Gain ×2 → motion ×2 | linear | Measured | 1.96 |
| Routes survive a load | same routes after a song or model load | Measured | `keep.mjs` |
| Edit floor and release | in the route row (D5) | **Expected** | presets and files only |
| Gain above 20 | the slider goes to 40 (D5) | Partial | slider 0–20, files clamp at 40: a gain of 30 shows pinned |
| Save, load, delete, export, import | browser storage (`vor.audioRouting.v1`, 50 sets), `.json` files; import merges by name; loading reattaches each Who to the models loaded | Tested (parser) / Built (UI) | audio-routing.ts:329-464, `ui/cards/audio-routing.tsx › AudioRoutingLibrary` |
| Ludo's preset chips | Lpump (pump2, the boot routes) and Viruspump (MyRouting), right after Drums & Bass Burst in the preset chips; Burst analysis and motions with Ludo's routes; need Stem Separation | Built | `audio-reactive-presets.ts › LpumpRouteDrafts`, `ViruspumpRouteDrafts`, `catalog.ts › FeaturedPresetNames`, `_spec/ludo-presets.spec.ts` |
| Presets from the literature (routes-night) | Tower Rise (the Tower loop speeds up at a build or drop, the hues turn through it, the beat keeps dancing), Section Palette (the Mol* colour theme steps at each build and break, never on a beat; a pitch, glow and sway note layer over it; needs the theme route in Cycle), Steady & Hits (works with Stem Separation off: a steady sway, glow and wave with floors under thresholded Level-of-flux hits on the symmetry axes; the stems replace the stand-ins when on). Steady & Hits and Section Palette are preset chips (after Spectral Garden), Tower Rise is in the menu only (Parts tower is the tower chip). Evidence: `progress/2026-12-01-routes-night.md` | Built, measured stems off on angine and vitalic (stems on not measured: no model download in the lane) | `audio-reactive-presets.ts › AudioReactivePresetDefinitions`, `_spec/routes-night.spec.ts` |
| Built-in route sets (wip) | Datamatics, MilkDrop Breath, Emergence, Hollow Descent, Sidechain Pump, Watercolour; routes only; load turns on the motion they need (as any added, enabled or retargeted route does); not deletable | Partial | audio-routing-inspired.ts. Weak with separation off (routing spec: needs tuning, route by route) |

## 7. Visual channels (route targets)

The list of targets with their uniforms, switches and files is [motion-registry.md §2](motion-registry.md#2-motions-route-targets); this table holds each one's behaviour and status.

GPU channels run in the vertex or fragment shader of spheres, cylinders, lines, meshes and points (not volumes, images
or text). CPU channels run in the app after each draw, so they exist only in VotR.

| Target | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| Symmetry axes (beat cycle) | Each instance moves out along its nearest symmetry axis (of the order chosen), size tumbleAmplitude / radius × drive × axis amplitude; straight out from the middle without axes | Measured | glsl applyTumble, kind 1. Needs Instance Beats on |
| Instances: random | Per-instance noisy rotation and translation | Built | kind 2 |
| Instances: along an axis | Along X, Y or Z, local or global (outward) | Built | kind 3 |
| Instances: along the normal | Radially out from the assembly middle | Built | kind 4 |
| Instances: position wave | A wave (≈251 Å, ≈3.9 s) across the instances, circular; radial in and out on membrane and surface parts (wip). Runs with Instance Beats off | Built | kind 5 |
| Atoms: wiggle | Noise displacement, amplitude × drive^0.65 | Built | kind 6 |
| Whole object | Slow rotation and drift of the object; Spectral scales X/Y/Z by bass/mids/treble | Partial | to be rigid about the structure's centre (D10); today each instance turns about its own centre |
| Illumination | Emissive glow, 0.35 per unit of drive | Partial | no cap (drive 40 = 14 × the colour); not in lines and points; missing from traced light and bloom (read in code, not run) |
| Colors: spectrum | Hue turns up to one turn (saturates at drive 4), varied per 20 Å cell | Partial | cells fixed in world space flicker as geometry moves; volumes one hue per ray |
| Colors: theme (on events) | Cycle: the next theme of a list on each rising edge of the route (0.5 after under 0.25); Pick: the level picks the theme (0.15-step margin); at least 3 s apart (0.5-10 s), none while one applies; the original comes back when the route or the sound stops | Tested | `theme-cycle.ts`, `app.tsx › applyColorTheme`, `_spec/theme-cycle.spec.ts`; swap in chunks of 16 representations, 0.2-0.6 s in all, a 50-120 ms frame gap on Machinery of Life; 15-30 ms on 6CGV), 15-40 ms on 6CGV |
| Opacity (fade) | alpha = max(0.15, 1 − 0.4 × drive) | Built | `cpu-channels.ts › opacityFactor`, `CpuChannels.updateOpacity` |
| Camera zoom | FOV narrows 8 % per unit, at most 30 % | Built | `cpu-channels.ts › cameraZoomFov`, `CpuChannels.updateCameraZoom` |
| Camera spin | 0.5 rad/s per unit about the view's up axis | Built | |
| Camera rock | ±0.25 rad per unit, 4 s period | Built | |
| Camera step (wip) | π/4 every 16th rise of the route, eased over 1.6 s; with a tempo lock (confidence ≥ 0.3 and the pulses on the grid), on the first beat of every 4th bar, while the route is on (its drive over the floor within 2.5 s), rises not counted | Built | `cpu-channels.ts › CpuChannels.updateCameraStep` |
| Camera step (every rise) | the same turn on each rise of its route (a section source rises once per section; Phrase Tour) | Tested | `cpu-channels.ts › RiseTrigger`, `cpu-channels.spec.ts` |
| Background flash (wip) | Toward `#e8eef4`, at most 60 %, at most one flash per 400 ms (WCAG 2.3.1) | Built | `cpu-channels.ts › backgroundFlashShare`, `CpuChannels.updateBackground` |
| Clip plane | Clipping card: Off, X, Y, Z (the plane's normal), Position (-1..1 of the scene radius from its centre), Flip; at the instance level (a copy is kept or cut whole by its centre); every representation, also ones loaded later, through the component manager's clip option; a slider drag commits one plane at a time | Built | `clip-plane.ts`, `app.tsx › setClipPlane`, `ui/cards/clip-reactivity.tsx`, `_spec/clip-plane.spec.ts` |
| Clip object: position, size | A plane moves 50 Å per unit toward the side it cuts, closing the cut, flipped or not; sphere, cube, cylinder scale 1 + drive, cone 1 + drive/2 | Partial | the Clipping card adds a plane (D4, plane only; a sphere is still to do); nothing moves until Clip Reactivity is On, which adds a plane and a bass route where there are none (`auto-clip.ts`, `_spec/auto-clip.spec.ts`) |
| Duck the other routes (wip) | See §6 | Tested | |
| Geometry stays visible while it moves | Instances on screen are drawn: bounding spheres grow by the largest motion while audio drives (D18) | Partial | culling, LOD, fog and near/far use static positions: a burst of hundreds of Å can be culled or clipped; the ordering animation's parts are exempt from frustum, hi-Z and instance-grid culling while they are out (order-tower) |
| Motion loop: tower, vortex, gravity, cycle | An always-on loop on all instances, chosen in Motion Targets (Off, Tower, Vortex, Gravity, Cycle; period), that the other routes distort: **Tower**, the parts fly at their real size to a tower beside the scene, a grid of several columns and rows near the view's aspect (shelves fill a stack from the bottom, the next stack to its right, largest first; block area about the slot area) and back; **Vortex**, they swirl round an axis through the scene like particles in a fluid vortex (a Lamb-Oseen angular speed, spiralling out and up) and unwind home; **Gravity**, they fall to a floor below the scene, staggered, bounce and rise back; **Cycle** runs the three in turn, switching where every part is home. The loop runs with or without sound; its route sets the speed from 0.5x to 2x (tempo-locked period); a section rise is a speed kick (chip Parts cycle; presets Parts tower, vortex, gravity). Parts are never scaled; the camera's near/far and fog hold the one sphere every loop can reach (fixed, nothing clipped at any phase), and the camera is framed on it once when parts first appear. Complex visuals and objects that bake copies into one mesh stay | Built | `motion-loop.ts`, `order-tower.ts`, `order-tower-ports.ts`, `applyLoop` in `common-animation.glsl.ts`; `_spec/order-tower.spec.ts`, `audio-motion-loop.spec.ts` |
| Motion loop: attract | The fourth loop kind, also in Cycle after Gravity: a simulation, not a closed form. A point moving on a closed Lissajous path through the scene pulls every part (accelerate, drag, speed cap), the parts pile in a packing shell around it (a deterministic shell radius per part, no pairwise collision), the pull lets go with an outward burst, a spring brings them home, and the display blends to exactly home over the last 20 % of the round. State: one RGBA32F ping-pong pair for all parts, one pass a frame, none unless Attract runs; needs float render targets (else Attract is Off). The loop's speed (0.5x-2x) also scales the pull. Chip Attract; preset Parts attract (not featured) | Built | `attract.ts`, `attract-sim.ts`, `attract.frag.ts`; `_spec/audio-attract.spec.ts`, `order-tower.spec.ts` |
| Motion loop: shape | The fifth loop kind, also in Cycle after Attract: the parts fly from home, at their real size and never mirrored (the translation only), to places in a shape facing the camera at the scene's centre, hold while the routes shake them, and fly home; a closed form of the phase (stagger 0.05; a part leaves at 0.15, holds 0.395-0.605 and is home at 0.85, so it is away and on its target as long as a tower part, Ludo 2026-12-03; every part is on its target over phases 0.42-0.58). The shape is a density raster sized from the parts' slot area (slot = bounding diameter x 1.15, as the tower's) and grown 15 % at a time until every copy fits; copies are placed densest first, no two slots overlapping (an exact distance transform per radius class, a hash within a class), and matched to their homes along a Hilbert curve (O(n log n)). Laid out at the round's start (2D cached per shape and scene); targets in one static texture. The camera is framed again when a round of Shape reaches past it. Chip Shape; preset Parts shape. Checked on 2TBV (360 parts) and Machinery of Life (15,036) | Built | `shape-targets.ts`, `order-tower.ts`, `shape-target-texture.ts`, `applyLoop`; `_spec/shape-loop.spec.ts`, `mol-geo/geometry/_spec/motion-loop-shape.spec.ts` |
| Shape: heart, star, smiley, face | Procedural, no download: heart and star with a dense rim (few parts draw the outline first), a smiley, a stylized face drawn as lines (no one's likeness) with light skin and a little relief | Built | `shape-targets.ts › rasterizeProcedural` |
| Shape: Mol*, AUTINLAB | Words in the browser's heavy sans-serif canvas font (skipped where there is no canvas) | Built | `shape-sources.ts › rasterizeTextInCanvas` |
| Shape from picture | A picture the user loads or drops becomes the shape: darkness x alpha, stretched to its contrast, fitted in 160 px, a little relief; kept in memory only, joins Cycle | Built (unit-tested; not run headless) | `shape-sources.ts › pictureDensity`, `pictureDensityFromFile` |

## 8. Who (narrowing a route)

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| Levels | All, Model, Entity, Instance, Chain; Residue and Atom for wiggle, illumination, spectrum; camera, opacity, clip, background, step, duck always the whole view | Tested | `maxScopeLevel` audio-routing.ts:277-282 |
| Pick from the viewer selection (◎) | The selection, else the focus | Built | audio-reactive-animation.ts:322-342 |
| Mesoscale parts (wip) | membrane / surface / interior / other groups and single parts; a group only whole | Built | audio-affect.ts, mesoscale-part.ts |
| Who per entry (wip) | From the Loaded Structures tree, give a route to that model or group | Built | `ui/cards/entries.tsx › EntryWhoPicker` |
| Narrowed routes are correct per visual | Each visual draws with its own ranges | Partial (read in code, not run) | `uAudioAffectRanges` is a `'material'` uniform (schema.ts:486); all visuals of one representation share one material id and material uniforms are re-sent only on a material switch (render-item.ts:242-250). Routes on a model or a mesoscale part (their own representations) are safe; an entity, chain or residue inside one representation can draw with the previous visual's ranges. Settled by checklist step 11 |
| More than 8 narrowed routes | Refused: the Who select disabled with a note (D3) | Tested (router, manager) / Built (UI) | `canNarrowRoute`, `setRouteAffect` returns false, `AudioRouter.update` drops a narrowed route with the slots full (never the global drive); `ui/cards/audio-routing.tsx › RouteAffectRow`, `entries.tsx › EntryWhoPicker`. `setRoutes` (every install: load, preset, Defaults, Add) widens narrowed routes past the 8th, in array order and counting disabled ones, to All, so a saved set or an old file with 9+ narrowed routes loads with 8; the router still drops a 9th if one is ever set around it |
| A non-contiguous selection | All its spans | Partial | one range per slot: the first span only |
| A chain or residue on an instance channel | That part moves | Partial | the whole instance moves |
| Who whose target is gone | Said, or dropped | Partial | falls back to the first loaded model (intended for the built-in sets) |

## 9. Presets and motion settings

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| Preset chips | The chips are the `chip` rows of the presets table of [motion-registry.md §4](motion-registry.md#4-presets), with their routes and origin (lane presets, 2026-11-28; each scored on nine clips and two synthetic stretches, with and without stems: `progress/2026-11-28-presets.md`): replace the routes, set the analysis and motion shapes, keep the user's sensitivities, threshold and axis order | Built | `catalog.ts › FeaturedPresetNames`, `app.tsx › applyAudioPreset` |
| Stem Drift's description | says what it does: not auto-picked (D14) | **Broken** (text) | it claims to be picked when separation goes on; `ui/cards/stem-separation.tsx › StemSeparationCard` does not |
| A route never moves nothing because its motion is off | `getPresetRoutes` makes no route on a motion its preset turns off (Ambient Pulse has no instance route); a route added, enabled or retargeted to a motion that is off turns that motion on, once (a gain, floor or curve edit never does); instanceWave needs no motion; loading a model or a song (`applyAudioPreset(name, 'keep')`) keeps the motion flags as they are, only a preset chip or startup applies the preset's | Built | `route-motions.ts`, wired in `app.tsx`; tests `route-motions.spec.ts`, `audio-reactive-presets.spec.ts` |
| Motion targets | Atom Wiggle, Instance Beats, Whole Object (Uniform / Spectral) | Built | `ui/cards/motion-targets.tsx › MotionTargetsCard` |
| Sensitivities | Beat threshold 0–2 (1.1), wiggle 0–16 (1), instance 0–200 (1), object 0–32 (1), axis amplitude 0–200 (15), LOD scale off | Partial | manager's beat threshold range is 0.5–4; the beat cycle no longer reads the threshold |

## 10. Symmetry axes and the beat cycle

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| Axis mode | On (default): Assembly or local X/Y/Z, Local or Global frame | Built | `ui/cards/axis-mode.tsx › AxisModeCard` |
| Fold order | Auto (highest) or N-fold from the structure's RCSB symmetry (2, 3, 5 for icosahedral) | Built | assembly-symmetry-axis.ts |
| Beat cycle | Step to the next enabled fold (and X/Y/Z if chosen) every N rises of the symmetry-axes drive (0.75 of its running peak, re-arm 0.3, ≥ 400 ms apart) | Built | `beat-cycle.ts › BeatCycle`, `app.tsx › updateAxisCycle` |
| Label "Cycle Every N Beats" | says it counts rises of the drive (D14) | Partial | counts rises of the drive, not detected beats |
| Several folds open at once (2, 3 and 5 each on its own band) | the viralbeat Phase 2 | Not planned (D11) | the shader holds one axis set per object |
| No symmetry (mesoscale, files) | Straight out from the virion middle, shared by all parts of one virion (wip) | Built | assembly-symmetry-axis.ts |

## 11. Song change

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| By title (ICY) | On a stream that sends `icy-metaint` with CORS, a new `StreamTitle` = a new song (the first is ignored), reported after the audio delay, when its song is heard (Ludo, 2026-12-01: it came 25 s early) | Built | song-change.ts `IcyTitleReader` |
| By sound | A gap (< 0.012 for 600 ms, then sound) or a shift of the band balance (6 s vs the 16 s before, ≥ 0.2 and ≥ 2.2 × the median shift), at most one per 75 s | Tested | song-change.ts:13-97 |
| New audio source | counts as a new song | Built | `app.tsx › onNewAudioSource` |
| Note | "<model>, on <reason>" | Built | `app.tsx › onSongChange` |
| Stream drops while reading titles | falls back to the sound | **Broken** | the reader dies silently and stays "active": no song change until the next source |
| A song change during a load | handled after it | Partial | dropped |

## 12. Visualizers and the session panel

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| Histogram | 20–56 bars, reflected | Built | `ui/visualizer-overlay.tsx › AudioVisualizerOverlay` (`barCount`) |
| Wave lines | One scrolling line per enabled route (~5 s), coloured by source, labelled Source → Target | Built | `ui/visualizer-overlay.tsx › AudioVisualizerOverlay` (`buildWavePath`, `RouteLineSamples`) |
| Radial ring | 12–28 mirrored spokes around the projected scene; drag to move, outer handle to scale (0.45–2.6) | Built | `ui/visualizer-overlay.tsx › AudioVisualizerOverlay` (`radialCount`). Not kept |
| Prominence radar | Share of each band; each band's prominence also a route source (D13); onset weight and temperature under it (D5) | Partial (source and controls not built) | `ui/cards/prominence.tsx › AudioProminenceReadout` |
| Session card | structure, audio, playing, preset, axis mode, tempo; in the drawer (the sidebar and its "✕" / "i" are gone) | Built | `ui/cards/session.tsx › SessionCard` |
| Legacy UI | Removed (Ludo, 2026-11-29): the HUD is the only layout; Axis Mode, Entries, Session in its drawer | Built | `ui/controls.tsx`, `ui/perform-hud.tsx` |
| Clear scene | Every structure and its downloads removed, Random off, mode restored, camera framed; the song goes on; disabled while a model loads | Tested (order, `clear-scene.spec.ts`), checked by hand in Chrome | `clear-scene.ts`, `app.tsx › clearScene`, `ui/perform-hud.tsx` |
| Heard-in bar | "Music in N s" while the status's `heardInMs` > 0 (boot, source change, seek or pause that drained the line) | Tested (manager), Built (HUD) | `audio-reactive-animation.ts › heardInMs`, `ui/perform-hud.tsx › HeardInBar` |

## 13. Persistence and sharing

| Feature | Expected behaviour | Status | Where |
| --- | --- | --- | --- |
| Saved routings | browser storage, files | Built | §6 |
| Share (2026-12-02) | The Share chip (HUD) and Copy link (Routing card) copy a URL `#p=<base64url of deflate-raw JSON>` (never the query; the fragment stays in the bar, no hashchange: a pasted link opens by reload) holding the base preset and only what differs from it (analysis, animation, loop, routes), plus the PDB ID or mesoscale example and the audio stream URL when they are public; a local file or local audio is left out with a note. Opening a link replaces the startup preset, model and audio, with a toast; a cut or newer-version link says so and the app opens on its defaults. No camera, no stem model or sync | Built | `share-link.ts`, `ui/share-copy.ts`, `ui/share-link.tsx`, `_spec/share-link.spec.ts` |
| Preset gallery (2026-12-03) | `gallery.html` beside the app (its own small bundle, no plugin): one card per preset (all of `AudioReactivePresetDefinitions`, the featured ones first) with a pre-recorded ~4 s loop (360x240 webm, 2TBV and Blob, the same clip of angine.mp3, stems off), its label and the first sentence of its description. A card is a link `index.html#p=<the preset on 2TBV>`; the loops play only while visible. **My presets**: Share's popover has Save to gallery (the fragment, in this browser's localStorage, at most 100); the page lists them with Delete. The HUD's Presets chip opens the Presets modal over the app (same cards, applied in place: the model and the song stay; `ui/preset-modal.tsx`, `share-link.ts › applyShareFragment`, `_spec/preset-modal.spec.ts`); the page stays as a standalone link target. Every preset is reachable this way (the HUD's select still lists the featured ones). `scripts/votr-gallery/record-presets.mjs` re-records (one browser per preset, in turn) | Built | `gallery/` (`cards.ts`, `store.ts`, `page.ts`), `share-codec.ts`, `ui/share-copy.ts › saveToGallery`, `scripts/votr-gallery/record-presets.mjs`, `_spec/preset-gallery.spec.ts` |
| Everything else kept (preset, sliders, representation, visualizers, ring, stem model) | starts fresh at each reload | Built (D6) | only routings persist |
| Record a dance | A Record button writes one WebM of the Mol\* canvas (no overlays) and the sound that is heard (D17; audio added Ludo, 2026-11-29); live capture, 10 min cap | **Built** (rec-live) | `recorder.ts`, `_spec/recorder.spec.ts`; the fast offline export is a later lane |

## 14. Known issues found on the way

- `window.__vorProbe` is kept, with the same global and shape (the app instance), set in `app.tsx › VirusOnTheRockApp.create`. It is read by `scripts/votr-sync/clicksync.mjs` and the local `data-local/tests/sync.mjs` and `keep.mjs`; no longer TEMP (Ludo, 2026-11-26).
- `app.tsx`, `audio-affect.ts` and `assembly-symmetry-axis.ts` import the untracked `audio-routing-inspired.ts` and
  `mesoscale-part.ts`: committing only the modified files breaks the build.
- Below 30 fps every envelope and release slows against real time (the loop caps a frame at 33.3 ms); the camera
  channels use real time.
- The dev server serves the whole repo on every interface, with no Range requests (seeking, Safari).
- NaN on the overlay (`<text> y` / `<path> d` "NaN" from the route lines): a non-finite source stuck a route at NaN for
  good. Fixed in `AudioRouter.update` (a non-finite source or `dtMs` reads as 0; Tested, audio-routing.spec.ts) and in `StemSeparator` (a non-finite model energy is stored as 0; Tested, stem-separator.spec.ts).
- Plain Mol\* regressions with audio off: see [core-changes.md](core-changes.md#regressions-with-audio-off). Left as is (D12).

## 15. Testing it (for Ludo)

Start: `node ./scripts/build.mjs -a virus-on-the-rock`, open `http://localhost:1338/build/virus-on-the-rock/`. Do not
edit the code while testing (each rebuild reloads).

1. Startup: a random model in spacefill, Random on, the entry card shown; Le Son Parisien plays (or press Play
   Current). The sound is 25 s late and HTDemucs is on; nothing moves until the music is heard. The audio preset
   menu reads Viruspump, with its routes. Pick another preset while a mesoscale model loads: it stays.
2. Audio File: `examples/vitalic.mp3`. Routes unchanged (count them before and after).
3. Load `2plv`: it is added beside the startup model. Remove one in Loaded Structures.
4. Random On: a new virus at once; Audio File again: a new virus and the note "…on new audio source". Turn Random Off.
5. Mesoscale › SARS-CoV-2: Spacefill forced; Loaded Structures shows membrane and protein; give the drums route to the
   membrane with its Who ▸; the membrane alone moves. Remove the virion (Loaded Structures › Remove), then load
   `2tbv`: blob surface comes back.
6. Stem Separation › SCNet: status loading → warming → running. Audio Delay stays at 25 until the slider moves; set it
   to 0 and the sound is ~11 s late (that model's default). The stem meters go solid. Off.
7. Audio Routing: + Instance wave; Curve Log on a route; Save as "test"; Defaults; Saved… › test brings it back; Export,
   Import the file. Saved… › Sidechain Pump: the other routes dip on each kick.
8. Presets: Heartbeat, then Drums & Bass Burst: the routes are replaced each time.
9. Pause: the burst stops and the atoms come to rest within ~3 s (no floor). Play. Stop: no sound after it.
10. Visualizers: each toggle; drag the ring and its handle.
11. Who within one representation: on 2TBV alone, narrow the drums route to one chain (Who › Chain). Only that chain's
    instances should burst; if other chains move with it, the material-uniform leak (§8) is real.
12. The name: load `2tbv`; TBSV flies in letter by letter right of the capsid, holds about 8 s (4 bars at 120 bpm), and
    flies out to the top. Drop a file: its name (title or file name) does the same. Load during the flight: the old
    name is gone at once. Clear scene during the hold: the name goes too. Beside a capsid the camera never moves for the letters; drop a
    single-protein file (`examples/1crn.cif`): the camera frames the protein and its name once, no letter cut.
