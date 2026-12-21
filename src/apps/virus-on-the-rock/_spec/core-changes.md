# Virus on the Rock's changes outside the app

Every change the `virus-on-the-rock` branch makes outside `src/apps/virus-on-the-rock`, so they can be tested together
and as the record of what it touches. Ludo decided (2026-11-26) that nothing goes upstream and the audio-off
regressions are left as they are: the upstream tags below are for information only. A change that adds one adds an entry here.

- **Merge-base:** `5bd9cb1f3` (origin/master, "Merge pull request #1914 from giagitom/illumination-fix-artifacts").
  Branch tip when written: `b1cdfbb72`, plus the uncommitted work of 2026-11-26 (**wip**).
- **The file list:** `git diff --numstat $(git merge-base HEAD origin/master) -- src scripts package.json .gitignore
  ':!src/apps/virus-on-the-rock'`. Untracked files are not in it: `git status --short src`.
- **Upstream:** `candidate` = a general feature or fix master would want; `needs work` = generic but needs cleanup or a
  generic API first; `votr only` = app-specific; `fix first` = breaks plain Mol\* today.
- Wiggle and tumble (`uWiggle*`, `uTumble*`, the wiggle texture) are upstream's (procedural animation, merged in
  `169fceb80`); the entries below are what the branch adds on top.

## Regressions with audio off

These change plain Mol\* with no audio loaded and block any upstream move. Read in code against the merge-base (there,
`applyWiggle` and `applyTumble` used `uWiggleAmplitude` and `uTumbleAmplitude` directly), not run.

1. **Wiggle no longer animates from its param.** `applyWiggle` sets the amplitude to 0 unless
   `uAudioDriveWiggle + scopedDrive > 0` (glsl:183-186); only the wiggle-texture theme still moves.
2. **Tumble no longer animates from its param.** `hasNoise` needs a drive sum above 0 (glsl:228).
3. ~~**Redraw with nothing moving.**~~ Fixed in perf-overnight (2026-11-30): `scene.hasAnimation` counts only the
   wiggle texture, and the audio redraw tracker draws while a motion drive is up.
4. **Every plugin pays.** `context.ts` builds `AudioReactiveAnimationManager` for every plugin; the loop runs
   `syncStructureAssemblyAxes`, `syncAudioAffect` and `setAudioFrame` each tick, audio or not.
5. **Larger programs.** Every mesh, spheres, cylinders, lines and points program, in every variant, carries the audio
   uniforms (~56 vec4 of arrays, ~60 scalars) and one more varying.

Fix: when no drive is routed to a channel, fall back to the param's amplitude as upstream did; skip the syncs when the
manager has no audio and no Who.

## Summary

| Area | Files | Lines (+/−) | Upstream |
| --- | --- | --- | --- |
| Shaders and renderer | `mol-gl/` (schema, renderer, scene, 11 shader files) | +564 / −44 | fix first, then needs work |
| Animation params | `mol-geo/geometry/animation.ts` | +220 / −2 | needs work |
| Canvas | `mol-canvas3d/canvas3d.ts` | +14 / −1 | needs work |
| Loop and context | `mol-plugin/animation-loop.ts`, `context.ts` | +86 / −3 | fix first |
| Audio managers | `mol-plugin-state/manager/audio-*.ts`, `audio-stems/` | +2,705 (+486 tests) | needs work (analysis), votr only (routing) |
| Helpers | `assembly-symmetry-axis.ts`, `audio-affect.ts`, `audio-reactive-presets.ts`, untracked `audio-routing-inspired.ts`, `mesoscale-part.ts` | +1,431 + 257 | votr only / needs work |
| Representations | `audio-affect-binding.ts`, `units-visual.ts`, `complex-visual.ts` | +35 / −2 | votr only |
| UI | `mol-plugin-ui/controls/audio-reactive.tsx`, `audio-prominence-radar.tsx`, `structure/procedural-animation.tsx` | +274 | needs work |
| Mesoscale Explorer | `apps/mesoscale-explorer/ui/states.tsx` | +51 | votr only |
| Build | `scripts/build.mjs`, `package.json` (onnxruntime-web 1.31.1), `.gitignore` (`models/`) | +166 / −8 | votr only |
| Trivial | `camera-spin.ts` (trailing newline) | | drop |

## graphics (`mol-gl`, `mol-geo`, `mol-canvas3d`)

- **Global audio uniforms** (`schema.ts` GlobalUniformSchema, `renderer.ts` `setAudioFrame`): bands, amplitude, beat,
  stems, 7 drives, glow, hue, scope count/kind/drive [8]. `updateIfChanged`, forced redraw while the wave or a scope is
  driven. *needs work*: replace `AudioReactiveFrame` in the renderer and Canvas3D interfaces by a generic "external
  drives" API; stem, mix and dominant-frequency uniforms are unused.
- **Forced redraw of an audio frame** (`canvas3d.ts` `setAudioFrame`, new `audio-redraw.ts` `AudioRedrawTracker`,
  spec `mol-canvas3d/_spec/audio-redraw.spec.ts`; redraw-and-axes-cache, 2026-11-27): the tracker keeps the previous
  frame (preallocated, nothing allocated per frame). Illumination and hue (global, and narrowed kinds 8, 9) render on
  change only, since their shader terms have no time term (a held value does not render); the instance wave and
  narrowed motion kinds render while above 0 and once more on the drop to 0 (they use `uTime`). Before, illumination
  and hue forced no render at all. VotR presets mask the difference through `hasAnimation`. Commits `canvas3d: ...`,
  no app hunks. *votr only*.
- **Material animation uniforms** (`AnimationSchema`): motion toggles, object transform, axis set (`uAudioAssemblyAxes`
  v3[32], count, centre), `uAudioWaveRadial` (wip), Who ranges v4[8]. *needs work*: the Who ranges differ per visual but
  are uploaded per material (render-item.ts:242-250; all visuals of a representation share one material id), so they
  can leak from one visual to the next. `uAudioAffectCount/Instances` and the `audio*Source/Strength/Floor`,
  `tumbleTranslationMode` uniforms are dead but uploaded and shown.
