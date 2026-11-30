# Area A: per-frame JS of VotR (analysis, routing, presented frame, loop)

Read-only review, 2026-11-30, checkout `votr/perf-overnight`. No source file was edited. Scratch measurements live in the
session scratchpad (outside the repo), each a few lines that copy or import the real functions.

## Baseline (bench `src/mol-plugin-state/manager/_spec/audio-reactor-cost.bench.ts`)

Not a jest spec (the file header says so). Run:
`npx esbuild src/mol-plugin-state/manager/_spec/audio-reactor-cost.bench.ts --bundle --platform=node --outfile=/tmp/bench.js && node /tmp/bench.js`
It takes about 15 s. Settings: fft 1024 at 24 kHz, 48 kHz input, 7 x 20000 calls.

| run | median us/frame | min | max |
|---|---|---|---|
| 1 (machine loaded, load average 12-50) | 80.96 | 77.15 | 101.91 |
| 2 (quiet) | 35.47 | 35.24 | 36.79 |
| 3 (quiet) | 36.09 | 35.44 | 78.82 |

Use **35.8 us per `analyze()`** as the baseline; discard run 1 (other lanes were running). Always check `uptime` first.

Other measured numbers (same host, same signal, scratch scripts, `heapUsed` deltas with a gc before each run, so
allocation figures are +-15 %):

| piece | us/call | bytes/call |
|---|---|---|
| `AudioReactor.analyze` (whole) | 35.9 | ~5500 |
| of which `fftInPlace` 1024 (+ input fill) | 18.6 (52 %) | 0 |
| of which `AudioFluxHpss.update`, 56 bands, dt 16.7 / 8.3 / 4.17 ms | 5.7 / 8.7 / 20.2 | 0 |
| of which `AudioProminenceTracker.update` | 0.80 | 0 |
| `AudioRouter.update`, 6 default routes | 1.03 | ~970 |
| `AudioRouter.update`, 14 routes | 1.80 | ~2180 |
| `AudioPresentedFrame.push` + `present` | 1.6 | ~1500 |
| `writeSpectrumSamples` (1024 -> 56) | **8.0** | 0 |
| `writeWaveformSamples` (2048 -> 96) | 0.23 | 0 |
| `reactor.setParams` (cold) | ~410 | many typed arrays |

**Honest size of the whole thing.** The measured JS of the audio pipeline is about 36 + 1 + 1.6 + 8.3 = ~47 us per
frame plus the two native analyser reads (not measured, unverified) and the tempo burst: about 0.3 % of a 16.7 ms
frame. Allocation is ~8 KB per frame (~0.5 MB/s at 60 Hz): a scavenge of dead objects every few seconds, well under
1 ms each. So **the audio math is not what makes frames janky**; the biggest costs are the things the audio state
triggers (a canvas redraw, React renders, hierarchy walks, a reactor reset), listed first below. Gains from A5 to A11
are real but small in absolute terms; ranked by expected gain on a 60 fps frame budget.

## Known items: confirmed or not

- Per-frame allocations in `analyze` and `Router.update`: **confirmed**, sized in A8.
- Status object per emission (<= 30 Hz): **confirmed**, `audio-reactive-animation.ts:663-682`; 1 object, 13 fields. The
  object is cheap; its consumers are not (A4).
