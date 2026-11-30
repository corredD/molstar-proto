# E: stem-separation pipeline performance (main thread first, worker second)

Reviewer E. Read-only on source. Files: `src/mol-plugin-state/manager/audio-stems/*`, consumer `audio-reactive-animation.ts`.
Bench scratch (not committed to source): `.perf-notes/scratch/e-bench.ts`, `e-det.ts`, `e-en.ts`, `e-fft.ts`.
Bench machine: this Mac, node, single thread, no browser. Numbers are node (V8) figures for one HTDemucs run
(window 343 980 samples = 7.8 s; chunk 5 s). Browser worker numbers should be close (same V8) but are "unverified" in-browser.

## Bottom line

The main thread pays almost nothing for stems in steady state: under about 10 us per frame and under 0.5 ms per worker
message (estimates below, not browser-measured). The stem pipeline is NOT a source of 60 fps jank by its own JS. The cost
is in the worker: about 0.53 s of CPU DSP per 5 s HTDemucs chunk, serialised with the GPU inference, so it directly
eats headroom (and a CPU core). Biggest wins are worker-side (E1-E4). Main-thread items (E5-E8) are small cleanups.

Measured per HTDemucs run (node, median of 5):

| piece | ms | where |
|---|---|---|
| `demucsStemEnergies` (4 stems x 2 ch iSTFT + energy) | 260 | stem-models.ts:277 |
| `demucsSpec` x2 (forward STFT both channels) | 63 | stem-models.ts:208 |
| `StemEventDetector.run` (full window analysis) | 202 | stem-events.ts:332 |
| 2688 x 4096-point FFT alone | 153 | dsp.ts:19 |
| resampler, 100 blocks of 4096 | 2.5 | dsp.ts:199 |

Sum about 525 ms per 5 s chunk = 10.5 % of one core, and it is serial with the GPU work in the same worker.
CPU profile: `demucsISpecInto` is 89 % of the energy step (FFT plus strided gather plus overlap-add); the FFT/window loop in
`GridStft.run` is about 97 % of the detector. `pick`, `medianAt`, `p95` are under 1 %.

## Answers to the five questions (short)

1. Main thread per frame: `sample()` is a binary search (stem-separator.ts:443-446), not a linear scan. Two small
   allocations per frame (E6). `sampleEvents` allocates nothing and uses a binary search per ring (stem-separator.ts:159-172).
   Per worker message (once per run, about every 5 s): about 215 frames x 5 pushes plus 5 splices on arrays of at most
   about 3900 doubles, plus about 50 ring pushes, plus a status emit: estimated 0.1-0.3 ms, unverified. All big buffers
   are transferred (stem-worker-core.ts:315-318), none structured-cloned. Per worklet message: a transfer and a re-post
   (stem-separator.ts:260-263), about 11.7/s, trivial. One exception: StemPlayer.schedule when a stem is listened to (E5).
2. No ONNX load, session creation or warm-up on the main thread. `import * as ort` is in the worker entry
   (stem-worker.ts:10); sessions and the WebGPU warm-up run in the worker (stem-models.ts:332, 472-481). Main thread
   only does `new Worker` (stem-separator.ts:242) and `audioWorklet.addModule` of a tiny blob (stem-separator.ts:253-255).
   Start/model-switch jank can only come indirectly from GPU contention (E9), unverified.
3. Worklet to worker: zero-copy. The worklet transfers its two 4096-sample buffers (stem-separator.ts:63), the main
   thread forwards them with a transfer list (stem-separator.ts:262). Batching is 4096 samples = 32 quanta, so 10.8
   msgs/s at 44.1 kHz or 11.7/s at 48 kHz, not 375/s. Cost not at the 128-sample quantum.
4. Worker DSP: radix-2 iterative complex FFT, twiddle and bit-reverse tables cached per size (dsp.ts:19-60, 91-98).
   No per-frame allocation in the FFT/STFT loops. Allocations are per run (about 30 MB of garbage: E10). See E1-E4.
5. Detectors: cost is the FFT in `GridStft.run` (E3); picks allocate nothing (all buffers made once, stem-events.ts:129-134,
   324); the only allocation is the per-run `Float64Array/Float32Array/Uint8Array.slice` in stem-worker-core.ts:286-291.

## Findings, ranked by expected gain

### E1. Both channels in one complex inverse FFT (HTDemucs iSTFT)
- Severity: worker throughput (about 29 % of the energy step, about 14 % of all worker DSP).
- Where: stem-models.ts:246-267 `demucsISpecInto`, called 8x per run at stem-models.ts:286 (4 stems x L,R).
  `inverseRealFftInPlace` (dsp.ts:104) does one full 4096 complex FFT per real output frame.