- **`applyTumble`** (common-animation.glsl.ts:218-325): five instance channels summed: random (fbm), along an axis,
  along the normal, nearest symmetry axis (≤ 32, outward), position wave (radial on surface parts, wip). *candidate*
  for the axis, normal and symmetry burst once behind the toggles; *needs work* for the culling (static bounding
  spheres).
- **`applyObjectTransform`**: rotation and drift, Spectral scaling. *needs work*: pivots on each instance's own centre.
- **`applyWiggle`** with drives and Who: see the regressions.
- **Glow and hue** (`apply-light-color.glsl.ts`, `assign-color-varying`, `color-*-params`, `common-frag-params`,
  `direct-volume.frag`): emissive boost, hue rotation per 20 Å cell, per-vertex Who through `vAudioLight`. *needs work*:
  glow uncapped, missing in tracing and bloom variants, hue cells fixed in world space.
- **`camera.ts` `clipSphere`** (motion loop, 2026-12-01; own commit): a fixed sphere (xyz, radius; radius 0 = none) that `updateClip`
  keeps inside the clipping radius, the far plane and the fog: `radius` and `radiusMax` are raised to `|target - center| + radius`.
  The VotR app sets it once per layout to the sphere every loop can reach (scene, tower block, vortex, gravity floor), so
  near, far and fog depend on the camera only, never on the loop's phase, and nothing is clipped at any phase. With a sphere set, near is at least `far x 1e-4` (a camera inside the sphere would get 0 and an uninvertible projection); close-up atoms nearer than that are clipped while a loop runs. *votr only*.
- **Motion loop** (order-tower rework, 2026-12-01; commits `core: the motion loop ...`, no app hunks; app side in
  `order-tower.ts`, `order-tower-ports.ts`, the Motion loop controls in `ui/cards/motion-targets.tsx`). A closed loop on
  every instance (tower, vortex, gravity) that the other routes distort; the first version (a mix to a scaled tower)
  was rejected by Ludo. Audio target `motionLoop` (was `order`; `parseAudioRouting` maps the old name). New
  `mol-geo/geometry/motion-loop.ts`: kinds, the constants (the GLSL is built from them), `MotionLoopSettings`,
  `MotionLoopClock` (its own clock, always on, the drive sets the speed 0.5x-2x with smoothing, Cycle and kind changes at the wrap, tempo-locked period; O(1), no allocation). The core default is Off; the app turns it on.
  `AudioReactiveAnimationManager`: `state.motionLoop`, `setMotionLoop`, `stepMotionLoop(t)` (called by `animation-loop.ts`
  after the routes), `orderBasis`. No per-instance attribute: the shader computes the tower slot from `aInstance` and
  two per-object vec4 uniforms (`uOrderLayout` = columns, pitch, first row's y; `uOrderPivot` = the pivot in the part's
  own space, the rank of its shelf's first copy), *not* `'material'` (the objects of one representation share a material
  id). Global uniforms `uOrderDrive` (the amplitude), `uLoopPhase`, `uLoopKind`, `uLoopCenter` (scene centre, radius),
  `uOrderOrigin`/`Right`/`Up` (`schema.ts`; `renderer.ts` takes them from `AudioReactiveFrame` `driveOrder`, `loopPhase`,
  `loopKind`, `order: OrderBasis`). `applyLoop` in `common-animation.glsl.ts` runs last in `applyTransformAnimation`,
  from the *home* transform and added to what tumble, symmetry axes and the object motion produced (a part is never
  scaled; `orderScale` in `spheres.vert` and `cylinders.vert` is gone). Under `LoopRest` (0.001) or with no layout the
  transform is returned as it is: one uniform branch. Text, images and volumes do not call `applyTransformAnimation` and
  stay put (points and lines do and move).
  **Culling (D18, first part):** while the amplitude is over rest, `renderer.ts renderObject` does not frustum-cull,
  hi-Z-cull or instance-grid-cull an object that has a layout (the grid is culled with a frustum that contains
  everything and no occluder, so every cell is drawn; object and cell LOD distances stay at the home position). The
  scene's bounding sphere is not grown (that would reset the camera and change `lodMotionScale`); the camera's near/far
  come from `Camera.clipSphere` (above). `spheres.vert` takes the instance-LOD fade's distance from the home position while the
  loop is out. `audio-redraw.ts` renders every frame while the amplitude is up (the loop has a time term; with the loop always
  on, a scene is never idle) and once when it falls to rest. The presets Parts tower, vortex, gravity and cycle carry a
  `loop` (kind) that `applyAudioPreset` sets on `replace`. *votr only*.
- **Motion toggles** (`atomWiggleEnabled`, `instanceTumbleEnabled`) and their `scene.ts` guards. *candidate*.
- **Dead GLSL**: `getAudioSource`, `getSoftAudioDrive`, `hasResolvedAssemblyTumbleAxis`, `getAssemblyAxisDrive`.
- **Duplicate constant**: `AnimationAssemblyAxisMaxCount` and `AudioReactiveAssemblyAxisMaxCount` (both 32).

## plugin

- **`animation-loop.ts`**: the per-frame audio steps (§3 of architecture.md); steps the motion loop's clock and passes `driveOrder` (its amplitude), `loopPhase`, `loopKind` and the manager's `orderBasis`; `IlluminationGlow` 0.35, `HueTurnPerDrive`
  0.25; LOD motion scale (uncapped). *fix first*: imports the audio managers into the loop.
- **`context.ts`**: `managers.audioReactive`. *fix first*: make it opt-in (a behavior or the app).

## plugin-state

- **`audio-reactor.ts`**, **`audio-prominence.ts`** (tested): bands, flux beat, prominence. *candidate* as a small
  analysis module; the resampler needs an anti-alias filter. Analysis reads the newest `inputSampleCount` samples of
  the analyser buffer (heard-frame, 2026-11-27; it read the oldest, ~78 ms late for ambient-pulse at 48 kHz; the two
  ambient-pulse goldens moved, on purpose). `getAudioReactorInputSampleCount` and `getEffectiveAudioReactorSampleRate`
  take a `Pick` of the two fields they read, so the manager computes the lookahead's lead from its param values
  (lookahead-sync, 2026-11-27; no behaviour change).