- Hierarchy syncs every frame: **confirmed**, A3.
- 33 ms cap: **confirmed**, A9.
- Axes cache never hits (`assembly-symmetry-axis.ts:~124`): **stale in this checkout.** Commit `0b8278fea3` ("the axes
  cache stores the bare key so it hits") fixed it, and `_spec/assembly-symmetry-axis.spec.ts:33` proves it
  (provider reads per sync: `[2, 1, 1, 1]`). What remains is per-frame work *around* the cache (A3).
- Released drive stuck at a denormal forcing redraws: **partly confirmed**, A10 (decays asymptotically, no snap while a
  route is active; `Redraw` tracker tests `> 0` on a double).

---

## Findings, ranked by expected gain

### A1 (jank / steady, possibly the largest) The canvas may draw every frame, paused or at rest, whenever a preset sets a motion amplitude

- `src/mol-canvas3d/canvas3d.ts:701-702`: `activeAnimation = renderer.props.enableAnimation && scene.hasAnimation`;
  `shouldRender = ... || activeAnimation` makes `render()` run the full draw pass on **every** `tick`.
- `src/mol-gl/scene.ts:328-348` (`calculateHasAnimation`): true if any visible primitive has
  `uWiggleAmplitude > 0` (with speed and frequency > 0), or `uTumbleAmplitude > 0`, or an enabled
  `uObjectTransformAmplitude > 0`. It does **not** look at the audio drives.
- The shipped presets set those amplitudes permanently: `audio-reactive-presets.ts:76,80,87` (wiggle 0.7, tumble 8,
  object 0.8), and the default preset is `drums-bass-burst` (`apps/virus-on-the-rock/catalog.ts:89`). Wiggle speed
  defaults 7, frequency 0.2 (`mol-geo/geometry/animation.ts:157,159`). So with a preset applied and the motion flag on,
  `hasAnimation` is true even when every drive is 0 and the music is paused.
- Cost per frame: one complete scene render (CPU command submission and GPU) instead of nothing. For a capsid with many
  instances this is orders of magnitude above everything else in this file.
- **Unverified at runtime**: I read the code only; nobody watched a browser. Verify first: log `scene.hasAnimation` and
  count `didDraw` over 120 ticks with the audio paused.
- Fix: `activeAnimation` should also require that the motion can move: when the amplitude is audio-gated (strength > 0
  and source not 'none', i.e. the shader multiplies by an audio value) require the matching drive or band to be
  non-zero (the `AudioRedrawTracker` already holds the drives; extend it to report "any motion drive > epsilon" and
  have canvas3d AND it with `scene.hasAnimation` for audio-gated primitives). Needs the shader's gating rules
  (`common-animation.glsl.ts`): area C's call.
- Proof: a `canvas3d` or `scene` spec with a fake primitive (`uTumbleAmplitude` 8, strength 1, drive 0): draws over 120
  ticks drops from 120 to 1; and one with the drive > 0 still draws every tick.
- Risk: moderate. A time-based (non-audio) wiggle must keep drawing; the gate must apply only to audio-gated motion.
  Also check the opposite worry while there: `driveSymAxis`, `driveInstanceRandom/Axis/Normal`, `driveWiggle`,
  `driveObject` are not watched by `AudioRedrawTracker` (it watches illumination, hue, wave, scopes only, see
  `audio-redraw.ts:35-36`); today `hasAnimation` hides that. Any fix of A1 must add them, or the motion freezes.

### A2 (jank) Any `setParams` resets the whole analysis and reallocates, even for an effect slider

- `audio-reactive-animation.ts:647-654`: `setParams` always calls `syncReactorParams` -> `AudioReactor.setParams`
  (`audio-reactor.ts:307-313`): new `AudioProminenceTracker`, `rebuildCaches()` (Hann window 1024 cos, bit-reverse
  table 1024 x 10 steps, 5 typed arrays, new `AudioFluxHpss` with 3 more arrays) and **`reset()`**, which zeroes
  `previousMagnitudes`, `beatFluxBaseline`, the prominence and HPSS history and every smoothed state.
  Then `syncAnalyserConfig` (`:627-645`) allocates 3 to 4 more `Float32Array`/`Uint8Array` of 1024-2048, then
  `syncStems`, then a **forced** status emission (`updateStatus(void 0, true)`).
- Callers on a hot path: `app.tsx:1116` (wiggle/tumble/object/axis scale sliders, one call per slider event),
  `:1120` (beat threshold), `:239` and `:254` (`assemblyAxisOrder` on every beat-cycle step).
- Measured: `setParams` ~410 us cold. After `setParams` with an identical value on a steady tone, the next frame reads
  `beatIntensity` 0.024 where it read 0.000 before (flux against a zero baseline and zero previous spectrum). On real
  music the spurious beat is bigger (flux is larger, baseline 0): a false beat pulse and a lost baseline each time.
  Dropping the baseline is also why a slider drag "pumps" the visuals.
- Fix: in the manager, compare the incoming keys with the reactor's keys and call `reactor.setParams` only if one
  changed (the 19 keys of `getReactorParams`); inside the reactor, rebuild caches and reset only when `fftSize`,
  `analysisSampleRate` or `bands` change; for the smoothing/beat/prominence scalars just assign
  `this.params` and call `prominence.setParams` (it exists, `audio-prominence.ts:132`). Same guard for
  `syncAnalyserConfig` (skip when `fftSize` and sample rate are unchanged) and for the forced `updateStatus`.
- Proof: a spec that runs 600 frames, calls `setParams({ wiggleEffectScale: 2 })`, and asserts the next frame equals
  the one a never-touched reactor gives (today it differs); plus a counter that `rebuildCaches` ran 0 times.
- Risk: low for output at steady params (the old behaviour is the bug); keep the reset for the real window changes.
  The beat-detection tests (`audio-pipeline.spec.ts`) must stay unchanged.

### A3 (steady, grows with scene size) Two hierarchy walks every frame, with allocations

`animation-loop.ts:62-63` runs `syncStructureAssemblyAxes` and `syncAudioAffect` on every frame, audio or not.

`assembly-symmetry-axis.ts:138-186`, per frame:
- `new Map` (`:144`); per structure of a group `Vec3.clone` x2 and a `{min,max}` (`:151`), `groupKey` (`:143`, for a
  mesoscale part it walks the state tree to the root and builds `{ref,label}`, called up to twice per structure);
  the template key `${symmetryId}:${order}` (`:122`), and `${entry.key}:${entry.count}:${waveRadial}` (`:169`);
  `getAssemblySymmetry` (2 provider lookups when there is no symmetry, `:26-31`).
- For a structure with **no symmetry axes** (a custom or mesoscale structure, the whole fallback at `:161-167`):
  `Vec3.add` and `Vec3.scale` (2 `Float32Array(3)`), a spread copy of `entry`, and
  `center.map(v => v.toFixed(1)).join(',')`. `center` is a `Float32Array`, so `.map` allocates another typed array
  and coerces the strings back to numbers: the key reads like `12.300000190734863`. It works as a key, by accident,
  and costs 5 to 7 allocations plus 3 `toFixed` strings per such structure per frame.
- Then components x representations x render objects, each with a `WeakMap.get` (`:177`).

`audio-affect.ts:429-463`, per frame: `scopes.map` and `resolved.map` (two arrays, empty when no route is narrowed),
and with `n` narrowed routes (<= 8): `resolveAudioAffect` + `canonicalAudioAffect` + **`JSON.stringify`** per scope per
frame (`:431-433`), then the same triple loop with `getAudioAffectBinding` + `WeakMap.get` (`:444-446`).

- Cost: not measured (needs a plugin); by count, O(structures x (1 + components x representations x render objects))
  per frame with ~10-20 short-lived objects per structure on the no-symmetry path. For one virus: tens of us at most.
  For a mesoscale scene (hundreds of structures): plausibly ~1 ms. **Unverified**, estimate only.
- Fix: a dirty token. Both functions only change anything when the hierarchy, the order, the scope list or a render
  object is rebuilt. Keep `hierarchy.current` (new object per change, `audio-affect.ts:75` already relies on it) plus
  `order` plus a rebuild counter and return when unchanged; for the scopes, recompute the key only when the routes
  array or `presented.scopes` content changed (cheap compare of kind, drive-free fields, `affect` identity). For the
  no-symmetry key, build it once per `(structure, box)`; a plain `${cx.toFixed(1)},...` of the three numbers, not
  `.map`.
- Need to detect a rebuilt render object without walking: subscribe to `plugin.state.data.events.changed` /
  the canvas3d `didDraw`-independent scene `commit` version, whichever the lane owner prefers (**unverified** which is
  cheapest in this Mol* version).
- Proof: extend `assembly-symmetry-axis.spec.ts` (counts provider reads: target 0 after the first sync with an
  unchanged token) and `audio-route-slots.spec.ts`; a mock with 500 structures and a `performance.now()` loop gives the
  before/after.
- Risk: a missed rebuild leaves new render objects without axes (visible bug). Mitigate: also run the walk on any
  `repr` change event and once every ~60 frames as a safety net.

### A4 (steady, main thread, outside the files named) The status emission feeds at least 9 React consumers

- `audio-reactive-animation.ts:656-683` emits at most every 32 ms (30 Hz at 60 fps; `:657`), a fresh object each time,
  so every `useBehavior` re-renders (React compares by identity).
- Subscribers found: `mol-plugin-ui/controls/audio-reactive.tsx:40`, `visualizer-overlay.tsx:107`,
  `perform-hud.tsx:112,118` (and one with `distinctUntilChanged`, `:87`), `cards/prominence.tsx:16`,
  `cards/session.tsx:45`, `cards/audio-routing.tsx:214,298`, `cards/stem-separation.tsx:46,70`, and `app.tsx:143`
  (`updateAxisCycle` + `feedSongDetector` on each emission, one Promise per emission).
- Cost: 30 x (renders of every mounted card) per second; the renders themselves are area D's, the trigger is here.
  **Unverified**: no React profile taken.
- Fix: keep the live-meter consumers on a stream of their own (the presented objects are already shared and mutated in
  place, so they only need a tick signal, not a new object), and give the cards that read only `loaded`,
  `heardPlaying`, `heardInMs`, `sourceLabel`, `stemStatus` a `distinctUntilChanged` selector (as `perform-hud.tsx:87`
  does) so they render on change only.
- Proof: React Profiler commit count per second with the audio playing, before and after.
- Risk: low; the in-place contract ("do not keep them to compare", `:92-96`) is documented.

### A5 (steady) `writeSpectrumSamples` costs 8 us per frame, a quarter of `analyze`

- `audio-reactive-animation.ts:283-305`, called at `:1123` (and `:1137` while a stem is listened to): per call
  112 `Math.pow(.., 1.75)` for bin edges that depend only on the two array lengths, 56 `Math.exp`, 56 `Math.sqrt`, and a
  `/ 255` per source byte (1024). Measured **8.0 us/call**.
- Fix: build once per `(source.length, target.length)` an `Int32Array` of start/end, and a 256-entry table of
  `(v / 255)^2`; the loop becomes table lookups and one `Math.exp` per bin (or a small table). Expected under 1.5 us.
  Output is bit-identical if the table holds the same `v / 255` squared (same expression).
- Also `writeWaveformSamples` (`:266-281`, 0.23 us): the 96 positions could be a table; not worth it.
- Proof: add a case to the bench file (it already times `analyze`) or a new bench; plus a spec that the output equals
  the old function on random bytes.
- Risk: none for the audio drives; the visualizer bars are the only reader.

### A6 (steady) The FFT and the passes around it

- `audio-reactor.ts:229-257` `fftInPlace`: radix-2 with a twiddle recurrence in the inner loop (`:246-250`: 4 mul + 2
  add per butterfly for the twiddle alone); 18.6 us of the 35.9 us measured.
- Fix options, all output-preserving to ~1e-6 (the recurrence drifts, a table is exact, so numbers move in the last
  digits; the beat specs have tolerances, **unverified** that none is exact-equal):
  1. precompute `cos/sin` per stage into a table in `rebuildCaches` (removes the recurrence): ~-4 us est.
  2. real-input FFT as a 512-point complex FFT plus a split pass: ~-8 us est.; the input is real (`imag` set to 0 at
     `:381`), so half of the work multiplies zeros.
- Passes that fuse: `computeRms` and `computePeak` (`:346-347`) are two passes over 2048 samples (one is enough);
  `analysisSamples` (`:351,361`) is an intermediate copy, then windowed into `real` (`:376-380`): fuse the decimation
  and the window into one loop and delete `analysisSamples` (the "vestigial intermediate array" pattern). When the ratio
  is an integer (`48000 / 24000 = 2`) the interpolation `t` is always 0: `samples[offset + i * ratio]`, no
  `Math.floor/min` per sample, same values (differs only for NaN/Inf inputs, which `analyze` does not guard anyway).
- Expected total: 36 -> ~22 us per frame.
- Proof: the bench (`analyze` median) and `audio-pipeline.spec.ts` / `audio-reactor` tests unchanged.
- Risk: the table/real-FFT variants move low-order bits; run the sync figures (`audio-pipeline.spec.ts`,
  `preset-score.spec.ts`) before and after. The loop fusion and the integer fast path are exact.

### A7 (steady, frame-rate dependent) HPSS medians cost O(n^2) in the history length

- `audio-flux-hpss.ts:128-136`, `:142-154`, `:157-166`: for each of 56 bands an insertion sort of the last `span` frames
  (span = 150 ms / frame time) and of 7 neighbours, each frame, with a modulo per element gather.
  Measured: 5.7 us at dt 16.7 ms, 8.7 us at 8.3 ms, **20.2 us at 4.17 ms** (240 Hz): the cost grows with refresh rate
  (span 9 -> 37 frames), exactly where the frame budget shrinks.
- Fix: keep each band's history as a sorted array and update incrementally (remove the leaving value, insert the new,
  O(span) memmove, median is the middle index); the frequency median over 7 neighbours stays a 7-sort (or a
  3-compare network). Output identical (same medians).