- Runs: once per 5 s chunk, 336 frames x 8 = 2688 FFTs per run.
- Cost: FFT 153 ms of 260 ms (measured). Packing L and R into Z[k] = XL[k] + i XR[k] (both Hermitian-extended), one
  inverse FFT yields l in the real part and r in the imaginary part. 1344 FFTs: saves about 75 ms per run (estimated from
  the measured FFT cost; the extra O(N) pack/unpack is about 4096 x 1344 adds, under 5 ms).
  Do it inside `demucsStemEnergies` (needs l and r separately anyway, stem-models.ts:289-298) with a two-channel variant.
- Test/bench: extend `demucs-energy.spec.ts` (exists): the energies from the packed path must equal the current ones
  (max relative error about 1e-12; floating-point, not bit-exact). Keep a copy of the old function in the spec as the
  oracle. Re-run `.perf-notes/scratch/e-bench.ts` for the ms.
- Risk: low for stem timing (same frames, same centres). Energies change at 1e-12 relative: the dB reading and
  the level normalisation are unchanged to display precision. Does not feed the event detector for HTDemucs except through
  `mono` (m = (l + r)/2), also unchanged to 1e-12. The 100 % kick hit rate depends on the detector input, so run
  `stem-events.spec.ts` (fixture) after any change.

### E2. Overlap DSP with GPU inference (WebGPU path)
- Severity: worker throughput (about 0.5 s per run, about 8 % of a 6 s run), also a clearer headroom.
- Where: stem-worker-core.ts:278-326 and stem-models.ts:363-367. After the last piece the worker calls
  `getData`, then runs `demucsStemEnergies` (260 ms), then returns; the detector (200 ms) runs after `await run`
  (stem-worker-core.ts:285); only then does `maybeRun()` (line 326) start the next run's `demucsSpec` (63 ms) and
  submit to the GPU. So the GPU idles for about 0.52 s per chunk and the CPU idles for the rest.
- Cost: about 525 ms per 5 s chunk on the critical path (measured pieces above). On the wasm EP the inference is
  CPU in the same worker, so there is no overlap to gain there.
- Fix (two options): (a) post-process in a second DSP worker: the inference worker transfers `x` and `xt` (22 MB, zero-copy)
  and goes straight to the next run; (b) cheaper: call `maybeRun()` before the post-processing so the next
  `demucsSpec` and first submissions start; JS is single-threaded, so only the GPU part overlaps, and (a) is the real fix.
- Test: stem-worker-core.spec.ts with a fake runner (exists): assert result order and the epoch/hole logic are unchanged
  when run N's post-processing finishes after run N+1 started; add a test that results are posted in order.
- Risk: medium. Ordering of `done`, `computes` (backlogLimit uses the compute median, stem-worker-core.ts:312) and events
  (`StemEventDetector` is stateful across runs: `lastPeakAbs`, `recentKicks`, stem-events.ts:104, 309) must stay in run order.
  The compute time reported to the limit should be the critical-path time. Stem timing is unchanged only if posting order
  is preserved. Do after E1/E3 (they make it less necessary).

### E3. Event detector: two real frames per complex FFT (drums and bass)
- Severity: worker throughput (about 45 % of the detector = about 90 ms per run).
- Where: stem-events.ts:271-287 `GridStft.run`: one 1024 FFT per 128-sample hop for the drums (about 2540 per run) and one
  4096 FFT per 256-sample hop for the bass (about 1270 per run); `re[i] = x*window`, `im[i] = 0` (lines 280-283).
- Cost: 202 ms for a full-window run (measured), 97 % in this loop (profile).
- Fix: put frame c in the real part and frame c+hop in the imaginary part of one FFT, then split by symmetry
  (A[k] = (Z[k] + conj Z[N-k])/2, B[k] = (Z[k] - conj Z[N-k])/(2i)) for the bins the bands read only (k0..k1; kick
  bins 1-3, hits bins up to 16 kHz, bass bins about 3-28). Halves the FFT count.
- Extra for the bass band: only bins about 3-28 of 4096 are read (30-300 Hz). A sliding DFT over those 26 bins is about
  30 x cheaper per frame than the FFT, but the Hann window must be applied in the frequency domain (3 taps); more invasive,
  numerically slightly different (about 1e-12). Mark as option, unverified gain (estimate: bass part of detector about 60 %
  to under 5 %).
- Test: `stem-events.spec.ts` plus `stem-events-fixture.json` (exists): events must be identical (times, kinds; dbfs to
  1e-4). Run the fixture before and after.