- **`audio-presented-frame.ts`** (new, heard-frame, 2026-11-27, tested): `AudioPresentedFrame`, a ring of the last 256
  ticks of audio state read at what is heard (`currentTime − outputLatency`), allocated once; at a stamp boundary one
  entry per frame, one behind the read rule, elsewhere the rule (heard-phase, 2026-11-27: the hysteresis applies only
  when the read time is within min(5 ms, max(3 ms, half an interval)) of the newer stamp, so a late tick no longer leaves a lasting
  frame of lag; never ahead of the rule, the newest entry never held back); each entry carries `playing`; the
  `AudioOutputClock` port and its `webAudioOutputClock` adapter; `atRest` (every presented drive and route value 0,
  set in `present`; sound-stops gate fix step). *votr only*.
- **`audio-reactive-animation.ts`**: the manager. `setRouteAffect` and `pickRouteAffect` return false when refused (a 9th
  narrowed route, D3). A read-only `routeValues` getter (next to `frame`, `stems` and `drives`) lets the offline pipeline
  spec (`manager/_spec/audio-pipeline.spec.ts`, which drives the real `tick`) read each frame's route values (measure,
  2026-11-27; no behaviour change). The test fakes set two private fields (`audioContext`, `analyser`) through one
  documented cast in `_spec/audio-pipeline-helper.ts`. The getters, `tick`'s return and the status read the presented
  frame (what is heard; the same objects every frame, no spread or new Map per status emission); the constructor takes
  `AudioReactivePorts` (`createContext`, `outputClock`) with browser defaults; the status adds `heardPlaying` (playing as
  heard, for the beat cycle and the song detector; `playing` stays live for the transport) and documents its presented
  objects as shared, `Readonly` (heard-frame, 2026-11-27). When the sound stops (sound-stops, 2026-11-27, D2): a private
  `heardUntil` (playing, or the stem delay line still draining after a pause or the end of the file); `tick` reads the
  clock once at its top, reads the analyser and samples the stems while heard, else the silent analysis, and passes
  `heard` to the router; `silenceWhilePlaying` counts only while playing; stop, a new source and `clear` flush the delay
  line (a private `flushDelayLine`, the separator's tap kept); `clear` resets the router, stems and band drums peak; the
  ring's `playing` is heard, so `heardPlaying` follows the tail too. Gate fix step: the tail is timed from the stop (`stoppedAt`, set by
  the element's pause / ended listener or the first tick not playing) + the delay now; a (re)start with an empty line
  is not heard for D (`primedUntil`); the status emits on the presented drives coming to rest (`emittedAtRest`). *needs work*: a source removed without `clear` still
  skips `router.update` (drives freeze); `stemModel` description says WebGPU only. Lookahead (lookahead-sync,
  2026-11-27): params `lookahead` (off by default) and `lookaheadTrimMs` (category Sync, with `stemDelaySeconds`, which
  now shows with lookahead on too); `getAudioDelaySeconds` replaces `getStemDelaySeconds` (with no model and lookahead
  on: the slider or `LookaheadDelaySeconds` 0.25 s); `getAnalysisLeadSeconds` (½ the reactor's input window + band
  attack + trim, within [0, D]); `StemTimelineLeadS` (30 ms) became per model in the gate's fix step:
  `StemModelInfo.timelineLeadSeconds` (`stem-models.ts`), `getStemTimelineLeadSeconds`, and a hidden param
  `stemTimelineLeadMs` (`PD.Value<number | null>`, null: the model's) for clicksync `--stem-lead`. Gate fix step also:
  a heard-delay change while playing flushes both lines (the next tick primes); a flush takes its delays from the params;
  the stems are sampled one delay back by the node's delay; the analysis guard is a plain `> 1e-5`. The graph gains a parallel
  analysis branch (private `analysisDelayNode` at D − lead → analyser → `analysisSink`, a gain 0 to the destination);
  the heard delay goes straight to the destination; `flushDelayLine` replaces both delay nodes, `dispose` disconnects
  both and the sink. `tick`: a private `heardAt(playing, offsetS)`; heard at now (router, ring), analysed at now + lead
  (analyser read, blocked count), stems sampled at t − D + max(0, lead − 30 ms) when heard that far ahead. Lookahead
  off: every trace bit-identical.
- **Flux onset and percussive / harmonic level (flux-hpss, 2026-11-29)**: `mol-plugin-state/manager/audio-flux-hpss.ts` (new: a max-filtered log-spectral flux, SuperFlux, and a median-filter percussive / harmonic split, FitzGerald, on a log filterbank, all buffers preallocated), `audio-reactor.ts` (calls it; `onsetFlux`, `percussive`, `harmonic` on the frame and its `raw`), `audio-presented-frame.ts` (three more scalars per ring entry), `audio-reactive-animation.ts` (`areFramesClose` compares them), `audio-routing.ts` (sources `onsetFlux`, `percussive`, `harmonic`, appended; not stem sources). Additions: no existing source or golden moves. No preset changes (Soft Focus tried on `harmonic` and reverted; Burst tried on `onsetFlux`, 12 tests move, not committed: see the progress file). Tests `_spec/audio-flux-hpss.spec.ts`, `_spec/audio-reactor-cost.bench.ts` (a node script, its command in the header). *votr only* (routing).
- **Preset scorer (presets, 2026-11-28; test and tooling only)**: `mol-plugin-state/manager/_spec/preset-score.ts`, `preset-score-clips.ts`, `preset-score.spec.ts`: a preset's routes over a clip through the real `tick`, per-target saturated / pinned / dead / hit numbers; the clip table runs only with `PRESET_SCORE=1` and local clips (never committed). Commit of its own, no app hunks.
- **`heardInMs` on `AudioReactiveStatus` (clear-scene-hud, 2026-11-29)**: `mol-plugin-state/manager/audio-reactive-animation.ts`: the ms until the delay line starts handing over sound (0 when heard or with no delay), rounded up to 100 ms and emitted only on change, for the HUD's "Music in N s" bar (the bar was a timer started by the source buttons). The priming of the delay line (`primedUntil`) now waits for the element to have data (`primingHeld`, readyState below HAVE_FUTURE_DATA), so a stream that buffers does not count down in silence (and does not trip `analysisBlocked`). A pause suspends the context and freezes the line, so a resume after a pause reads 0 or the time left; the bar returns after a seek, a source change or a replay. One number compared per tick, no allocation. Commit of its own, no app hunks. *votr only* (audio).
- **Measuring stick (measure, 2026-11-27; test and tooling only)**: `mol-plugin-state/manager/_spec/audio-pipeline-helper.ts` and
  `audio-pipeline.spec.ts` (offline pipeline, golden traces, drives the real `tick`), and `scripts/votr-sync/clicksync.mjs`
  (browser sync test with a generated click track, `--port` required). sound-stops (2026-11-27): the fake analyser reads
  what came into the graph in wall time, one stem delay back; options `stemDelayS` (a fake delay node and a stub
  separator), `endedAtS` and `stalled` (ranges with no tick); the fake element's `pause()`, `removeAttribute()`,
  `load()` work and it fires pause / ended to the manager's listeners (D = 0, no pause:
  bit-identical traces). lookahead-sync (2026-11-27): the fake analyser reads, at each read, the analysis delay the
  manager set on a fake `analysisDelayNode` (the heard delay until set); options `lookahead`, `lookaheadTrimMs` (the
  fake delay nodes then come without a model too) and `stemSample` (what the stub separator's sample returns); the
  trace adds `analysed` and `stemResets`; existing traces unchanged. `audio-reactive-ports.spec.ts`: the wiring log
  is the new graph (both delay lines flushed). `clicksync.mjs`: `--delay`, `--lookahead [--trim]`, `--stems`, kick
  windows on the heard column, heard = media − D − output lag.
- **`audio-tempo.ts`** (new, tempo-bar, 2026-11-29; tested: `audio-tempo.spec.ts`, `audio-tempo-pipeline.spec.ts`): the tempo tracker (10 ms bins by the audio clock, autocorrelation over 70–180 BPM, a phase locked loop, a bar count; nothing allocated per frame). `audio-routing.ts`: four sources appended (`beatLfo1`, `beatLfo2`, `beatLfo4`, `barPhase`) read from a `TempoValues` the router takes as a last optional argument (default `NoTempo`: every existing route reads as before). `audio-reactive-animation.ts`: the manager owns a `TempoTracker`, feeds it the raw beat each tick, resets it with the reactor, hands its values to the router, and the status carries them (`tempo`; `tempoValues` getter). `audio-reactive-presets.ts`: Heartbeat gains a `beatLfo1` wiggle route, Phrase Tour's description follows the bar-counted step. Own commits, the app's hunks in others. *votr only*.
- **`audio-routing.ts`** (tested; curve, duck, `songLoudness`, background, camera step wip). *votr only* as is (its CPU
  targets exist only in the app); the router core is generic. A non-finite source or `dtMs` reads as 0 in
  `AudioRouter.update` (router-nan-guard, 2026-11-26; commit `audio routing: a non-finite source reads as 0…`). A
  narrowed route finds the 8 slots full and adds nothing, never the global drive; `canNarrowRoute(routes, id)` (narrowed-slots,
  2026-11-27, D3). `AudioRouter.update(…, heard = true)`: not heard, the target is 0 (no floor) and a released value below
  `AudioRestCutoff` (1e-3, exported, Ludo to confirm) is 0 (sound-stops, 2026-11-27; the default keeps every caller).
  Stem events (stem-events, 2026-11-27): sources `stemKick`, `stemSnare`, `stemBassNote` (`StemEventValues`,
  `NoStemEvents`, `isStemEventSource`; Hits reads them as Level); route fields `threshold` (Hit threshold, 0–0.95) and
  `standIn` (rests while events are live), both optional in `createAudioRoute` and in saved routes (0, false);
  `update(…, heard, events = NoStemEvents)`; `getDefaultAudioRoutes` makes today's drums and bass routes stand-ins and
  adds `stemKick` Level 6.5/120 and `stemBassNote` Level 3/120 on symAxis. `audio-routing-inspired.ts` writes the two
  fields. `audio-reactive-animation.ts` reads the separator's events at t − D while heard and hands them to the router.
  Pause (stem-events round 2): the element's pause event (not the end of the file) suspends the AudioContext and a play
  resumes it (`frozen`: no tail, no priming), so a pause is heard at once; the end of the file keeps its tail.
  A seek flushes the line (the `seeking` event). The stem status gains `lostMs`; `describeStemStatus` moved to `ui/cards/stem-status.ts`.
- **The worker as a stream buffer** (stem-live, 2026-11-28): `stem-worker-core.ts` keeps a ring of the captured audio bounded
  by the heard delay (new request `{ type: 'delay', seconds }`, additive, sent by `StemSeparator.setDelay` from the manager at
  creation and on a delay change before the reset; re-sent after each load) and runs the oldest audio first; times derive from
  the absolute sample index; `StemRunner.run` gains an optional fifth argument `hurry` (HTDemucs skips its pauses to the renderer
  while behind); `createWarmStemRunner` (stem-models.ts) runs a model once on silence, used by `stem-worker.ts`. No change to the
  response messages. `scripts/votr-sync/livesync.mjs` (new, outside the app folder): the instrument that finds every stretch with no kick. Spec `stem-worker-core.spec.ts` ("the stream buffer"), `htdemucs-yield.spec.ts`, `stem-separator.spec.ts`.
- **Listening to the stems** (stem-listen, 2026-11-28): additive. Protocol `{ type: 'listen', on }` and the `listen`
  field of the `stems` response; `StemRunner.run(…, allStems)` (other and vocals audio too); `audio-stems/stem-player.ts`;
  the manager's mix gain (delay → gain → destination in `ensureAnalyser` and `flushDelayLine`), `state.stemListen` and
  `setStemListen`; the separator's `setListening` and optional `player` argument.
- **Reacting only to what is heard** (heard-sync, 2026-11-28): additive. `audio-routing.ts`: `routeSourceStem` and `isRouteHeard`
  (the source-to-stem table, from the app's wave lines) and an optional last argument of `AudioRouter.update`, the stems heard on
  their own (undefined: the mix is heard; a route whose source is not heard releases and rests at 0); `StemPlayer.mutesMixAt(t)` and
  an optional `tap` node its gains also feed; the manager passes the listened stems to the router from the first chunk's heard
  time and fills the visualization arrays from a second, silent analyser on the gains while the mix is muted; the status gains
  `mixMuted` (read at heard time). No change with no speaker on. `scripts/votr-sync/heardsync.mjs` (new, outside the app folder): the
  instrument that measures the screen against the stem heard over several plays (offset, drift, steps). Specs `audio-routing.spec.ts`, `audio-heard-routes.spec.ts`, `audio-reactive-ports.spec.ts`, `stem-player.spec.ts`.
- **`audio-stems/`** (DSP tested): Spleeter, HTDemucs, SCNet runners, worker, separator. *votr only*; weights on
  Hugging Face `resolve/main` (not pinned). `StemSeparator.onWorkerMessage` stores a non-finite worker energy as 0 (a NaN
  in the model output stuck the running peaks and every stem level for good; router-nan-guard, 2026-11-26).
  HTDemucs yields to the renderer once every 3 pieces (`DemucsYieldEveryPieces`), not after each and not after the last: 9.6 s to 6.8 s a run on WebGPU (stem-events round 2).
  `setModel` returns after the tap await when a newer request (a request counter) came meanwhile (Off during the load
  no longer posts `load` and turns the tap on), and a failed tap setup clears `tapLoading` so picking the model again
  after Off retries (stem-separator-edges, 2026-11-27). Stem study (2026-11-27,
  [progress](../progress/2026-11-27-stem-study.md)): the worker's logic is `stem-worker-core.ts` (`StemWorkerCore`, ports:
  post, prepare, createRunner, now; spec `stem-worker-core.spec.ts`), `stem-worker.ts` only wires onnxruntime-web and the
  messages; a model switch or Off waits for the run in flight before it disposes the old runner (releasing a running
  model's sessions broke the wasm runtime: `RuntimeError: null function`, once `memory access out of bounds` until a
  reload), and a run's error is posted under its own model only if no load or Off came since. HTDemucs' stem energy
  (`demucsStemEnergies`) is the energy of the stem's audio: the frequency branch inverted as demucs' `_ispec`, plus the
  time branch, Hann-4096 frames normalized by the window weight inside the segment (the newest frames are kept), hop
  units (it summed the branches' energies: quiet passages read 15–17 dB loud; spec `demucs-energy.spec.ts`); `dsp.ts`
  gains `fftOf` and `inverseRealFftInPlace`; ≈ 0.5 s of worker CPU per 5 s chunk. Stem events (stem-events,
  2026-11-27): `stem-events.ts` (new, pure: the study's reference detector, spec `stem-events.spec.ts` against a
  Python-generated fixture `stem-events-fixture.py/.json`); every runner returns its drums and bass as mono audio in
  `StemRunResult.audio` (`run(left, right, audioFrom?)`; HTDemucs from `demucsStemEnergies(…, mono)`, Spleeter
  `spleeterStemAudio`, SCNet `scnetStemAudio`, both through `dsp.ts`'s new `OverlapAddInverse`; spec
  `stem-audio.spec.ts`); the worker core keeps a sample counter, runs the detector after each run and posts `events`
  (`StemWorkerEvents` in the protocol); `StemSeparator` keeps per-kind rings in time order, `sampleEvents` / `skipEvents`, live from the coverage's start to 0.5 s
past its end once live; an epoch sent with load and reset and echoed on `'stems'` drops a run posted before a clear
(gate fixes, stem-events). Worker
  CPU added per run: ~0.2 s (HTDemucs, 5 s), ~0.18 s (Spleeter, 2 s), ~0.31 s (SCNet, 6 s).
- **`assembly-symmetry-axis.ts`**: axes per structure from RCSB symmetry; mesoscale parts share a middle (wip). The
  per-structure cache stores the bare key (it stored `key:count` and compared the bare key, so it never hit: two
  provider reads per structure per sync, now one after the first; redraw-and-axes-cache, 2026-11-27, spec
  `mol-plugin-state/helpers/_spec/assembly-symmetry-axis.spec.ts`; commit of its own, no app hunks).
  *needs work*: imports `extensions/assembly-symmetry` from `mol-plugin-state`; header `@author OpenAI`.
- **`audio-affect.ts`**: Who resolution and packing; mesoscale owners (wip). *votr only*.
- **`audio-reactive-presets.ts`**: fifteen presets (lane presets, 2026-11-28: Heartbeat, Club Pump, Phrase Tour, Soft Focus, Spectral Garden added, each with its own routes and a provenance line; the other ten are unchanged, so every golden holds; the mesoscale explorer's and the procedural-animation panel's preset buttons list them too); Lpump and Viruspump added 2026-11-30 (Ludo's saved routings pump2 and MyRouting as `LpumpRouteDrafts` and `ViruspumpRouteDrafts`, Burst analysis and motions; the votr boot routes now read `LpumpRouteDrafts`); `getPresetRoutes` makes no route on a motion the preset turns off, and `MotionFlagOfTarget` names the motion switch a route target needs. *votr only*.
- **`audio-routing.ts`** (route-shaping, 2026-11-29; commits of their own, no app hunks): sources `dominantFrequency` (Pitch), `songLoudnessSoft`, `sectionRise`, `sectionFall` and the target `cameraStepEach`, appended at the list ends; `AudioRoute.attackMs` (default 0 = the old instant rise, saved and loaded); two averages and a heard-time counter in `RouteState`. Every existing source, route and golden reads as before. `audio-reactive-presets.ts`: `toRouteSource` maps the legacy `dominantFrequency` source to the new one; Phrase Tour, Soft Focus and Spectral Garden use the new sources. `audio-reactive-animation.ts`: `router.restartSections()` on a seek, a stop and a new source (the section averages are of what came before). `_spec/audio-pipeline-helper.ts`, `preset-score.ts`: the scorer reads the routes narrowed with Who (`trace.scoped`). *votr only*.
- **`audio-routing-inspired.ts`** (untracked, wip): six built-in route sets. *votr only*.
- **`mesoscale-part.ts`** (untracked, wip): membrane / surface / interior / other, the `mesoscale-base` tag. Imported by
  `app.tsx`, `audio-affect.ts`, `assembly-symmetry-axis.ts`: **must be committed with them**.

- **A route's source with no stem model** (no-stems-source, 2026-11-29; commits of their own, no app hunks): `audio-routing.ts`: `AudioRoute.noStemsSource` (optional, saved and loaded, left out when unset), `AudioRouter.update`'s last argument `stemModel` (default true: every existing caller reads as before), `RouteState.source`; Burst's drums route gets `noStemsSource: 'onsetFlux'`. `audio-reactive-animation.ts`: `hasStemModel()` (not off, not loading, warming or failed) passed to the router. `_spec/audio-pipeline.spec.ts`: four goldens re-recorded (burst kick, bass, song, drums-only kick: no model). *votr only*.

## repr

- **`audio-affect-binding.ts`**, `units-visual.ts:60`, `complex-visual.ts:58`: each visual's structure and group for
  Who. *votr only*; the binding is set once at creation and likely goes stale when a render object is reused (read in
  code, not run).

## ui

- **`audio-reactive.tsx`**, **`audio-prominence-radar.tsx`**, **`procedural-animation.tsx`**: the generic panel and
  radar. Their preset buttons set analysis and animation, never routes. *needs work*.

## apps/mesoscale-explorer

- **`states.tsx`**: preset buttons and the generic panel in Procedural Animation; membranes get no tumble. *votr
  only* (keep on this branch).

## build

- **`scripts/build.mjs`**: the app entry, `stem-worker.js`, ORT wasm copied to `ort/`; a custom server on 0.0.0.0
  serving the repo root (`no-store`, `/` rewritten to the app, no Range); the live-reload token. *votr only*; kept as is (decision 8).
  `examples/angine.mp3` (4.9 MB) copied to the app's `examples/` (the startup fallback, D9; lookahead-sync, 2026-11-27).
- **`package.json`**: `onnxruntime-web` 1.31.1. **`.gitignore`**: `models/`.

## perf-overnight (2026-11-30)

Each its own commit, no app hunks; measurements in [progress/2026-11-30-perf-review.md](../progress/2026-11-30-perf-review.md).

- **`mol-plugin-state/manager/audio-reactor.ts`**: `setParams` keeps the running analysis unless fft size, analysis
  rate or bands change. **`audio-reactive-animation.ts`**: `syncAnalyserConfig` keeps its buffers when the size holds.
  *votr only*.
- **`mol-canvas3d/audio-redraw.ts`**: the tracker draws while any global motion drive is above 1e-6 (and once on the
  drop); a drive under 1e-6 counts as rest. **`mol-gl/scene.ts`**: `calculateHasAnimation` keeps only the wiggle
  texture. *needs work* (fixes regression 3 above).
- **`mol-plugin-state/helpers/assembly-symmetry-axis.ts`**, **`audio-affect.ts`**: the per-frame syncs cache group
  middles, applied keys and resolved slots; no allocation in a steady frame. *votr only*.

## Open

- Commit `mesoscale-part.ts` and `audio-routing-inspired.ts` with the wip that imports them.

## clip-plane (2026-11-30)

- **`mol-gl/webgl/resources.ts`**: the program cache's delete callback receives the wrapped program, but the pending set held the unwrapped one, so a program destroyed before it finished compiling stayed pending, and `finalizePrograms` waited on it for every later frame: no frame was drawn again. The pending set now holds the wrapped program. Seen as 0 draws a second on Machinery of Life after a clip define changed, about 30 after the fix (headless Chromium, Metal); the GL jest suites are skipped here, so the evidence is that probe, not a red test. *Upstream bug as well* (same code in molstar master).

## theme-route (2026-11-30)

- **`mol-plugin-state/manager/audio-routing.ts`**: the target `colorTheme` ('Colors: theme (on events)'), appended at the
  list end, and its zero in `createZeroDrives`. Not a shader target and not scoped (no `AudioScopeKinds` entry, no slot):
  the app reads its drive on the CPU and changes the Mol\* colour theme on its rising edge. Routes saved before it load
  unchanged (test in `_spec/audio-routing.spec.ts`). Like `cameraStep` it is not ducked by a duck route (a ducked
  drive could miss the route's absolute edge; test in the same file). *votr only*.

## routes-night (2026-12-01)

- **`mol-plugin-state/helpers/audio-reactive-presets.ts`**: three presets, `tower-rise`, `section-palette` and `steady-hits`
  (names added to `AudioReactivePresetName`, entries after Spectral Garden). Route lists only, built from the features that
  exist (gain, floor, curve, threshold, attack, release, noStemsSource); the Burst analysis and motions. No router, shader
  or schema change; the presets use the targets `order` (order-tower) and `colorTheme` (theme-route). Test:
  `_spec/routes-night.spec.ts`. *votr only*.

## attract (2026-12-01)

Each its own commit, no app hunks; see [progress/2026-12-01-attract.md](../progress/2026-12-01-attract.md). *votr only*.

- **`mol-geo/geometry/motion-loop.ts`**: kind `attract` (shader id 4, fourth of Cycle), its constants, `round` on `MotionLoopClock`.
- **`mol-geo/geometry/animation.ts`, `mol-gl/renderable/schema.ts`, `shader/chunks/common-animation.glsl.ts`**: per-object `uAttractBase`, global `uAttractDim`, global texture `tAttractState` (a sampler in every renderable's schema, a 1x1 placeholder while off), the shader branch that adds the part's offset.
- **`mol-geo/geometry/attract.ts`, `mol-gl/attract-sim.ts`, `shader/attract.frag.ts`**: the reference step, the one-pass simulation over all parts (RGBA32F ping-pong, needs `colorBufferFloat`, else Attract is Off).
- **`mol-gl/renderer.ts`, `mol-canvas3d/canvas3d.ts`, `mol-plugin/animation-loop.ts`**: `setAttractState`, one `AttractSim.update` per render, frame fields `loopRound`, `loopSpeed`, `attractWanted`.
- **`mol-plugin-state/helpers/audio-reactive-presets.ts`**: Parts attract; Cycle description.

## stem-retry (2026-12-01)

- `StemSeparator.retry()` (`mol-plugin-state/manager/audio-stems/stem-separator.ts`): after a failed load, the same model and
  provider loaded again on a fresh worker (the old one terminated); nothing unless the last load failed.
  `AudioReactiveAnimationManager.retryStemModel()` calls it. Tests: `stem-separator.spec.ts` (retry after a failure, none otherwise).

## stem-cache (2026-12-01)

No app hunks; see [progress/2026-12-01-stem-cache.md](../progress/2026-12-01-stem-cache.md). *votr only*.

- **`mol-plugin-state/manager/audio-stems/stem-model-cache.ts`** (new): `loadModelBytes(url, ports, fresh?)` returns `{ bytes, cached }`: a weight
  file from Cache Storage (`votr-stem-models-v1`, key the full URL) or fetched, stored only when whole (good status, body read to its end);
  `fresh` skips the cache and fetches past the HTTP cache (`cache: 'reload'`). A cache that cannot open or write costs the cache, not the
  load. `clearStemModelCache(caches)` deletes it (no caller yet: the control belongs to the card in `app.tsx`).
- **`stem-models.ts`**: `StemRunnerContext.loadBytes`; the sessions and the HTDemucs manifest load through `fromFile`
  (`InferenceSession.create(Uint8Array)`), which fetches again once when cached bytes fail. `isPinnedStemModelUrl` (the cache rule: only URLs
  under a model's `remoteBaseUrl`). The three `remoteBaseUrl`s pinned to a revision SHA (the comment said "pinned", the URLs were `main`).
- **`stem-worker.ts`**: wires `loadBytes` to the worker's `caches` and `fetch`. Tests: `_spec/stem-model-cache.spec.ts`; `htdemucs-yield.spec.ts`
  passes `loadBytes` in place of a stubbed `fetch`.

## alphabet-name (2026-12-01)

Each its own commit, no app hunks; see [progress/2026-12-01-alphabet-name.md](../progress/2026-12-01-alphabet-name.md).

- **`mol-gl/renderable.ts`, `mol-gl/scene.ts`, `mol-canvas3d/canvas3d.ts`**: `RenderableState.excludeFromBounds`
  (optional): the visible scene's bounding sphere (what a camera reset frames, the loop's scene sphere) and the camera's
  automatic reset skip such a render object, so an overlay (the model's name) moves neither; the whole scene's sphere
  keeps it, so the camera's radiusMax (near and far) holds it. The auto reset's test on the renderables is the exported
  `renderablesNeedCameraReset`. Tests: `mol-gl/_spec/scene-bounds.spec.ts`, `mol-canvas3d/_spec/camera-auto-reset.spec.ts`.
  *needs work* (an upstream would want it on the representation state).
- **`mol-geo/geometry/animation.ts`, `mol-gl/renderable/schema.ts`, `shader/chunks/common-animation.glsl.ts`**:
  per-object `uFlyFrom`, `uFlyTo` (vec4: offset from the rest pose, departure on `uTime`), `uFlyLeg` (0: off, the
  default); `applyFly`, last in `applyTransformAnimation`: a flight to and from the rest pose, a closed form of the
  shaders' clock. Test: `mol-geo/geometry/_spec/fly.spec.ts`. *votr only*.
- **`mol-canvas3d/canvas3d.ts`**: `Canvas3D.time`, the shaders' clock (`uTime`, s) at the last tick (the plugin ticks
  on a clamped clock, so `didDraw`'s wall time is not it). *needs work*.
- **`mol-repr/visual.ts`**: `Visual.setTransform`'s bounding sphere is computed from `aTransform` (matrix included), as
  every geometry's update does; it used `transform`, which leaves the matrix out, so a representation moved with
  `setState({ transform })` was frustum-culled where it had been. Test: `mol-repr/_spec/visual-transform.spec.ts`.
  *Upstream bug as well* (the line predates `d49629a08`, which split the matrix from `transform`).
- **`scripts/build.mjs`**: `alphabet/protein-alphabet.json` (364 KB) copied next to the page. *votr only*.

## shape-loop (2026-12-02)

Each its own commit, no app hunks; see [progress/2026-12-02-shape-loop.md](../progress/2026-12-02-shape-loop.md). *votr only*.

- **`mol-geo/geometry/motion-loop.ts`**: kind `shape` (shader id 5, fifth of Cycle), `shapeLoopWanted`, `ShapeStagger` 0.15,
  `ShapeHoldIn` 0.25, `ShapeHoldOut` 0.8 (every rank holds together over `shapeHoldWindow()`, phases 0.348-0.696), `shapeShare`
  (the shader's ease, mirrored). Test: `mol-geo/geometry/_spec/motion-loop-shape.spec.ts`.
- **`mol-geo/geometry/animation.ts`, `mol-gl/renderable/schema.ts`, `shader/chunks/common-animation.glsl.ts`**: per-object
  `uShapeBase` (-1: stays home), global `uShapeDim`, global texture `tShapeTarget`; a branch before Attract's (`uLoopKind > 4.5`)
  that adds `(target - from) x ease` plus the tower's arc to the translation only (no rotation, no scale); `loopRank` split out of
  `loopProgress`.
- **`mol-gl/shape-target-texture.ts`** (new): `ShapeTargets` (version, data, count) and `ShapeTargetTexture`, a static RGBA32F
  texture uploaded when the version changes, no pass, freed when emptied.
- **`mol-gl/renderer.ts`, `mol-canvas3d/canvas3d.ts`, `mol-plugin/animation-loop.ts`,
  `mol-plugin-state/manager/audio-reactive-animation.ts`**: `setShapeTargets`, the frame's `shapeTargets`, the manager's
  `shapeTargets` (written by the app as `orderBasis` is), one `update` per render.
- **`mol-plugin-state/helpers/audio-reactive-presets.ts`**: Parts shape; Parts cycle's description.
- Tests adjusted: `audio-attract.spec.ts` (Attract is still the fourth of Cycle), `audio-motion-loop.spec.ts` (Cycle runs five).
- **2026-12-03, `motion-loop.ts` and `common-animation.glsl.ts`** (Ludo: Shape stayed longer than the other motions): `ShapeStagger` 0.05,
  new `ShapeLeave` 0.15 and `ShapeHome` 0.85, `ShapeHoldIn` 0.395, `ShapeHoldOut` 0.605: a Shape part is away 2/3 of the round and on its
  target 1/5, as a tower part; the shape is whole over phases 0.42-0.58. The shader's `smoothstep` bounds follow.

## Gallery lane (2026-12-03)

- **`scripts/build.mjs`** (own commit, no app hunks): an app item may have `pages` (more bundles built into its folder: an `entry`, a
  `filename`; its html and css come through `fileLoaderPlugin` as the app's do) and `entry` in `getPaths`; the dev server answers
  byte ranges (`206`) and knows `.webm` and `.jpg`, as a looping video seeks. Only the virus-on-the-rock item uses them: the
  gallery page, and `gallery/recordings/*` in its `copy`.
- **`scripts/votr-gallery/record-presets.mjs`** (new, outside the app folder): the instrument that records the gallery's loops
  (`gallery/recordings/`); one headless Chromium per preset, in turn. Spec `preset-gallery.spec.ts` (every preset has a recording).

## dev-server-safe (2026-12-03)

- **`scripts/build.mjs`** and new **`scripts/dev-server-path.mjs`** (outside the app folder; the dev server is this fork's,
  added in the VotR baseline `2bde070fde`): the request-to-file rule moved to its own module. A decoded path that resolves
  outside the repo is a 403 (`/..%2f..%2fetc%2fhosts` served `/etc/hosts`: the URL parser folds `..` but keeps `%2f`
  encoded); a malformed `%` escape or a NUL is a 400 (the throw left the request handler); the server listens on
  `127.0.0.1` unless `--host` (it listened on `0.0.0.0`, so any machine on the network could ask for those files).
  Without `--host` a request whose Host is not localhost / 127.0.0.1 / [::1] is a 403 (DNS rebinding); a file that fails
  to open is a 500 and the server keeps going (it was an unhandled stream error). Tests: `node --test
  scripts/dev-server-path.test.mjs` (12). *votr only* (upstream's `build.mjs` has no server).

## Rec lane (2026-12-03)

- **`mol-plugin-state/manager/audio-reactive-animation.ts`** (412696f939, own commit, no app hunks): the mix gain and the stem player connect to one output bus (a GainNode) that connects to `ctx.destination`; `recordStream()` returns the stream of one `MediaStreamAudioDestinationNode` tapped on that bus (made on first call, kept); what the speakers play is unchanged.
- Tests: `audio-record-tap.spec.ts` (new); `audio-reactive-ports.spec.ts` (its connection log now has the bus).

## version-label (2026-12-03)

- **`scripts/build.mjs`** (the fork's build script, outside the app folder): `__VOTR_COMMIT__`, the short commit of the build (`git rev-parse --short=10 HEAD`, '' without git), defined beside `__MOLSTAR_BUILD_TIMESTAMP__` for the apps; read by VotR's `version-label.ts`. *votr only*.

## stem-first-visit (2026-12-20)

- **`mol-plugin-state/manager/audio-stems/`** (8ca940bbb2, 8f07a06e2b, own commits, no app hunks):
  - `stem-models.ts`: `StemModelInfo.downloadBytes`, the bytes of the model's `files` at its pinned commit (HEAD
    Content-Length, 2026-12-20): HTDemucs 125,886,563 (21 pieces 125,881,245 and the manifest 5,318), Spleeter
    78,856,560, SCNet 12,900,277.
  - `stem-worker-protocol.ts`: `StemModelDownload` (files and bytes so far, of the model's files and `downloadBytes`;
    `cached` while every file came from the browser's cache) on the worker's `loading` status.
  - `stem-worker-core.ts`: the `createRunner` port takes `onFile`, called as each file lands; the core posts a
    `loading` status with the progress per file, counting from 0 for each base URL tried, nothing once the load was
    replaced. The loading message no longer names a base URL: "Loading HTDemucs" before the first file, then the
    files so far and where they came from. `stem-worker.ts` feeds `onFile` from `loadModelBytes`, a refetch of refused
    bytes (`fresh`) not counted again.
  - `stem-separator.ts`: `StemSeparatorStatus.download`, copied from the worker's status, cleared by a new load, Off,
    ready or an error; `setStatus` (its one write path) emits only when a field changes.
- Tests: `stem-model-cache.spec.ts` (each model's size against its description), `stem-worker-core.spec.ts` (the
  download's progress, 5), `stem-separator.spec.ts` (progress in the status and its reset; emitted on change only).
  *votr only*.

## stem-first-visit: the load retries (2026-12-20)

- **`mol-plugin-state/manager/audio-stems/stem-separator.ts`** (own commit, no app hunks): a load that fails before any runner
  was made (the worker's `error` status, or the worker's own error) is tried again by itself, twice, after about 2 s then 5 s
  (`StemRetryDelaysMs`, option `retryDelaysMs`). Meanwhile the status stays `loading` and its message says "retrying (1 of 2)";
  after the second retry (or for a failure after a runner was made: a run's) it is `error` as before, and `retry()` (the
  Retry badge) starts with a fresh count. One timer, cleared by any new request (Off, another model or provider, dispose),
  so a retry never runs twice or over a changed request. Why: on a first visit one "TypeError: Failed to fetch" cost the
  stems for the whole visit; a manual Retry always worked. Tests: `stem-separator.spec.ts` (retry, 9 cases). *votr only*.
- Same commit as the review fixes: **`stem-worker-core.ts`** starts a run as soon as the runner is made (`ready`), so the
  audio gathered during the download is separated without waiting for more (a song paused by the startup guard sends none);
  **`stem-separator.ts`** lets the failed worker go when it schedules a retry, so the error of a worker that then dies counts
  once. A retry restarts the fill (the new worker's window starts empty): the audio heard before it gets no stems. Tests:
  `stem-worker-core.spec.ts` (run at ready), `stem-separator.spec.ts` (one failure counts once, dispose in the wait).