- Proof: `audio-flux-hpss.spec.ts` unchanged + a bench at dt 4.17.
- Risk: low; when `spanWanted` changes (frame rate change) the window length changes: rebuild the sorted arrays then.

### A8 (minor / GC) Per-frame allocations, measured

Per frame at 60 Hz: **analyze ~5.5 KB**, router ~1.0 KB (2.2 KB with 14 routes), ring ~1.5 KB, ~8 KB total, ~0.5 MB/s.
Sources (all by reading, sizes by measurement above):
- `audio-reactor.ts:394` `createZeroBandRecord` (an `Object.create(null)` dictionary object, 6 keys) per frame;
  `:470-472` and `:484-485` five `{ ...record }` spreads; `:463-490` two result objects (outer with 14 fields,
  `raw` with 12); `:397` six `[start, end]` tuples from `getFrequencyBinRange` (it depends only on sample rate and
  band edges: compute once per sample rate in `rebuildCaches`). Keyed stores of doubles with variable keys box a
  HeapNumber each (~16 B, measured on both `{}` and null-prototype objects), so the 18 stores into
  `state.frequencyBands/bandOnsets/bandProminence` (`:439-460`) and the 36 in the presented frame's
  `readScalarSet` (`audio-presented-frame.ts:102-118`, `Bands[b].key`) allocate too. That is probably why the ring
  measures ~1.5 KB although its header says nothing is allocated per frame (`:7`, `:123`); the exact split inside
  `push` was **not attributed** (unverified).
