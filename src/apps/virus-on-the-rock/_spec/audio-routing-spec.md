# Audio routing: spec, rules, expectations

The sources and targets the routes name are listed, with their labels and what they do, in [motion-registry.md](motion-registry.md).

Written 2026-11-26 after Ludo found the routes "messy, not synchronized" on a single drums/bass → symmetry-axes route.
This file is the contract: a change to the audio path is checked against the expectations below before it is shown.

## What it is for

One route = one audio source → one visual channel, with a gain, a floor, a release, a curve and a Who. The reference
effect is **Drums & Bass Burst**: drum hits (and the bass) burst the capsid out along its symmetry axes, in time with
the kick. Every other preset or route set must keep that effect possible and unchanged.

## Signal path (the only one)

```
audio element ─► analyser (band envelopes, beat) ─► stems ─► router ─► drives ─► shader uniforms
                 audio-reactor.ts                   │        audio-routing.ts     animation-loop.ts
                 stem separation (optional, delayed)┘
```

- **Stems.** With separation on, the model's levels: each stem in dB under its own running peak. Off: stand-ins from
  the bands. Drums are the kick onset over its 3 s running peak, squared. Bass is max(sub-bass, bass), other is the mean
  of low-mids, high-mids and treble, vocals are the mids. The stand-ins are **raw**, so a level route on them is weak
  (0.01–0.1) on most tracks.
- **A route's source with no model** (no-stems-source, 2026-11-29). A route may carry `noStemsSource` (optional; absent: its
  own source always). While no stem model runs (separation off, or the model loading, warming up or failed) and no stem is
  listened to, the router reads that source in place of the route's own, for everything the route does (Level or Hits, the
  section and song sources, Duck, what is heard). A model running, with or without live events, behind or not: the
  route's own source, exactly as before. The router gets one boolean for it (`stemModel`, the last argument, default true),
  from the manager once per tick; the source changes: its running peak and average start again (a rise on the switch frame reads 0). Saved and loaded with the other fields
  (left out when unset, an unknown source dropped). Drums & Bass Burst's drums route reads `onsetFlux` (Hits mode kept: the
  mode and the threshold are the route's, shared by both sources, so only the current mode keeps the model-on route exact;
  and Level scored 58/8 on angine against 67/26 for Hits, a lower hit rate on four of five clips, 60/11 at threshold 0.3).
