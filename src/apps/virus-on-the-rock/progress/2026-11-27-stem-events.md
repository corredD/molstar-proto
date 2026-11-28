# Stem events (2026-11-27, lane `stem-events`)

## Brief

- **Asked** (Ludo, on the stem study of `angine.mp3`): the reference kick, snare and bass-note events "are great
  events"; get them live in the app so the capsid hits on the kick, sized by how hard it is ("still not satisfied by
  the look / feeling of the beats"). **Check:** `angine.mp3`, HTDemucs, Audio Delay 20 s: on the study page
  (http://localhost:1352/, `~/molstar-votr-lanes/stem-study/`) the app's live events land on the reference markers,
  and the viewer hits on each kick and rests between them.
- **Evidence:** `~/molstar-votr-lanes/stem-study/findings.md`. Today, Drums & Bass Burst with stems: kicks hit 59 %,
  the drive between kicks falls only to 0.73 of its peak (the bass level holds symAxis open), burst height vs kick
  strength ρ 0.12. The reference detector (`stem-study/scripts/metrics.py:22–76`) on the separated stems: 1,072 kicks,
  462 snare/hat hits, 1,233 bass notes, clean by eye.
- **Build:**
  1. **Detect in the stem worker**, which holds each chunk's separated audio: the study's detector per stem (band
     log-flux, `log1p(100·|X|)`, lag 2; peak-pick: local max over ± min gap, above a ±0.25 s median baseline +
     delta_rel × p95, energy within floor_db of the 4 s loud level; dated at −6 dB of the hit's energy):
     drums 40–150 Hz, 1024/128 → kick (gap 90 ms, 0.25, −24 dB); drums 150 Hz–16 kHz, no kick within 30 ms →
     snare/hat (60 ms, 0.25, −30 dB); bass 30–300 Hz, 4096/256 → note (80 ms, 0.30, −30 dB). Each run posts events
     (time, strength) next to the energies.
  2. **Look-ahead inside the delay:** the detector's future context comes from the next chunk; events in a chunk's last
     ~0.3 s wait for the next run (the timeline ~0.3 s later, covered by the 6–20 s delay). The p95 and the 4 s loud
     level become running values (causal over the past, as the timeline allows). **Ludo to confirm** (a rule-1 bend:
     the live analysis is causal today).
  3. **Route sources** `stemKick`, `stemSnare`, `stemBassNote`: an event fires a hit when its time is heard (the
     timeline the stems use: t − D + the stem lead, so lookahead and output latency hold); value = strength over the
     song's loud level, then the route's release. Hit threshold and weight (the study page's tuning) as route params.
  4. **Drums & Bass Burst with stems** uses them: kick → symAxis hits; bass note → symAxis hits with a short release,
     in place of the bass level (study: valley/peak 0.30 vs 0.73).
  5. **No stem model:** no events; the band fallback unchanged (study proposal 3 is not this lane).
- **Spec:** `_spec/audio-routing-spec.md` (event sources, their pass rows), `_spec/architecture.md` (the worker look-ahead).
- **Tests** (failing first):
  - the detector, ported from the Python: synthetic kick + bass + hats → events within one hop (2.9 ms) of the Python
    detector's on the same signal; no kick on bass notes alone;
  - chunk seams: the same events chunked or whole;
  - router: a kick event fires a symAxis hit on the frame it is heard (±1 frame); burst height follows strength (2:1
    order kept); no hit in near-silence;
  - `angine.mp3` offline on the reference stems against the study reference: kicks hit ≥ 90 %, false ≤ 5 %,
    valley/peak ≤ 0.35;
  - no stem model: every golden unchanged;
  - browser: clicksync `--stems htdemucs`; the live events on the study page.
- **Touches:** `audio-stems/stem-worker-core.ts`, `stem-models.ts` (energies → events), `stem-separator.ts` (event
  timeline), `stem-worker-protocol.ts`, `audio-routing.ts` (sources, threshold), `helpers/audio-reactive-presets.ts`
  (Drums & Bass Burst), the routing card; **stays off:** `audio-reactor.ts` (the band analysis).
- **Size:** ~200 production lines.
- **Lane model:** Opus: the detector design and the per-frame path.
- **Steps and models:** 1. design (Opus, read-only) 2. build test-first (Opus) 3. checks (Sonnet) 4. gate (Opus)
  5. measure on the study page (coordinator).
- **Base:** `votr/lookahead-sync` (its PR into `votr/overnight` is open); this PR goes into `votr/lookahead-sync` and is
  retargeted to `votr/overnight` once that merges.

## Design (Opus architect, 2026-11-27; waits on Ludo's points below)

- **Measured first** (Python, reference HTDemucs stems): the streaming detector, run by run (7.8 s window, 5 s chunk,
  0.35 s hold-back, p95 over the run's window, a −40 dBFS gate) against the whole-song reference: kicks 100 % hit /
  0.5 % extra, snare/hat 97.6 / 2.4 %, bass notes 99.5 / 0.65 %, offset 0. Without the gate: 2–6 % extra, all in the
  first 6 s at about −118 dB.
- **symAxis drive at 60 fps** (the study's matcher): today 59 % kicks / 3.5 % false / valley/peak 0.73 / ρ 0.12;
  kick 6.5/120 + bassNote 3/120: 77.6 % / 4.4 % / 0.25 / 0.41. Ideal impulses score 76.5 %: the matcher's ceiling
  (a missed kick has a stronger kick within 250 ms after it), so the brief's 90 % cannot be met.
- **Detector:** new pure `audio-stems/stem-events.ts`, an exact port of `metrics.py` `band_flux` + `pick` (frames on
  the absolute hop grid, running median, monotonic-deque loud level, −6 dB dating, strength in dBFS re a unit sine).
  HTDemucs only (it alone has separated samples): `demucsStemEnergies` also writes mono drums and bass; the worker
  core runs the detector after each run, posts events in [end − consumed − 0.35 s, end − 0.35 s).
- **Protocol / separator:** `'stems'` gains optional `events {from, until, times, dbfs, kinds}`; per-kind rings in
  `stem-separator.ts`, value = clamp((dBFS − loud + 18)/18, 0, 1) with a slow loud level; `sampleEvents(at)` fires each
  event once, on the first frame that reaches it; cleared on reset, seek, model change, Off.
- **Router:** sources `stemKick`, `stemSnare`, `stemBassNote`; route fields `threshold` (Hit threshold, 0–0.95) and
  `standIn` (acts only while no events arrive); event sources skip onset normalization (that erased strength).
- **Drums & Bass Burst:** today's stemDrums and stemBass routes become `standIn`; new stemKick Level 6.5/120 and
  stemBassNote Level 3/120 → symAxis. No model, Spleeter, SCNet: today's drives exactly, goldens unchanged.
- **Tests:** a committed Python-generated fixture (synthetic kicks 1/0.5, bass, hats) the TS detector must equal
  within one hop and 0.1 dB; chunk seams exact; separator fire-once/seek/clear; router threshold and stand-in; pipeline
  frame-accurate hit and 2:1 order. Angine acceptance: events ≥ 95 % / ≤ 5 % false; drive ≥ 72 % kicks, ≤ 5 % false,
  valley/peak ≤ 0.30, ρ ≥ 0.35.
- **Worker CPU:** +0.35–0.45 s per 5 s chunk (load factor +0.07–0.09).
- **Size:** ~385 production lines (brief: 200); the detector port takes the room.
- **For Ludo:** (1) the worker looks 0.35 s ahead inside the delay (rule-1 bend); (2) events sampled at t − D, not
  t − D + the stem lead (an onset-dated event has no window lag to compensate); (3) the `standIn` route field and the
  new Drums & Bass Burst defaults (alternative: a separate "Drums & Bass Burst (stems)" preset); (4) events with
  HTDemucs only; (5) the acceptance numbers above replace the brief's 90 %; (6) snare a source only, not in the
  preset; (7) ~385 lines.

## Built

Branch `votr/stem-events` (pushed, no PR), on `votr/lookahead-sync`. Thirteen commits (the last two: the progress
file, and a fix: an event dated past its run's end was dropped at the seam), test first each:

1. `dsp.ts` `OverlapAddInverse`: overlap-add inverse STFT, each sample divided by the squared windows over it (round
   trips: Hann 1/N and unwindowed 1/√N give the signal back, edges included).
2. `audio-stems/stem-events.ts` (new): the detector, a port of `metrics.py` `band_flux` + `pick`; frames on the
   absolute hop grid; kick + drum hits share one 1024/128 pass, bass 4096/256; snare = hits farther than 30 ms from a
   kick (the last 4 posted kicks carried, plus a non-committing pick 130 ms past the region); −40 dBFS gate. Held to the
   Python reference on a committed fixture (`_spec/stem-events-fixture.py` writes `.json`): same events per kind,
   |Δt| ≤ one hop, |ΔdB| ≤ 0.1.
3. HTDemucs: `demucsStemEnergies(…, mono)` writes the drums and bass as mono audio; `StemRunResult.audio`.
4. Spleeter and SCNet return audio too (Ludo): `spleeterStemAudio` (each stem's soft mask on the mix's complex STFT,
   Hann OLA, bins ≥ 1024 zero), `scnetStemAudio` (its complex output, rectangular OLA, ×√N), only the frames from
   `audioFrom` on (`run(left, right, audioFrom?)`). Round trips: mask 1 / identity output give the mix back.
5. Worker core: sample counter, a detector per model window, region [W − consumed − 0.35 s, W − 0.35 s), context
   ≤ 2.45 s before it; `events` in the `'stems'` message. Seams: 24 s run by run equals the whole signal exactly, for
   each model's W and chunk; a pile-up run repeats and loses nothing; reset; a result without audio posts none.
6. Separator: per-kind rings (2048), value = (dBFS − loud + 18) / 18, `sampleEvents` (fire once, no backlog after a
   resume, a jump or a stall; live while t ≤ eventsUntil), `skipEvents`, cleared with the timeline.
7. Router: sources `stemKick`, `stemSnare`, `stemBassNote`; Hits reads events as Level; `threshold`, `standIn`.
8. Manager: events read at t − D while heard, passed to `router.update`; the pipeline helper's stub separator reads
   events through a real `StemSeparator`.
9. Drums & Bass Burst: stemDrums and stemBass become stand-ins; stemKick Level 6.5/120 and stemBassNote Level 3/120
   on symAxis.
10. Routing card: Hit threshold slider, Stand-in checkbox.
11. Spec pages: routing spec (signal path, router steps, rule 2, three expectation rows), architecture §2 (the worker's
    look-ahead), core-changes, features, ui.

**Checks**: `npm run lint` 0 errors (2 warnings, app.tsx:537/543, not this lane's); `tsc` clean; jest
`src/apps/virus-on-the-rock src/mol-plugin-state src/mol-repr/structure` 23 suites, 269 tests pass; `build.mjs -a
virus-on-the-rock --prd` done.

**Offline acceptance** (`angine.mp3`, the study's HTDemucs stems through `StemWorkerCore` with an identity runner at
each model's window and chunk, then the real separator and router at 60 fps, the stems' levels 0, scored over the
live span; scripts `accept.ts`, `score.py`, `bench.ts`, `region.py` in the builder session's scratchpad `se2/` (not
durable: copying them beside `stem-study/stem-events-design/drive_sim.py` was refused by the session's permissions; the
coordinator may copy them). Events against `ref.json`, ± one hop (hit / extra):

| config | kicks | snare/hats | bass notes | drive: kicks hit / false / valley/peak / ρ |
|---|---|---|---|---|
| HTDemucs (7.8 s / 5 s) | 100 / 0.5 % | 96.8 / 2.4 % | 99.4 / 0.9 % | 77.5 % / 4.8 % / 0.25 / 0.41 ✔ |
| Spleeter's window (11.8 s / 2 s) | 99.9 / 0.3 % | 98.3 / 3.0 % | 99.6 / 1.7 % | 77.5 % / **5.2 %** / 0.25 / 0.41 |
| SCNet's window (11 s / 6 s) | 99.8 / 0.5 % | 97.2 / 2.6 % | 99.5 / 1.0 % | 77.5 % / 4.6 % / 0.25 / 0.41 ✔ |

At a 48 kHz context (the stems resampled to 48 kHz with scipy, the worker's linear resampler back; after the gate
fixes): kicks 99.8–99.9 / 0.6 %, bass notes 99.4–99.6 / 1.0–1.8 %, snare/hats 84.8–85.9 / 9.0–9.8 % (open, see Review);
drive 77.4 % hit, false 4.8 (HTDemucs) / 5.1 (Spleeter's) / 4.7 % (SCNet's), valley/peak 0.25, ρ 0.41. The 44.1 kHz
numbers above are unchanged after the gate fixes.

Before: 59 % / 3.5 % / 0.73 / 0.12. These measure the detector, the region math and the route math on the reference
stems, not Spleeter's or SCNet's own separation (the browser check, step 5).

**Worker CPU per run** (node, M-series): detector ~200 ms per HTDemucs run (5 s audio, +0.04 load factor); Spleeter
~125 ms detector + ~50 ms inverse per 2 s run (+0.09); SCNet ~225 ms + ~85 ms per 6 s run (+0.05).

## Decided

- Ludo, 2026-11-27 ("ok go"): the design's seven points as proposed (0.35 s worker look-ahead; events at t − D; the
  `standIn` route field and the new Drums & Bass Burst defaults; snare a source only; the new acceptance numbers;
  ~385 lines), plus **Spleeter and SCNet give events too**: each runner inverts its drums and bass to audio (Spleeter:
  the stem's mask on the mix's complex STFT, the mix's phase; SCNet: its complex output), overlap-add at 4096/1024,
  then the same detector. ~435 production lines.
- Ludo, 2026-11-27: checked the proposed routes (stemKick Level 6.5/120 + stemBassNote Level 3/120 on symAxis) on the
  study page's preview in the viewer: "working nicely". Kept exactly as the Drums & Bass Burst defaults.

## Learned

- The context before a run's region matters little: on the study's stems, Spleeter's and SCNet's runs read as well with
  2.45 s of context (HTDemucs' whole window) as with their whole 11–11.8 s window, slightly better on snare/hats
  (97.8 vs 96.5 %, Python, `stream_sim` with each model's W and chunk). So `EventContextS` bounds the inverse STFT and
  the detector for the long windows.
- The streaming p95 is the only loss: a run's own window reads marginal events (a cut note's click) otherwise than the
  song's. The seam tests use faded notes for that reason.
- A pure sine's float noise after its onset makes peaks of its own in the reference detector too (p95 of a steady
  tone is noise); an abrupt start reads as a kick in the drums' 40–150 Hz band, so a hit at the same time is the kick's.
- Spleeter's audio at the window's last frame is not the mix even with mask 1: the cut to the padding is broadband and
  the bins over 11 kHz are dropped. Harmless: events stop 0.35 s before the end.
- SCNet's synthesis window is rectangular (its forward has none; torch.istft with window=None): it can leave steps at
  each 1024-sample frame edge, possibly visible in the 150 Hz–16 kHz hit band. Not measurable without the model.
- The separator's normalization (loud floor −30 dBFS) makes the drive's extra rate 4.8 % against the design's
  simulated 4.4 % (its floor was −80 dB raw): little margin under 5 %; with Spleeter's 2 s chunks 5.2 %.
- An event is dated up to 60 ms after its flux peak, so a run can post one past its `until`; the separator dropped
  it when the next run started there (1 on angine with Spleeter's and SCNet's chunks). Fixed: only a real overlap drops.
- Departures from the design: (a) the snare exclusion carries the last 4 posted kicks and a non-committing kick pick
  130 ms past the region, not a pick over [from − 30 ms, to + 30 ms); (b) a run's frames start at most 2.45 s before
  its region (not the whole window: identical for HTDemucs); (c) the loud level, median and ahead are computed per
  candidate (only local maxima above the flux threshold), not as running filters: the same values, less work;
  (d) `sampleEvents` after a jump back reads nothing until it passes the last read; (e) a run that straddles a window
  reset posts no events (a window epoch); (f) the test "a model without audio" became "a runner result without audio"
  (all three models give events).

## Size

~617 production lines of code (823 added with comments, 62 removed) against the brief's 200 and the decided ~435;
762 test lines. The room: the detector port (~390 with comments), Spleeter's and SCNet's inversion and their layouts
(~110), the separator's rings (~120).

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
| stems 1 / router 11, N1: at a 48 kHz context a seam's `from` lands µs before the last `until`; the seam drop lost events dated past it. The worker never posts a real overlap | must-fix | confirmed | 4d36072ca (drop and its test removed; 5 µs-early test; 48 kHz worker seam test; architecture wording) |
| router 1: events live before their coverage starts (a model switched with the Audio Delay kept): stand-ins muted, symAxis dead ~9 s | must-fix | confirmed | 6cdb5923a |
| router 2: a frame past `eventsUntil` used up covered events | should-fix | confirmed | 213ecd8b3, superseded by 658d267b2 (a frame in the grace reads the ring) |
| stems 2: events of two runs whose dates cross were out of order in the ring, both lost | should-fix | plausible (not seen on signals) | 1b2d182ec (sorted insert; the loud decay never runs backwards) |
| router 3: stand-ins flap once per run near load factor 1 | should-fix (low) | confirmed mechanism | 658d267b2 (live holds EventHoldBackS + 0.15 s past the coverage; headroom reads the events' end) |
| router 4: the pipeline test did not assert "once" nor tell t − D from t − D + lead | nit | confirmed (test gap) | 316dec568 (count = KickAt.length; lookaheadTrimMs 100) |
| router 5: no clicksync numbers | gate item | refuted as a lane defect (coordinator's step 5) | open (coordinator) |
| router 6: Stand-in title | nit | confirmed | 7a902d4ba (card, ui.md) |
| router 7: Mode title wrong for event sources | nit | confirmed | 7a902d4ba |
| router 8: a muted stand-in decays into denormals | nit | confirmed | 288539e33 (AudioRestCutoff when the route is not active) |
| router 9: features Hits row | nit | refuted as stated, wording kept as nit | 7a902d4ba |
| router 10, N2: threshold clamped only in drafts; threshold 1 on Mids/Treble latches NaN | nit | confirmed | f401f0bba |
| router 12: hand-made range/checkbox controls | nit | confirmed (consistent with the card) | open |
| stems 3: CPU figure not reproduced | nit | refuted (201–211 ms on re-run); double p95 sort confirmed | b01804309 (p95 once per run) |
| stems 4: fixture tolerance one hop / 0.1 dB | nit | confirmed | 2543f4adf (10 µs, 0.01 dB) |
| stems 5: the overlap test guards a dead path | nit | confirmed | 4d36072ca (removed) |
| stems 6: a message in transit at a reset refills the rings | nit | confirmed | 430598f63 (epoch sent with load/reset, echoed by the worker) |
| browser step (coordinator, headed clicksync, HTDemucs, D 20, lookahead): kick → peak heard 77 ms late, gain × 2 → 1.06, the drums/bass rows read 0 | must-fix | confirmed: events read at t − D, shown ⌈L / frame⌉ frames later; at ~60 ms frames up to two frames late. The gain ratio compared stand-in and event routes (the model behind part of a run); the drums/bass rows are stand-ins | 343482d9c (events read for the frame heard nearest), 01c025d98 (the frame from the audio clock: the loop's dt is capped at 33 ms), 0bde4b17d (clicksync: kick-events-only rows and their gain ratio, stand-in rows marked). Re-run headed: kick events only 20 / 17 ms median (x1 / x2), full preset 4 / 12 ms, gain × 2 2.00 |
| shift review 1: the frame from the last clock step: one long frame inflated the shift past EventMaxSpanS, the span restarted, kicks lost or shown 64–133 ms early | must-fix | confirmed (the stall and jitter tests failed on 01c025d98) | 576acd449 (a running frame estimate leaving out long steps; the gap tested on the unshifted clock). A one-frame spike whose frame falls in a stall is skipped by the ring (any one-tick value is); with a release it shows on the first frame after |
| shift review 2: the test held only constant frames; the spec claimed more | should-fix | confirmed | 576acd449 (stall, jitter, 128-sample clock cases; helper options), spec row scoped (constant frames: half a frame; uneven: half a frame + 2 × jitter + a quantum) |
| shift review 3: an exact-frame assertion loosened | should-fix | confirmed | 576acd449 (a bass note alone on the exact frame) |
| shift review 4: band and stem-level paths keep the ring's quantization | nit | confirmed | architecture §2, one sentence |
| shift review 5: 128-sample clock steps at 60 Hz make the frame noisy | nit | confirmed | 576acd449 (the running estimate; test 16.7 ± 3.3 ms in quanta) |
| shift review 6, 7: clicksync's live flag on the tick not the drawn frame; full-preset ratio no longer the old metric; empty lists | nit | confirmed | 673a57e09. Headed re-run (59–64 ms frames): kick events only 10 / 1 ms median (x1 / x2), gain × 2 2.00 |
| new (re-run): at a 48 kHz context snare/hats fall to ~85 % within one hop (90.7 % within 30 ms): the worker's linear resampler dulls 150 Hz–16 kHz | — | measured | open (the resampler predates the lane; kicks, bass notes and the drive are unchanged) |

## Round 2 (Ludo's try, 2026-11-28)

### Brief

- **Asked** (Ludo, on the 1353 build: HTDemucs, Audio Delay 25 s, the kick-events route): "every 14s its like the
  route doesnt receive any signal or the process stop and come back"; "when I click pause, it doesnt pause right away".
  Status line: "on webgpu, 100–127% of real time, 7–14 s ahead". Ludo: go on the three fixes below.
- **Cause (coordinator, from the code):** `StemWorkerCore.append` caps `pending` at the window (HTDemucs 343980
  samples, 7.8 s). A run longer than about W − hold-back (7.4 s) drops the audio past the cap: the next run's events
  start at window sample 0 and the stretch between the last run's `until` and it has no events. `sampleEvents` keeps
  `live` true across it (one `eventsFrom`, one `eventsUntil`), so stand-ins stay off and the kick route reads nothing.
  Pause: by design the delay line plays its D-second tail after the element pauses.
- **Fixes:**
  1. **Holes:** coverage is a set of intervals (the runs' [from, until)), not one span; `at` inside a hole is not live
     (stand-ins carry it, the 0.5 s grace applies only past the last run's end, not across a hole). The worker reports
     the samples it lost (`lostMs` on the `'stems'` message, from the `pending` cap); the status line says "behind:
     x s lost per run" while it loses audio. Test first: a fake run sequence with a dropped stretch, `sampleEvents`
     inside it returns live false (fails today).
  2. **Instant pause:** pause suspends the AudioContext (the delay line, the analysis branch and the tap freeze), play
     resumes it; the heard-tail rules (heardUntil, stoppedAt, primedUntil) for pause become: the line is frozen, not
     drained, so a resume continues where it stopped with nothing lost or replayed. The element's own controls
     (native pause) take the same path. Stop, seek, a new source keep flushing. Ended keeps its tail (the song's last D
     seconds still play out). Test first: pause then play, the heard stream continues at the sample it froze on (the
     audio fakes); the sound-stops rules updated in their spec, every other golden unchanged.
  3. **HTDemucs speed on WebGPU:** measure where a run's time goes (the 21 pieces, the 12 ms `yieldToRenderer` after
     each, the CPU-pinned normalization piece, `demucsSpec`, the GPU→CPU reads), headed in Chrome with WebGPU (the
     coordinator's Chrome or the clicksync harness, headed), then cut what is safe (e.g. one yield every few pieces,
     or yield only when a frame is due). Target under ~7.4 s per run at Ludo's 100–127 %; report the before/after
     per piece. Do not change the model's numerics (the study's agreement tests stay green).
- **Spec:** `_spec/audio-routing-spec.md` (event coverage), `_spec/architecture.md` §2 (the pause rule, the worker's
  cap), the sound-stops spec.
- **Touches:** `stem-worker-core.ts`, `stem-worker-protocol.ts`, `stem-separator.ts`, `stem-worker.ts`,
  `stem-models.ts` (HTDemucs runner only), `audio-reactive-animation.ts` (pause/play), `ui/cards/stem-separation.tsx`
  (status line). **Stays off:** lane `stem-listen` adds stem audio playback on top of this branch (it merges this
  branch before its gate): do not restructure `StemRunResult.audio` or the card's layout.
- **Size:** ~150 production lines.
- **Lane model:** Sonnet, calling the Opus `advisor` before each design or hot-path step and before done (Ludo, 2026-11-28); the gate stays Opus.
- **Steps:** 1. holes (Opus, test first) 2. pause (Opus, test first) 3. measure (Sonnet runs the headed harness) then
  cut (Opus) 4. checks (Sonnet) 5. gate on the round's commits (reviewer + skeptic, Opus) 6. PR #77's body: a Round 2
  section and the numbers.

### Built (round 2, 2026-11-28)

Two of the three fixes; the third is parked (see Learned). Test first each.

1. **Holes** (bd0f11b3e): the worker counts the samples that arrived since its last run uncapped and posts `lostMs` =
   what the window could not hold past the run's region (none before a first run); the separator keeps the stretches
   between runs as holes (a run starting more than 1 ms after the last one's end; 64 kept, none allocated per frame):
   `sampleEvents` is not live inside one and the grace never carries across it; the status line says "(behind: x s lost
   per run)" (`ui/cards/stem-status.ts`, `describeStemStatus` moved out of the tsx so jest can reach it; same name).
2. **Pause** (2f7d3d947): the element's pause event, when playing and not the end of the file (`ended` is already true
   when the file's pause event fires), suspends the AudioContext; the play event (the native controls) and `play()`
   resume it. `frozen`: no tail deadline and no priming from the pause's length. The pipeline helper's fake context
   freezes clock, line and media while suspended. Tail tests now use the end of the file; the pause rows of the routing
   spec and architecture §2 are rewritten.
3. **HTDemucs speed** (ea0f2b1e5 and its review fixes): the runner yields once every 3 pieces (`DemucsYieldEveryPieces`), not after each
   and not after the last. Headed Chrome, WebGPU, a lighter machine than the first measurement (the figures compare settings), per run
   (`measure.mjs` with a runtime knob, 6 phases of 30 s, in the scratchpad `se3/`): yield every piece 8.4-9.8 s (steady ~9.6; status
   127 %, 2.4 s of audio lost per run); every 3 pieces 6.0-7.1 s (median 6.8; status 98 %, nothing lost); every 21 pieces 5.6 s.
   Per piece, every 1: `session.run` 0.185 s + wait for the GPU 0.20 s; every 3: 0.205 s + 0.07 s; every 21: 0.21 s + 0.01 s (the wait is a fixed ~0.2 s lag of the GPU behind the CPU, paid once per yield; `session.run` itself slows 0.185 to 0.205 s as the GPU overlaps it). Frames 51 ms median in every phase and with the model off (p99 68-78 ms), on a scene
   not bound by the GPU there: not shown for a GPU-bound scene. 3 and not 21 is a hedge for the renderer's gaps (unsupported by the frames, which could not tell the settings apart); the margin is thin: worst run 7.08 s against the 7.45 s a run may take (every 21: 1.8 s spare), and the status's load factor reads ~100 % for any run between 5 and 7.8 s, so it shows no headroom.

### Learned (round 2)

- Headed measurement, HTDemucs on WebGPU (the "before"), this machine at a load average of ~40 (other lanes running), so
  slower than Ludo's: a run took 11.6 s and covered the window's 7.8 s (the status read 152 %: the load factor is the
  run's time over the audio it consumed, capped at W once the model is behind). Ludo's 100-127 % is runs of 7.8-9.9 s, so
  the target of under ~7.4 s is a cut of about a quarter or more from his, and this run was about 1.2-1.5 times his. Per
  run: `demucsSpec` 0.09 s, the 21 pieces' `session.run` 4.95 s (0.235 s each, piece 0 0.275 s), `onSubmittedWorkDone`
  5.4 s (0.255 s each), the 12 ms sleeps 0.30 s, the two `getData` reads 0.58 s, `demucsStemEnergies` 0.31 s; frames 62 ms
  median (p95 69 ms) while it runs. The sleeps are not the cost (0.3 s of 11.6); each piece waits for the GPU to drain
  before the next one is encoded, so the GPU idles while the CPU encodes (about 0.24 s a piece) and the CPU idles while
  the GPU works (about 0.25 s). Confirmed by the later measurement (Built, item 3): yielding every 3 pieces overlaps the two. The comparison
  (every 1 / 3 / 21 pieces, run time and frames; `measure.mjs`, `retry2.sh` in the builder's scratchpad `se3/`, not
  durable) was stopped on the coordinator's word (Ludo on a call, no audio runs): parked, then run on the coordinator's "resume live tests". Also seen: headed Chrome's renderer died at random 1-80 s after
  load on this loaded machine ("Render process gone"), most runs; not the app.
- Browser evidence for the holes fix: in that before-run the status reported `lostMs` of 4.4-4.6 s per run at 152 %,
  which is what arrived less (W less the hold-back) gives (11.6 s of audio arrived, 7.45 s kept).
- A seek had no handler (the element's own controls): before this round a pause longer than D drained the line, now it
  stays frozen, so the `seeking` event flushes the line and resets the bands and stems (own commit).
- Before this round the status said "behind" only by its percentage; with `lostMs` the cause of the 14 s cycle shows.
- Open: `sample()` interpolates the stem levels across a hole (the stand-ins read them). The end of the file's tail
  drained, then a play (the priming path) has no offline test since the helper's ended state does not resume.

### Size (round 2)

About 120 production lines added and 25 removed (14 of them the status function moved to `ui/cards/stem-status.ts`) in six files, against the brief's ~150; the third fix (HTDemucs) is not built. 190 test lines more than the fixes' hunks, plus the pipeline helper's frozen-context model.

### Review (round 2)

Reviewer (Opus) 0 must-fix, 6 should-fix, 3 nit; skeptic (Opus) 7 confirmed, 1 plausible, 1 refuted, 4 new.

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
| S2: pause, play, pause before a tick left the context running, heard with no end, the line drained (hidden tab, media keys) | should-fix (skeptic: high) | confirmed (probe, D 6 s: heard while paused, wiggle held, analysisBlocked after the play) | fix commit after 299e0e48e: suspend on every pause from playing, resume on every play, `heardAt` needs `!frozen`; test failed before |
| S1: a native play skipped the resume when the state still read running, then the suspend landed | should-fix | plausible (Chromium sets state synchronously, others later) | same commit; late-settling fake test failed before |
| S3: a rejected suspend left frozen with no deadline | should-fix | confirmed, low (unreachable: clear flushes before close) | same commit: falls back to the tail; test failed before |
| S4: a flush per seeking event in a scrubber drag | should-fix | confirmed | same commit: once per gesture until `seeked`; test failed before |
| S5: seek and pause wording missing from the specs | should-fix | confirmed | docs commit (routing spec seek row, architecture §2, stale pause-tail wording N2/X1) |
| S6: the fake context too ideal, no seek-while-playing test | should-fix | confirmed, overstated | tests for S1-S4 above (late-settling and rejecting fakes); seek-while-playing counted by flushes |
| N1: "behind: 0.0 s lost" | nit | confirmed | same commit (>= 50 ms) |
| N3: lostMs for errored runs | nit | refuted as worded (the error path posts no lostMs) | - |
| X3: an errored run leaves the window's loss undercounted | nit | confirmed | open |
| X4: Off clears loadFactor, not lostMs | nit | confirmed, no visible effect | open |
| X2: Safari's 'interrupted' state not resumed on a native play | low | plausible | open (the resume is unconditional now) |
| HTDemucs speed (round 2b: ea0f2b1e5): reviewer 0 must-fix, 3 should-fix, 4 nit; skeptic: nothing must-fix | - | frames claim could not separate settings (narrowed); test had no lower bound (now pins [3,6,...,18], fails on 1, 2, 21, 22); docs missing; wasted yield after the last piece; doc comment placement | 7ac3b0c61 |
| HTDemucs every-3 margin thin (7.08 s worst vs 7.45 s) | minor | plausible | open (documented; 21 is the roomier setting, frames unmeasured for a GPU-bound scene) |