- `audio-routing.ts:313` and `:394`: `Object.keys(this.drives)` (a 19-element array) twice per frame; `:317`
  `new Set` for `duckSources` every frame; `:388` one `{kind, drive, affect}` per narrowed route per frame (<= 8);
  `:402-409` `new Set(routes.map(...))` only when `states.size > routes.length` (rare).
- `audio-reactive-animation.ts:152-159` `getBandStems` (the no-model path, called `:998`) a fresh 4-field object
  per frame; `animation-loop.ts:79-112` the 36-field `setAudioFrame` literal; `:57` an `async` call (one Promise even
  when the animation manager is stopped, `animation.ts:115-117`); `:130` the `{ xrFrame }` options object.
- Fix: preallocate one `AudioReactiveFrame` pair in the reactor and write in place (the manager already copies into
  the ring, so a reused frame is safe; `tick` returns `presented.frame`, not the reactor's), band records as
  `Float64Array(6)` indexed by band number (the keys are a fixed const list); a module-level `AudioRouteTargets` key
  array instead of `Object.keys`; a reused `Set` (`clear()`) and slot pool in the router; one reused literal in the
  loop.
- Proof: a bench that prints `heapUsed` delta per call (my scratch script does) and `--trace-gc` scavenge counts over
  60 s; target < 0.5 KB/frame total.
- Risk: the readers of `frame.frequencyBands[key]` (`getAudioRouteSourceValue`, `areFramesClose`, the UI) use string
  keys: keep a keyed view or convert the readers; `AudioReactiveFrame` is a public type (cards read it). Do this last.

### A9 (jank below 30 fps) The 33 ms cap slows every release

- `animation-loop.ts:19,129-130`: `properTimeT += Math.min(dt, 1000/30)` and `tick(properTimeT)`; the manager takes
  `dtMs = timeMs - lastTickMs` (`audio-reactive-animation.ts:1047`, itself capped at 100). At 20 fps (50 ms) the
  smoothing and route releases see 33 ms: they take 1.5 x as long in wall time; at 10 fps, 3 x. The audio clock
  keeps real time, so visuals lag the sound more the slower the frame (the presented ring corrects the *latency*,
  not this).
- Fix: feed the router and reactor smoothing the audio-clock step (`clockNow` is already read, `:1023-1033`, and
  `updateStems` already derives its frame estimate from it, `:965-977`), capped at 100 ms, instead of the loop's capped
  step. The HPSS lag/span use `dtMs` as a frame time estimate and must keep the capped value for stability.
- Proof: a router spec: release from 1 to 0.1 at releaseMs 300 with dt 50 ms must take 300 ms x ln(10), not 1.5 x.
- Risk: moderate: the sync figures were measured with the capped dt; at >= 30 fps `dt` is unchanged by definition, so
  the 60 fps results must not move. Run `audio-pipeline.spec.ts` before/after.

### A10 (minor, correctness of rest) Values decay asymptotically: no exact 0, denormals, endless `> 0` redraws

- `audio-routing.ts:369-372`: a route snaps to 0 below `AudioRestCutoff` (1e-3) **only when `!active`**. While the
  music plays and a route's target is 0 (floor 0, source quiet or a stem event that is not firing), `value` decays by
  `1 - exp(-dt/release)` forever: ~700 e-folds (about 90 s at 120 ms, 5 min at 400 ms) before it underflows, with a
  denormal stretch (~34 e-folds, up to ~4 s per route at 120 ms) before that. Denormal arithmetic is slow on x86 (up to
  ~100 cycles/op, unverified on this machine); only a handful of ops per frame, so small.
- Visible effect: `presented.atRest` (`audio-presented-frame.ts:273,302`) stays false, and `AudioRedrawTracker`
  (`audio-redraw.ts:36`: `frame.driveInstanceWave > 0`; `:35`: illumination/hue compared as doubles; `:46-49`
  scopes compared with `fround` then `drive > 0`) keeps forcing a draw every frame for as long as a value is a nonzero
  double (the scope branch is saved by `fround` below ~1e-45; the global ones are not). Illumination changes every
  frame while it decays, so it redraws although a change of 1e-9 is invisible.
- Same in the reactor: `applyAttackRelease` (`audio-reactor.ts:195-201`) decays ~27 smoothed values toward 0 with no
  floor; measured `bandProminence.subBass = 2.8e-27` after 600 frames of a steady tone, on its way down.
- Fix: in the router snap `value` to 0 when `target === 0 && value < 1e-6` regardless of `active` (1e-6 is 250 times
  under the 1e-3 the spec already accepts at rest, and below one 8-bit step by 4 orders); in the reactor return 0 when
  `target === 0 && previous < 1e-12`; in `AudioRedrawTracker` compare `Math.fround(x)` quantized to ~1e-4 for
  illumination/hue and use `> 1e-6` for the wave drive.
- Proof: router spec (value is exactly 0 within N frames of silence while heard) and tracker spec (a 1e-9 change does
  not render); count draws over 600 frames of a released drive.
- Risk: low in output (differences below 1e-6 of a drive of 0-40, below uniform float32 resolution). The spec's own
  rule "while sound plays a value is never snapped" (`:283-285`) needs Ludo's word for the 1e-6 variant (TODO 13
  is already open on the cutoff).