- **Stem events** (stem-events, 2026-11-27). With a model that keeps up: kicks, snare/hats and bass notes found in the
  separated drums and bass by the worker, each a value 0–1 (its dBFS within 18 dB under its kind's loud level), read
  on the frame heard nearest to it (t − D, less the presented ring's frame quantization) and 0 on the others. Sources `Kick (stem events)`, `Snare/hats (stem events)`,
  `Bass notes (stem events)`. No model: none, and they read 0 (no band fallback).
- **Tempo** (tempo-bar, 2026-11-29; `audio-tempo.ts`). The manager feeds the detector's raw beat (read against its own
  running peak: its scale is arbitrary) and the audio clock to a tracker; the autocorrelation of the last 6 s, in 10 ms
  bins, over 70-180 BPM every 250 ms gives a tempo and a confidence (0-1), a phase locked loop on the pulses keeps the beat
  count. Sources `Beat LFO (1/1)`, `(1/2)`, `(1/4)` (`0.5 + 0.5 cos` of the phase, 1 on the beat, once per 1, 2, 4 beats) and
  `Bar phase (4 beats)` (a sawtooth 0-1 over beats counted from the lock: "bar 1" is the first counted bar, no downbeat model)
  read 0 without a lock (confidence 0.3, and 55 % of the last ~10 pulses within 0.15 beat of the grid: ragtime does not lock). With no pulse in the last 1.5 s the tempo is held and the phase runs free (a
  breakdown); the first pulse after a gap snaps the phase; 15 s with no pulse lets the tempo go. They are mix sources: not
  heard while a stem speaker is on (rule 6). The camera step counts bars (a turn on the first beat of every 4th, read from the live tracker: the output latency early) while a tempo
  is locked, rises (every 16th) otherwise.
- **Flux and percussive / harmonic sources** (flux-hpss, 2026-11-29). Three more sources from the reactor's spectrum, for music with no stems:
  `Onset (flux)` (a max-filtered log-spectral flux, SuperFlux: a hit or a note onset, little on vibrato), `Percussive level` and
  `Harmonic level` (a median across frequency and across time, FitzGerald; the soft mask splits each band, the level is the rms over
  the bands). They are 0-1, ride the presented frame like the bands (heard-synced), are not stem sources (a stem solo mutes them as it
  mutes the bands), and read 0 in silence. The time median looks back 150 ms (a frame count that follows the frame time, 9 frames at 60 fps), so the harmonic level lags ~75 ms. Additions: no
  existing source moves. `audio-flux-hpss.ts`.
- **Router**, per route:
  1. Raw source value.
  1b. Sources added by route-shaping (2026-11-29), all additions: `Pitch (dominant frequency)`: the loudest FFT bin's
     Hz on a log scale, 110 Hz (A2) to 3520 Hz (A7) as 0 to 1, 0.2 an octave (the reactor's normalized value is a share
     of Nyquist, 0.03–0.07 on a piano line); `Loudness (vs. the song, soft)`: `r / (1 + r)` with `r` the loudness over
     its 8 s average, 0.5 at the average, 0.8 at 4×, never clamped; `Section (rise)` and `Section (fall)`: the
     loudness's 1.5 s average over its 12 s one, `clamp((short / long − 1) / 0.5, −1, 1)` kept positive for the rise,
     negated for the fall. The two averages move only while sound is heard (a silent lead-in is skipped, silence in the song counts), are the mean so far until a window has
     passed, restart on a seek, a stop, a new song or a change of the route's source, and the section sources read 0 for the first 4 s heard. They ignore Level / Hits.
  2. Onset mode only: how much it just rose, over that route's own running peak. Not for the event sources: an event
     is a hit already, and Hits reads it as Level does (normalizing it erased its strength).
  3. Hit threshold `t` (0–0.95, default 0): at or under `t` reads 0, above it `(x − t) / (1 − t)`.
  4. Curve.
  5. `floor + gain × value` while sound is heard (playing, or the stem delay line still draining after a pause or the
     end of the file); once nothing is heard (and before the first play), 0: no floor. A **stand-in** route reads 0
     while stem events are live (as if not heard: it releases), and acts again when they stop.
  6. Rise over `attackMs` (default 0: at once; `v += (target − v) × (1 − e^(−dt / attack))`, 63 % in `attackMs`), fall over `releaseMs`. Once a route acts on nothing (nothing heard, muted, a stand-in while events
     are live), a value released below 1e-3 (`AudioRestCutoff`, Ludo to confirm) is 0: it rests at exactly 0, never a
     denormal tail.
  7. Duck.
  8. Sum per channel, capped at 40.

- **The `motionLoop` target** (the motion loop, 2026-12-01; was `order`, a saved route with `order` loads as it). One
  more drive, `Motion loop` (it also scales the Attract pull: gain = the loop's speed, so a section rise pulls twice as hard), no Who. The loop (Tower, Vortex, Gravity, or Cycle through the three; chosen in Motion
  Targets) **is always on**: it runs at full amplitude, with or without sound, from the moment a kind is chosen (the
  Virus on the Rock app starts on Cycle; the core default is Off, so no other Mol* app draws every frame for it). It has
  its own clock (`MotionLoopClock`, `motion-loop.ts`): `phase += dt speed / period`, the period in seconds, or with a
  locked tempo the nearest whole number of bars. **The route sets the speed, both ways**: `speed = 2^(2 (d - 0.5))`
  with `d` the clamped sum of the routes, so no drive runs at 0.5x, half a drive at normal speed, a full drive at 2x;
  it never stops or reverses, and the clock follows it with a 0.3 s time constant so the phase never jumps. Every part
  is home at phase 0 and 1; a new kind, the next motion of Cycle, or Off take effect only where the phase wraps. Every
  other route keeps acting on top: the shader adds the loop to the matrix the other routes made. A section rise is a
  speed kick (a route from `Section (rise)` to it, as in the Parts presets); it does not advance Cycle, which moves on
  every round. It is a state, not a hit: like Camera step and Duck it is **not ducked**. A running loop redraws every
  frame (it has a time term), so a scene with a loop on is never idle. The layout is the app's (`order-tower.ts`), made at
  every wrap; the per-frame path is O(1) uniforms.

## Rules

1. **The shared signal path is fixed.** Stems, bands and beat stay as committed (HEAD b1cdfbb72). No change to them to
   make one preset look better: every route and every preset reads them.
2. **Shaping is opt-in, per route.** Gain, floor, release, curve (Linear, Log, Exp), mode (Level, Hits), Hit
   threshold, Stand-in, Attack and the `Loudness (vs. the song)` sources act on one route only. Linear, threshold 0 and no
   stand-in are the defaults and are exactly the old behaviour; saved routes without them load so.
3. **Routes have one owner: the user.** Only these replace the routes:
   - a preset chip;
   - the Saved… list (saved sets and the built-in route sets);
   - the route editor;
   - startup, and a shared link opened at startup (`#p=`, `share-link.ts`): it replaces the startup preset, routes and
     motions with the sender's, read through the same route reader as a routing file (`parseAudioRouting`), at most 64 routes.

   Loading a model or a song **keeps** them (`applyAudioPreset(name, 'keep')`).
4. **A route set is routes only.** Loading one does not change the analysis or the motion shapes. A route that is
   added, enabled or retargeted (a new id, or a new target on another motion) onto a motion that is off turns that motion on, once: Atom
   Wiggle for wiggle; Instance Beats for the symmetry axes and the random, axis and normal instance motions; Whole
   Object for object. This holds for every way routes change (the route editor, a loaded set, a preset); a gain, floor
   or curve edit never turns a motion the user turned off back on. One exception, on purpose: a shared link sets the
   routes and then the motion switches of its document, so the sender's off switches hold over what the route follower
   turned on. instanceWave needs no motion. A preset makes no
   route on a motion it turns off.
5. **A non-finite source reads as 0.** One NaN or infinite stem, band, amplitude or beat, or a non-finite `dtMs`, is read
   as 0 where the router reads it, before the song average, onset and curve; the route recovers on the next finite
   frame, as a fresh route would. Nothing else in the route math changes.
6. **React only to what you hear** (Ludo, 2026-11-28, heard-sync). While any stem speaker is on and the stem player has muted
   the mix (from the first stem chunk's heard time; before it the mix is heard and nothing changes), a route whose source is a stem
   not heard (stemBass and stemBassNote with only the drums on, other, vocals) or the mix (bands, beat, loudness, song loudness) is
   not heard: it releases with its own release and rests at exactly 0, as when nothing is heard (`AudioRouter.update`'s `listen`,
   `isRouteHeard`; the same table as the wave lines). Routes of the stems on keep their values; a duck route on a resting source
   ducks nothing. All speakers off (or the model off): today, exactly. The bars and the waveform are read from the stems as heard
   (a silent analyser on the stem player's gains) from the same moment; the wave lines and the ring's pulse (the mix's loudness,
   beat and bass) follow the status's `mixMuted` (the same signal, read at heard time), not the toggle.
7. **No change is shown to Ludo before it passes the expectations below.** Each source edit rebuilds and reloads the
   open page, which stops the song and resets the routes. Do not edit while Ludo is testing.
8. **The colour theme route changes the theme on events, never per frame** (Ludo, 2026-11-30, theme-route). The target `Colors: theme
   (on events)` (`colorTheme`) is a CPU channel with no shader slot, no Who, and not ducked (as the camera step: its edge is absolute);
   its drive is read by `theme-cycle.ts` on each draw and on each status emission. It runs while the sound is **heard** (`heardPlaying`,
   rule 6), not while the play button is on. A change rebuilds the colours of every representation in one commit (measured, headless
   Metal, M1, prod build: 6CGV 15-30 ms; Machinery of Life 200-640 ms in all by theme, spread over frames in chunks of 16 representations with the structure sync held (each commit fires the hierarchy event: 14 full syncs a swap made chunks no shorter), leaving a frame gap of 50-120 ms; Model Index and Residue Name 170-230 ms (a shader variant, a larger palette); one commit was 100-385 ms). So: **Cycle** steps from the theme shown to the next of
   the list (by name, wrapping) on the rising edge of the drive (above 0.5 after it dropped under 0.25); **Pick** spreads the drive (0 to 1) over
   the list, with a margin of 0.15 of a step, applied only when the pick changes. Both wait at least the minimum interval (default 3 s,
   0.5-10 s; never above 2 changes a second, WCAG 2.3.1) since the last change, and none starts while the last is applying or another
   commit runs (an update built before another lands writes that representation's whole params as they were, losing the other's edit): a Cycle edge inside either is dropped; a Pick change
   waits and applies the latest pick once; a change refused is tried again after the interval. The original themes come back when the route is
   removed or turned off, and when the sound stops. A frame allocates nothing (a change allocates its promise). The mode, themes and interval
   are the app's, not saved with a route list.

## Expectations (measured by `scripts/votr-sync/clicksync.mjs`, its generated click track; the offline baseline is `src/mol-plugin-state/manager/_spec/audio-pipeline.spec.ts`)

The click track has one kick every 0.5 s from 0.25 s (120 BPM), `--seconds` + D + 2 s long (8 + 2 by default; D the audio delay, `--delay`), its kick windows on the heard column. Separation is off, the model is the startup
capsid, the run is headless at about 30 fps.

| Expectation | Pass | 2026-11-26 |
|---|---|---|
| kick → symmetry-axes peak against the **media clock** (`audio.currentTime`, ahead of the speakers by the output latency) | for information (the expectation is the heard row) | `data-local/tests/clicksync.mjs`, `kick120.wav`, 2026-11-26: 35–39 ms median (13–65); `scripts/votr-sync/clicksync.mjs`, heard-frame, 2026-11-27: 81 ms median (65..98) (before: 40 ms, 23..58); it grows by the output latency |
| gain × 2 → peak × 2 (`data-local/tests/clicksync.mjs`, `kick120.wav`) | 1.9–2.1 | 1.96 ✔ |
| routes survive a song load (`keep.mjs`) | same routes | same ✔ |
| symmetry axes at rest, 0.4–0.5 s after a kick (Drums & Bass Burst, vitalic.mp3, `data-local/tests/sync.mjs`: local only, not in the repo; `scripts/votr-sync/clicksync.mjs` prints the rest/peak on its click track, the window shifted back by the lead with lookahead) | p10 ≤ 0.1 | 0.08 ✔ |
| kick → symmetry-axes peak, against what is **heard** (`scripts/votr-sync/clicksync.mjs`, generated click track: media time − (ctx.currentTime − getOutputTimestamp().contextTime − the timestamp's age)) | lookahead off: ≥ 0 and ≤ 50 ms + one frame (lookahead on: the next row) | heard-frame, 2026-11-27 (after the gate's fix step), headless, outputLatency 32 ms: full preset 42 ms median (35..67), drums only 38 ms (20..49), bass only 54 ms (35..84), at ~38 ms per frame (limit 88 ms) ✔ (51 / 48 / 57 ms before the fix step). sound-stops, 2026-11-27, headless on a loaded machine: 91 / 76 / 81 ms (full / drums / bass), a rerun 76 / 77 / 89; the base (`votr/overnight`) on the same server at the same hour 92 / 78 / 87 (limit 50 ms + one frame of ~37–40 ms ≈ 87–90 ms): base and lane equal, both at or over the limit in part (full 91 vs 90, x2 93 vs 89 in the lane's first run; base full 92), cause not identified (the frame step is the same as heard-frame's run, staging has no commit since it). **Open**: heard-frame's 42 ms run is not reproduced. Before (staging): full preset 11 ms median (−8..30), drums only 4 ms (−9..24): the drive was read from the analyser, ahead of the speakers by the output latency (−156 ms on AirPlay, review issue 1). The visuals now read the presented frame, the analysis of `currentTime − outputLatency` (`audio-presented-frame.ts`); offline (no tick jitter), latency L shifts the drives by exactly ⌈L / frame⌉ frames (`audio-pipeline.spec.ts`); with tick jitter the presented entry steps one per frame, at most one entry behind that, never ahead (`audio-presented-frame.spec.ts`). The read rule as built (heard-phase, 2026-11-27): the newest entry stamped at or before `currentTime − outputLatency`, never older than the one presented; at a stamp boundary, a read time past the newer entry's stamp by less than min(5 ms, max(3 ms, ½ · the interval before it)), it stays one entry behind, so jitter does not alternate hold and skip; elsewhere it follows the rule; the newest entry is never held back. Simulated (±1.5 ms tick jitter, L = k frames exactly): 0 % holds and skips at 60, 120 and 144 Hz (the quarter-interval rule before it: 0 / 7.3 / 11.2 %), 0.9 % with a noisy outputLatency at 60 Hz (5.7 %), early 0. Ludo's Chrome, 49 ms frames, outputLatency 32 ms, `currentTime` advancing continuously: presented − live 50 / 51 / 53 ms (≈ 95 ms on staging before, a permanent extra frame), heard median 47 / 66 / 58 ms. At 60 Hz with L ≈ 32 ms the gain is small (mean lag 0.79 entry against 0.84 before) |
| kick → symmetry-axes peak against what is **heard**, **lookahead on** with an audio delay D ≥ the lead (lookahead-sync: the analyser reads the source D − lead late, the lead = ½ the reactor's input window + the band attack + the trim; clicksync `--delay 1 --lookahead`) | \|median\| ≤ one frame or 17 ms, whichever is larger (Ludo to confirm, departure h: one frame is impossible for mixed onset and level routes above ~60 Hz); onset routes never more than 2 frames early | lookahead-sync, 2026-11-27. Offline (`audio-pipeline.spec.ts` › lookahead, 16 ms frames, D 1 s, kick track): full preset 0 frames (−1..0), bass only 0 (0..0), drums only −1 (−2..−1), Ambient Pulse wiggle and object 0 (0..1); before 2 / 2 / 1 / 5 frames; latency 32 ms the same; no model (D 0.25 s) full preset within one frame. clicksync, headless, ~36–38 ms frames, outputLatency 24–32 ms, D 1 s: heard median full 9 ms (−8..30), drums only 2 ms (−14..15), bass only 12 ms (−2..30), full × 2 19 ms (−10..31), gain × 2 1.95 ✔; the same run without lookahead (D 0): 51 / 32 / 39 / 46 ms. Rest/peak in clicksync's 0.4–0.5 s window rises with lookahead (median 0.43 / 0.24 / 0.64 / 0.69, max 1.02 / 1.14 / 1.01 / 1.54; without 0.47 / 0.24 / 0.61 / 0.46): the window ends on the next heard kick and the drive now rises the lead before it; offline, 0.35–0.45 s with lookahead reads what 0.4–0.5 s read without (drums only 0.24 vs 0.23). Ludo's Chrome and HTDemucs: not run yet |
| rest after a pause, no delay: every drive and route value exactly 0 (offline, `audio-pipeline.spec.ts` › rest once the sound stops, latency 0; on screen L later) | by frame p − 1 + ⌊max_j τ_j · ln(v_j / 1e-3) / 16⌋ + 1 (p the first paused frame, v_j each route's value on the last playing frame, τ_j its release), and 0 until play; not one frame earlier. Drums & Bass Burst ≤ 2.7 s (wiggle 2.2 at 350 ms) | sound-stops, 2026-11-27: kick track, pause at 3 s: exact 0 after 2064 ms, the formula's frame exactly ✔ (before: 1.5 s after a pause symAxis 0.033 and the wiggle at its 0.2 floor plus a tail) |
| no floor once stopped | the wiggle follows v · e^(−16k/350) from its last playing value, no 0.2; 0 before the first play | sound-stops, 2026-11-27 ✔ (9 digits) |
| pause with a stem delay D (stem-events round 2, Ludo 2026-11-28: "when I click pause, it doesnt pause right away") | the pause suspends the AudioContext: the delay line, the analysis branch and the tap freeze with the clock, nothing is heard at once (heard false on the pause's frame, the drives release by the rest row from the last frame heard), and a play resumes the context and the line where it stopped, heard at once with no priming whatever the pause's length (nothing lost, nothing replayed; the stems are sampled at the clock less D, which stood still). The native controls take the same path (the element's pause and play events). Stop, a new source and Clear still flush; the end of the file keeps its tail (the next row) | stem-events round 2, offline (`audio-pipeline.spec.ts` › a pause suspends the context; the helper's fake context freezes its clock, the delay line and the media while suspended): the context state follows pause and play; D 1 s, a 3 s pause: heard false from the pause frame, true from the play frame, no blocked analysis; the stem samples are the clock less D with none while frozen; the drives equal an unpaused run's to the frame before the pause, then released. With latency L the presented frame stops at once on a pause (the clock stands, `latency()` is 0 while not running) and holds its last entry L after a play |
| seek (the element's controls) with a stem delay D | the line is flushed and the bands and stems restart, once per gesture: D of silence (not heard, no blocked analysis) before the new position is heard; before this round the old position played for D | stem-events round 2, offline (`audio-pipeline.spec.ts` › a seek or a delay change while paused, › seeking events in a row: one flush) |
| end of file with a stem delay D | the drives are those of an unpaused run (`toBe`) for D (lookahead on: until D − lead, the analysis then reads the silence after the stop while the floor holds until D), then the rest row from the values at the last frame heard. Real use: D (6–11 s) + ≤ 2.7 s | sound-stops, 2026-11-27, D = 1 s offline (fake delay node, stub separator), end of file ✔ (and the pause, until stem-events round 2: the row above); the separator samples t − D through the tail, never after |
| clear | every drive, route value and scope slot 0 on the next frame (the router is reset) | sound-stops, 2026-11-27 ✔ |
| stop, a new source | as a pause with D = 0: the delay line is flushed, nothing heard after (browser: no audio after Stop, not checked by hand yet) | sound-stops, 2026-11-27, D = 1 s: releases from the stop frame, no separator sample after ✔; the flush's wiring (`audio-reactive-ports.spec.ts`) ✔ |
| the tail is timed from the stop | heard until the stop (pause / ended event; the first tick not playing as a fallback) + the delay now: a delay raised 1 → 3 s inside the tail moves it; ticks stalled across the stop do not stretch it | sound-stops gate fix, 2026-11-27: D 1 → 3 s at 3.5 s, heard until 6.0 s ✔; ticks stalled 2.5–12 s, pause at 3 s, D 6 s: not heard after 12 s ✔ (before: heard 12.0–17.8 s) |
| a (re)start with an empty delay line (first play, after a flush, after the end of the file's tail has drained) | not heard for D: `analysisBlocked` never raised by that silence, no `heardPlaying`, no floor; D = 0 unchanged; lookahead on: analysed from D − lead (lookahead-sync ✔, offline) | sound-stops gate fix, 2026-11-27: D 6 s from 0, and resumed at 9.5 s after a pause from 2 s: no blocked analysis ✔ (before: blocked 2.5–6.0 s, 11.9–15.4 s); control, silent file D 1 s: blocked from 3 s ✔. A resume after a pause no longer reads the line as empty or full by guess: the context was suspended, the line frozen, so a resume continues it (the open case, a pause of 2 s < P < D raising the block, is gone with the pause tail: stem-events round 2; `audio-pipeline.spec.ts` › an empty delay line is not heard). Not tested offline since the round: the end of the file's tail drained, then a play (the helper's ended state does not resume) |
| a released drive, once nothing is heard | each route value 0 or ≥ 1e-3, never a denormal | sound-stops, 2026-11-27 ✔ (while playing a value can still go denormal on an onset route: invisible, the frame redraws anyway) |
| the clip pass on a paused song | the release passes, one pass that writes the base values back, then no call (`cpu-channels.spec.ts`) | sound-stops, 2026-11-27 ✔ (before: the drive 1.2e-8 at 8 s, a pass every frame) |
| no route on a motion that is off (offline, `audio-pipeline.spec.ts`) | a preset that turns a motion off makes no route for it | met since lane `motions-follow-routes` (it made a route for `ambient-pulse`'s `amplitude → instanceRandom`; the other presets passed) ✔ |
| stem events against the study's reference (`angine.mp3`, the study's HTDemucs stems through the worker core with an identity runner, each model's window and chunk; `stem-study/data/ref.json`, ± one hop) | kicks ≥ 95 % hit, ≤ 5 % extra | stem-events, 2026-11-27: kicks 100 / 0.5 % (HTDemucs), 99.9 / 0.3 % (Spleeter's window), 99.8 / 0.5 % (SCNet's); snare/hats 96.8–98.3 / 2.4–3.0 %; bass notes 99.4–99.6 / 0.9–1.7 % ✔. A 48 kHz context: kicks 99.8–99.9 / 0.6 %, bass notes 99.4–99.6 / 1.0–1.8 %, but snare/hats 84.8–85.9 / 9.0–9.8 % (90.7 / 3.7 % within 30 ms): the worker's linear resampler dulls the 150 Hz–16 kHz band (open). The stems are the reference ones: this measures the detector and the worker's region math, not Spleeter's or SCNet's separation |
| Drums & Bass Burst with stem events, symAxis at 60 fps (the real separator and router; the study's matcher, `stem-events-design/drive_sim.py`) | kicks ≥ 72 % hit, extra ≤ 5 %, valley/peak ≤ 0.30, ρ ≥ 0.35 (the matcher's ceiling is 76.5 % for ideal impulses: a missed kick has a stronger one within 250 ms) | stem-events, 2026-11-27: HTDemucs 77.5 % / 4.8 % / 0.25 / 0.41 ✔ (before: stemDrums Hits + stemBass Level 59 % / 3.5 % / 0.73 / 0.12); Spleeter's window 77.5 / **5.2** / 0.25 / 0.41 (extra over by 0.2 point); SCNet's 77.5 / 4.6 / 0.25 / 0.41. A 48 kHz context (the stems resampled to 48 kHz, the worker's linear resampler back): 77.4 % / 4.8 / 5.1 / 4.7 % false, 0.25, 0.41. Ludo checked the proposed routes on the study page's preview in the viewer: "working nicely". Offline (`audio-pipeline.spec.ts` › stem events): a kick fires symAxis on the frame it is heard ±1 (lookahead off and on, latency 0 and 32 ms); a 6 dB softer kick bursts 0.67 of the loud one; with events live and none, the stand-ins rest and symAxis stays 0 |
| a stem listened to (the mix muted): every route of another stem or the mix is exactly 0, the routes of the stems on unchanged; all off: unchanged | `audio-routing.spec.ts › react only to what you hear`, `audio-heard-routes.spec.ts` (the manager, at the click and after the first chunk) | ✔ |
| the song, a stem model, one speaker on, two plays (`scripts/votr-sync/heardsync.mjs --port <p> --plays 2`, angine, HTDemucs, delay 25 s, Drums & Bass Burst, drums on; `--listen bass` for the bass) | best lag per 30 s window within one frame (17 ms at 60 Hz) of the heard onsets, drift pooled over the plays under 2 ms/min, no step over a frame between minutes; the routes of what is not heard 0 frames with a value after the mix is muted | heard-sync, 2026-11-28, headed Chrome on a loaded machine at 60-65 ms a frame: before -15 ms, 0.0 ms/min, step 5.5 ms, the not-heard routes 86-88 % of frames; after +10 ms (output latency reported 32 ms, 8 ms less), 0.1 ms/min, step 7.2 ms, 0 of 9686 frames |
| no stem model: the goldens unchanged except Burst's drums route (flux onset) | the goldens | stem-events ✔ (the stand-ins act while no events arrive); no-stems-source, 2026-11-29: Burst's drums route reads the flux onset, so the four goldens that run it with no model are re-recorded (burst kick, bass, song, drums-only kick; Burst's kick peak 11.401 → 11.424); with a model every golden is as before |
| Burst without stems, symAxis hits / extra (`PRESET_SCORE=1`, the clips) | the flux onset hits more kicks with fewer extras than the drums stand-in | no-stems-source, 2026-11-29: angine 48/41 → 67/26, vitalic 41/18 → 43/13, maple-leaf 35/4 → 42/3, fip 30/56 → 66/26, plusfm 40/25 → 58/18, momA 39/11 → 41/17, momB 41/14 → 46/17, momC 31/19 → 44/14, momD 32/24 → 44/17, ambient 24/43 → 32/15, speech 28/61 → 34/60; with stems (angine+stems) 94/14 unchanged ✔ |
| kick events → symAxis against what is **heard**, a stem model (`clicksync --stems htdemucs --delay 20 --lookahead`, its "kick events only" rows: the kicks with events live over their whole window) | \|median\| ≤ half a frame; gain × 2 → peak × 2 (1.9–2.1). The drums-only and bass-only rows are stand-ins and read 0 once events arrive | stem-events gate, 2026-11-28, headed Chrome, 48 kHz context, HTDemucs on WebGPU, ~59 ms frames, outputLatency 32 ms: before the fixes 77 ms median (coordinator) and 36 / 57 ms after the first one; after the long-frame fix (2026-11-28): kick events only x1 10 ms (−27..51), x2 1 ms (−26..40), full preset x2 7 ms (−28..46; its x1 run was cold, no kick live), gain × 2 2.00 ✔ (the full preset over every kick 1.06: its x1 run drove the kicks with the stand-ins). Single kicks still land ±50 ms: half a ~60 ms frame plus the frames' unevenness. Cause: a tick read events at t − D and its state was shown ⌈L / frame⌉ frames later, the shift then taken from the loop's dt (capped at 33 ms) instead of the audio clock's step. Offline (`audio-pipeline.spec.ts` › stem events): with constant frames every kick within half a frame at 16–64 ms frames, latency 0–100 ms, the loop's step capped or not; with uneven frames (±20 %) and a clock in 128-sample quanta, within half a frame plus twice the jitter plus a quantum (16.7 ± 3.3 ms frames: ≤ 18.6 ms); a stall (120 ms at 16 ms frames, 180 ms at 59 ms) shows each kick once, late if its frame fell in the stall, never more than half a frame early. A kick whose frame falls in a stall shows on the first frame after it only through its release: a one-frame spike (release 0) is skipped by the ring, as any one-tick value is. The model fell behind part of each run on this machine (separated 96–143 of ~175 frames; with the stream buffer of stem-live 173 of 173, next row) |
| the kick route never goes dead while the audio plays, a stem model (`livesync.mjs --model htdemucs --provider webgpu --delay 25 --seconds 200 --headed`: every stretch over 0.6 s with no kick, named) | no stretch with no kick where the click track has kicks (0 s dead); the headroom does not trend down over the song; the status line says "behind" only for audio really dropped or a run that came after its audio was heard | stem-live, 2026-11-28, headed Chrome, HTDemucs on WebGPU, Audio Delay 25 s, 200 s, load average 4-7: before (code of `votr/stem-listen`) 21 stretches, 38.7 s of 200 s dead, all one cause (the worker lost the audio: 22 of 26 runs); after 0 stretches, 1 run lost 2.3 s (at the start), compute 7.0 s median (98 % of real time), headroom min 2.6 s and 6.4-9.0 s mean in every 25 s, 0 frames over 250 ms. `clicksync --stems htdemucs --delay 20 --lookahead --seconds 12`: kick events only x1 HEARD median -3 ms, x2 5 ms, gain x2 2.00, 21/21 kicks with events live, stems separated 173/173 frames (the model ready before the song plays) |
| tempo of a kick track at 100, 120, 140 BPM (tempo-bar: `audio-tempo-pipeline.spec.ts`, the real manager tick, 16 ms frames; `audio-tempo.spec.ts`, the tracker on frames of 33 ± 8 ms) | the tempo within 2 BPM of the true one from 6 s on; the Beat LFO (1/1) at 0.8 or more on 90 % of the kicks (the kick's frame or the next two); confidence over 0.3 | tempo-bar, 2026-11-29: offline ✔ at 100, 120, 140 (and 75, 90, 128, 150 with kicks jittered 15 ms). Headless Chrome on a click track, `--port 1358`, 38 ms frames (the Heartbeat preset): locked at 3.9 / 3.3 / 3.3 s, max error after 6 s 1.32 / 0.40 / 0.64 BPM, the LFO over 0.85 on 17/17, 9/9, 23/23 later kicks. One cold-page run read 1.78 / 9.0 (never locked before 7 s) / 2.66, not reproduced in three reruns. At frames of 38 ms and 140 BPM the tracker reads 143 on ideal pulses (the frame grid: 2 %) |
| a 5 s silence in the middle of a kick track (same specs) | the tempo kept (within 2 BPM) and the LFO still swinging through the gap; the kicks after it on the LFO's peak from the third one | tempo-bar ✔ offline (gap 12-17 s at 120 BPM); Chrome, gap 7-12 s and 8-13 s: locked on 113/113 and 95/95 gap frames, bpm 120.0-120.1 (118.8 on one run), LFO range 0.00-1.00, 7/7 and 9/9 kicks after the gap on the peak |
| music with no steady beat reads no lock (`audio-tempo.spec.ts` rubato; the local clips: `PRESET_SCORE=1 npx jest src/mol-plugin-state/manager/_spec/audio-tempo-pipeline`) | a lock needs confidence ≥ 0.3 and 55 % of the last ~10 pulses within 0.15 beat of the grid; every beat source reads 0 and the Audio card shows no tempo otherwise | tempo-bar ✔: angine 116 BPM and vitalic 116-117 locked 99 / 100 % of the frames after 10 s (the scorer's own estimate: ~115); Maple Leaf Rag 1 % (on autocorrelation alone it locked 98 % at 77, 116 and 156 BPM in turn); fip 4 %, plusfm 0 % (steady at 99 BPM, but off-beat hits keep 14-52 % of its pulses on the grid), the spoken clips momA-D 0-4 % |
| axes between kicks at 120 BPM, as a share of the peak | for information | `data-local/tests/clicksync.mjs`, `kick120.wav`, 2026-11-26: drums only 24 %, bass only 52 %, full preset 41 %; `scripts/votr-sync/clicksync.mjs`, 2026-11-27: 27 %, 66 %, 47 % (a different click, a 60 Hz decay) |

The last row is the committed behaviour. The drums route has a release of 260 ms and the bass envelope 220 ms, so at
120 BPM the axes are still 24–52 % open when the next kick comes. A shorter release on the route closes them more.

## What went wrong on 2026-11-26 (and is reverted)

1. **Peak-normalized band stems.** This broke rule 1. With it, the symmetry axes at rest went from 0.08 to 0.93 and the
   wiggle median from 0.29 to 2.07: the bass and other routes held everything open, and the kicks drowned. It is
   reverted, and `audio-reactive-animation.ts` is identical to HEAD.
2. **Song and model loads replaced the routes.** This broke rule 3. It was already in the committed code. Since the
   route sets moved to the Saved list, a load wiped a set or a single route that Ludo had built. It is fixed.
3. **Many rebuilds while Ludo was testing.** This broke rule 7.

## Not measured yet

- Sync with separation on, checked in the code only. The analyser reads its own branch (`source → analysis delay
  (D − lead) → analyser → silent sink`, beside `source → delay (D) → mix gain → output bus → speakers` (the bus is also the recorder's tap; the stems join it); lookahead-sync; the mix gain is 1 except while a stem is listened to (stem-listen), when it is 0 and the stems play beside it, started at their start + D), so the bands read what
  is heard, the lead ahead with lookahead on; the stems are sampled at `currentTime − D + max(0, lead − 30 ms)` (the stem
  timeline's frames are stamped at their window's centre: offline, with a stub of its windows and the real
  `StemSeparator.sample`, it runs ≈ 30 ms ahead of the bands, an onset route 8 ms more, a level route 8 ms less; Ludo to
  confirm with HTDemucs, departure a). The click test has not been run with separation on (`clicksync --stems htdemucs`,
  headed Chrome with WebGPU).
- The pixels: the tests read the drives, not the rendered motion.
- The six route sets with separation off: their level routes on bass, other and vocals are weak again. Their gains or
  curves need tuning against this spec, route by route.