- Risk: medium. This is the kick-hit path. The flux uses `log1p(100 m)` of the magnitudes; 1e-13 differences can flip a
  peak only on exact ties, but the fixture must prove 100 % kick hits unchanged. Do not change the hop grid or the window.

### E4. Cache-blocked gather and skipped frames in the iSTFT (smaller items)
- Severity: worker throughput (about 20-45 ms per run, estimated, unverified).
- Where: stem-models.ts:251-258 reads `x[(rePlane*2048 + b)*le + t]`: for one frame t it touches 2048 values, each 336
  floats (1344 B) apart. The model's layout is [bin][frame], so each frame's gather is a 1.3 KB-stride walk. Process
  8-16 frames per pass over the bin planes (blocking) or transpose once per stem into [frame][bin].
- Also: `demucsStemEnergies` and `demucsISpecInto` compute iSTFT and energy for all 336 frames (stem-models.ts:292-302),
  but the worker keeps only frames with centre in [from, to) = about 215 of 336 (stem-worker-core.ts:296-301).
  The energy loop (stem-models.ts:292-302, about 11M multiply-adds) could stop at the kept range; `other` and `vocals`
  need no stem audio unless listening (`wanted`, stem-models.ts:365), so their iSTFT could skip the first
  about 2.45 s of frames (saves about 15 % of those two stems' iFFTs). `_audioFrom` is ignored by HTDemucs
  (stem-models.ts:340) while Spleeter and SCNet use it.
- Radix-2 FFT tweaks (first two stages merged, per-stage contiguous twiddles): measured 77.4 -> 66.6 us per 4096 FFT
  (1.16x, `e-fft.ts`, max error 4.5e-13). Small, but free for every FFT in the file. Note the bench repeats the FFT on its own
  output (values can grow); the ratio is what counts.
- Float32 vs Float64: no gain expected in V8 (arithmetic is double either way; the 64 KB working set already fits cache). Not
  recommended. Real-FFT (N/2 complex) is the same trick as E1/E3, no separate gain.
- Test: demucs-energy.spec.ts equality as in E1.
- Risk: low.

### E5. StemPlayer.schedule on the main thread when listening to stems
- Severity: minor (one burst per run), only when a stem is on.
- Where: stem-player.ts:98-127, called from stem-separator.ts:363 inside the worker-message handler. Per run: 4 x
  `ctx.createBuffer(1, n, 44100)` (n about 220 500 = 882 KB zeroed each) plus `getChannelData(0).set(...)` plus a source
  node, about 3.5 MB allocated and copied per 5 s. Estimated 1-3 ms on the main thread per run (memset plus memcpy plus
  Chrome's AudioBuffer wrapper), unverified; the buffers stay alive until played (about 25 s later), so about 17 MB resident.
- Fix: spread the four stems over four frames (one per `setTimeout 0`/rAF), or cut each stem into 1 s buffers so no single call is
  large. Best: feed an AudioWorklet from the worker over a MessagePort (no AudioBuffer on the main thread), larger refactor.
- Test: stem-player.spec.ts (exists); assert buffers scheduled at the same `when`/`offset`; time `schedule` with a stub
  context in a micro-bench.
- Risk: low if the start times stay the same (they are computed before the loop; stem timing unchanged).

### E6. Two small allocations per frame in `sample()`
- Severity: minor (about 120 short-lived objects/s; a few hundred ns per frame; GC pressure only).
- Where: stem-separator.ts:451 (`const db: Record<...> = {...}`) and :469 (`return { ...this.levels }`).
- Fix: keep a scratch `db` and return `this.levels` itself. Safe: the only consumer copies the values into a typed array
  (`presented.push`, audio-presented-frame.ts:214) and `currentStems` is just reassigned (audio-reactive-animation.ts:994).
  Check that nothing holds `currentStems` across a frame (router.update at line 1142 reads it the same frame).
- Test: stem-separator.spec.ts (exists) plus a test that two calls give the same numbers; a bench loop for allocations
  (`process.memoryUsage` or `--trace-gc`).
- Risk: very low. Levels unchanged bit for bit.

### E7. Status emission per run reaches the React UI
- Severity: minor (once per 5 s).
- Where: stem-separator.ts:398-403 -> `setStatus` spreads the status and calls the callback
  (audio-reactive-animation.ts:588-590) -> `updateStatus(void 0, true)` (line 658), a forced `state.status.next` with the whole
  status object (frame, stems, routes...). Every subscriber re-renders; cost depends on the UI (unverified).
- Fix: skip the emit when only `loadFactor`/`lostMs`/`lateMs` stay within a small epsilon, or throttle it to once
  per second; the headroom field is already mutated without emitting (stem-separator.ts:436, 440).
- Test: a spec counting `onStatus` calls over 10 runs. Risk: low (status only, not timing).

### E8. Tap relay through the main thread
- Severity: minor (robustness more than cost).
- Where: stem-separator.ts:260-263. Each tap block (about 11.7/s) is received on the main thread and re-posted to the worker. Cost
  per message is tiny (transfer only), but it adds main-thread dependence: a main-thread stall delays the audio reaching the worker
  (the worker uses the block's own `time`, so no data is lost; a stall only delays a run by the stall).
- Fix: create a `MessageChannel`, transfer one port to the worklet and the other to the worker at load: no main-thread hop at all.
  Allocation on the audio thread (two new 4096 Float32Arrays per block, stem-separator.ts:64-65, about 85 ms apart) can stay, or
  recycle buffers sent back by the worker; a SharedArrayBuffer ring is not possible (no cross-origin isolation,
  stem-worker.ts:36).
- Test: stem-separator.spec.ts with fake ports; check order and the `time` stamps. Risk: low-medium (new plumbing).

### E9. GPU contention with the renderer (not JS on the main thread)
- Severity: possible frame-time jank, unverified.
- Where: stem-worker.ts:25-30 and stem-models.ts:316, 361: `yieldToRenderer` (await `onSubmittedWorkDone` then a 12 ms sleep) every
  3 pieces of 21, none when `hurry` (stem-worker-core.ts:275). The comment (stem-models.ts:307-315) records 6.0-7.1 s per run
  at every 3 pieces against 5.6 s at 21 (so the pacing costs about 0.4-1.5 s per run), and states the frame time could not tell
  the settings apart on the test scene. Nothing to change without a GPU-bound scene; flag for the person who owns the frame-time
  benchmark: measure frame p95/p99 with stems on, `DemucsYieldEveryPieces` 3 vs 7 vs 21, on a large scene.
- Also at load: 21 session creations plus the warm-up run (up to 15 s, stem-models.ts:468) compile shaders on the GPU process; a
  hitch at model start is possible even though no JS runs on the main thread. Unverified.

### E10. Per-run garbage in the worker (about 30 MB)
- Severity: minor, worker only (no main-thread effect; GC in the worker pauses the worker only).
- Where: stem-worker-core.ts:271 (2 x 1.4 MB `new Float32Array(W)`), stem-models.ts:341-344 (`mix` 2.7 MB, `mag` 11 MB),
  `demucsSpec` pads and `stft` (dsp.ts:165-185: 2 x 2.8 MB re/im per channel), `demucsStemEnergies` (stem-models.ts:280-282, 2 x
  1.4 MB audio + 2.7 MB buf), `listenChunk` copies (stem-worker-core.ts:229-233), resampler `number[]` per block
  (dsp.ts:201-216: boxed pushes, about 3800 per channel per block; 25 us per block measured).
- Fix: allocate once per runner (the `audio` buffers already are), write the resampler output into a preallocated
  Float32Array (size known: ceil(n / ratio) + 1). Gain: a few ms per run plus fewer GC pauses. Test: existing dsp.spec.ts
  (resampler output must be identical). Risk: low.

## Known items, confirmed and sized

- HTDemucs energy cost: confirmed, 260 ms per chunk on this machine (about 0.26 s, so "about 0.5 s" in the brief
  matches energy plus spec plus part of the event pass; the three pieces total 0.525 s). Both-channels trick: E1, saves about 75 ms.
- Newest frame of each run mis-read (edge effect): confirmed by reading. The kept frames run to the window's end:
  `from/to = eventsFrom/eventsTo + holdBack` (stem-worker-core.ts:296) with `to` = the window end when the run is current,
  so the last 2 frames (centre within 2048 samples of the end) read a truncated Hann window
  (stem-models.ts:293-301, re-weighted by `weight`, but the iSTFT's frequency branch also fades over its last 1536 samples,
  stem-models.ts:222-226). So 2 of about 215 frames per run (about 46 ms of every 5 s, which then sit in the timeline for good,
  stem-separator.ts:365-377 keeps the newer duplicate only when runs overlap). A fix would drop the last 2 frames from
  `keep` and leave them to the next run (needs an overlap of 2 frames in the region tiling); not a performance change.
  Not measured here.

## Not changed / not found

- No linear scan in the per-frame path; no sorts on the main thread; no big structured clones; no model work on the main thread.
- `Float32` anywhere in the FFT: no gain (see E4).
- `computes` sort (stem-worker-core.ts:312): 5 elements, ignore. `p95` sorts at most about 2500 values once per run (stem-events.ts:173):
  under 1 % in the profile.