### A11 (minor, idle only) A full analysis of silence every frame while paused

- `audio-reactive-animation.ts:1107-1110`: when nothing is analysed (paused after the delay line drained, not
  started) `reactor.analyze(this.silenceData, ...)` runs the whole pipeline (FFT of zeros, 6 bands, HPSS, prominence):
  ~36 us per frame for a constant result.
- Fix: when `!analysed` and the reactor state is at rest (all smoothed values < 1e-6, after A10 exactly 0) return the
  cached empty frame without calling `analyze`; or reset the state once and skip.
- Proof: bench of `tick` paused: calls to `analyze` over 120 ticks drops to 0 after the decay.
- Risk: low; the first frames after a pause must still decay as today.

### A12 (minor, native) The browser analyser does its own FFT every frame for the bars only

- `audio-reactive-animation.ts:1112-1113`: `getFloatTimeDomainData` (copy of 2048) and `getByteFrequencyData` (a native
  FFT of 2048 + a log10 per bin + smoothing 0, `syncAnalyserConfig` `:635`) every analysed frame. The second result
  feeds only `visualization.spectrum` (`:1123`), i.e. the same spectrum the reactor just computed in JS (`magnitudes`).
  The cost of the native call is **not measured** (unverified; estimate 20-60 us).
- Fix: either (a) skip the call when no visualizer is mounted (a flag set by the overlay), or (b) derive the 56 bars
  from the reactor's `magnitudes` (changes the look of the bars: dB scale vs linear, needs Ludo). `getFloatTimeDomainData`
  is needed (it is the reactor's input).
- While a stem is listened to (`:1133-1138`) `heardAnalyser` repeats both reads.
- Proof: `performance.now()` around the two calls in a browser (the only way to size it).
- Risk: (a) none for the drives; (b) changes the visualizer.

### A13 (minor) Small repeated work, not worth a lane alone

- `audio-reactor.ts:195-201`: ~27 `Math.exp` per frame for 4-5 distinct (dt, time-constant) pairs; memoize by
  constant per frame (about 20 exps saved, < 0.5 us). `Math.log1p` x56 in HPSS (`audio-flux-hpss.ts:101`) and 3 exps.
- `audio-routing.ts`: `Math.exp` per route for the onset peak (`:356`) and the value (`:369-370`): ~12 per frame for
  the default routes; `getAudioRouteSourceValue` switch on a string per route per frame (`:248-277`): resolve to an
  index/closure when the routes change, not per frame. `values.set`/`states.get` Map lookups per route (x2 passes).
- `audio-presented-frame.ts:228`: `values.get(id) ?? 0` per route per frame in `push`, then `routeValues.set` per
  route in `present` (`:301`): a Map round-trip; could pass the value array directly.
- `audio-reactive-animation.ts:996`: one `Math.exp` per frame for the drums peak; `1121-1124` fine.
- `audio-tempo.ts:174-230`: an autocorrelation of ~130 lags over <= 600 bins (~65-75k multiply-adds, estimate ~70-100
  us, **unmeasured**) every 0.25 s: one frame in 15 is ~2.5 times heavier. Could be spread over frames; not a jank
  source on its own.
- `animation-loop.ts:40-50`: `scaleScopeDrives` reads 16 getters per frame; trivial.

---

## Things checked and found fine

- `AudioPresentedFrame` ring: preallocated, `present` copies only when the entry changes, `scopes.length = n` reuse the
  pool; the only per-frame allocations are the keyed-double boxes above. Memory 256 entries (~0.35 MB).
- `AudioProminenceTracker.update`: allocation-free, 0.8 us.
- `updateStatus` throttle (`:657`) is right; the cleared-path comparison `areFramesClose` (`:237-252`) is 30 compares.
- A paused/no-audio frame: `AudioRedrawTracker.next` allocates nothing and returns false when nothing changes, so
  the audio side adds no draw at rest (the draw at rest, if any, is A1).
- `AudioReactor` constructor/`rebuildCaches` are one-off (but see A2: not once per slider event).

## What to do with this (suggested order)

1. A1: verify `scene.hasAnimation` at rest in a browser (5 minutes); if true, it dwarfs the rest. Needs area C.
2. A2: guard `setParams` (small, testable, removes a false beat and a reallocation burst).
3. A5, A6 (fusion + integer fast path + twiddle table), A7: ~25 us of the 36 us, all testable with the existing bench.
4. A3 and A4 once a scene-size or React profile shows their share.
5. A9 and A10 are behaviour decisions for Ludo (sync figures, the rest cutoff).
