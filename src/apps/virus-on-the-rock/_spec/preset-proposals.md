# Proposals: what the routes cannot say yet

The presets and sources that exist now are the tables of [motion-registry.md](motion-registry.md); this page keeps the proposals.

Lane `votr/presets`, 2026-11-28. Nothing here is built. Each proposal is a menu item for Ludo: pick, and it becomes
its own lane. Ranked by look-per-line (what a viewer sees, over production lines). Evidence for each idea is in
[preset-research.md](preset-research.md) (entry numbers in brackets); the "enables" column names the preset or look
that needs it. Sizes are production lines, tests not counted, read from the code of `audio-routing.ts`,
`audio-reactor.ts` and `cpu-channels.ts` at 7c5229456.

| Rank | Proposal | Size | Enables |
|---|---|---|---|
| 1 | Pitch source (the dominant frequency) | ~12 | colour that follows the melody |
| 2 | A soft knee for Loudness (vs. the song) | ~8 | the song-relative reading the research asks for, without its clamp |
| 3 | Section source (short average over long) | ~60 | camera and colour that move on a build or a drop |
| 4 | Attack on a route (an envelope follower) | ~40 | smooth swell on sustained sources, no more instant rise on a held note |
| 5 | Tempo and a beat-locked LFO source | ~110 | sway that stays in time through a quiet passage |
| 6 | Bar phase source (a 4-beat sawtooth) | ~40 | downbeat-aligned cycles, a camera step on the bar |
| 7 | Flux onset and a percussive / harmonic level | ~120 | hits on music with no stems; ambient and classical that react to the harmonic part |

## 1. Pitch source (the dominant frequency) as a route source

- **What it looks like.** The hue of the capsid follows the melody: a rising line turns it through the spectrum, a
  low drone leaves it warm. Synesthesia has the same idea in its dominant-frequency-style uniforms [A3]; MilkDrop
  presets use the mid band for it [A1].
- **Why it is cheap.** The reactor already computes `dominantFrequencyNormalized` (0-1, `audio-reactor.ts:32`), and
  the manager hands it to the shaders (`animation-loop.ts`), but `toRouteSource` maps it to `midsTreble`
  (`audio-reactive-presets.ts`) and the router cannot read it.
- **The change.** Add `['dominantFrequency', 'Pitch (dominant frequency)']` to `AudioRouteSources` and one `case` in
  `getAudioRouteSourceValue` (`audio-routing.ts`, ~3 lines); a smoothing release on the route does the rest; no
  route in a preset needs the old mapping. A saved set with the unknown name loads as before. ~12 lines with the
  label and the preset-side `toRouteSource` fix. Touches `audio-routing.ts` (the heard-sync lane's file): its own
  small commit after that lane merges.
- **Enables.** `Spectral Garden` could swap its band-driven hue for it; `Watercolour` (hue from the melody).

## 2. A soft knee for Loudness (vs. the song)

- **What the scorer found.** `songLoudness` reads the loudness against its 8 s average and clamps at twice that
  average (`input = min(1, raw / (2 * average))`, `audio-routing.ts`). On five real clips and two synthetic ones of the sweep it
  sat at that clamp 10-82 % of the music (13-30 % on steady pop and rock, 25-67 % on speech and the short
  AudioMOM clips, whose average has not settled), with a release of 150 ms to 1.5 s, and held for 0.5 s or more
  12-53 % of the time. A route on it looks pinned at full on loud sections. The five new presets therefore read a
  band through the Log curve instead (0 % pinned on every clip).
- **The change.** A source `Loudness (vs. the song, soft)`: `input = r / (1 + r)` with `r = raw / average`, which
  reads 0.5 at the average, 0.67 at 2x and never clamps (~8 lines in `AudioRouter.update`, next to the
  `songLoudness` branch; the old source stays, so no golden moves), a test that a 4x burst reads 0.8 not 1 and a
  steady track reads 0.5.
- **Enables.** The MilkDrop reading of the research (A1, B5) in presets: a camera that opens on loud passages only.

## 3. Section source: the loudness now against the last bars

- **What it looks like.** A drop: the camera pushes in once, the colours turn, the virus opens wide for a bar; a
  breakdown: everything calms and the camera drifts back. Between sections it does nothing. Max Cooper's *Order
  from Chaos* is built on emergence over a track [R5]; Synesthesia's `Intensity` builds toward 1 over a song [A3];
  Foote's novelty finds boundaries as a contrast between the past and the future of a self-similarity matrix [B4].
  DJs phrase in 8, 16 or 32 bars [R22].
- **The change.** A source `Section (change)`: a short average (1.5 s) over a long one (12 s) of the loudness,
  `clamp((short / long - 1) / 0.5, -1, 1)` kept positive (a rise) or its negative (a fall) by a second source
  `Section (fall)`. State per route is already kept (`RouteState`); two exponential averages added there, the source
  read in `AudioRouter.update` next to the `songLoudness` branch (`audio-routing.ts`, ~30 lines), labels and the
  `Camera step` target reading it with a longer release (~5); the target turns only on every 16th rise (`CameraStepEvery`, `cpu-channels.ts:28`), so a section source also needs a step mode that turns on every rise of its route (~15 lines in `updateCameraStep`), a test on a synthetic build and drop (a quiet 20 s then
  a loud 20 s) that the source fires once and rests (not counted in the size).
- **Enables.** `Phrase Tour` (a colour turn per section on top of its camera step every 16th rise); Random (a new virus on a drop, as a later
  lane).

## 4. Attack on a route (an envelope follower)

- **What it looks like.** A held pad swells in over half a second instead of snapping to full, then falls on its
  release; a hit stays instant (attack 0). TouchDesigner's audio components give a fast attack for impact and a smooth
  decay for flow [A4]; Resolume users low-pass the FFT for the same reason [A5].
- **The change.** `attackMs` on the route (default 0 = today's instant rise), saved and loaded with the others
  (`draftFromUnknown`, `audio-routing.ts`, ~15), the rise in `AudioRouter.update` becomes
  `value + (target - value) * (1 - exp(-dt / attack))` when `attackMs > 0` (~4), the route editor's field in
  `ui/cards/` (~20), a test that attack 0 gives the old numbers exactly (the goldens) and attack 400 ms reaches 63 %
  in 400 ms (~6).
- **Rule check.** Rule 2 of the routing spec (shaping is opt-in, per route; the defaults are the old behaviour) holds.
- **Enables.** `Soft Focus`, `Phrase Tour` and the colour/camera routes: a rise over 300-800 ms with a release of
  2-3 s, which today's instant rise plus a long release cannot make (it holds the peak: the scorer's "pinned").

## 5. Tempo and a beat-locked LFO source

- **What it looks like.** Sway in time with the music even when the kick drops out: the capsid keeps rocking to the
  tempo through a breakdown, locked to the beat when it returns. Synesthesia offers `BPMSin` and `BPMTri` at 1, 1/2,
  1/4 and 1/8 speed, plus a confidence [A3].
- **The change.** A causal tempo estimate: the autocorrelation of the last 6 s of the beat series (`beatIntensity` per
  frame, already in `AudioReactiveFrame`) over lags for 70-180 BPM, a phase from the last strong beat, a confidence
  (the peak over the mean); a new file `audio-tempo.ts` (~60 lines), instantiated by the manager and read
  without allocation (a ring of 400 floats, preallocated). Sources `Beat LFO (1/1)`, `(1/2)`, `(1/4)`: a sine of the
  phase, 0 until the confidence is over 0.3 (~25), the manager's frame carries tempo and phase (~15), the status line
  shows the BPM (~10), tests with the kick track at 100, 120 and 140 BPM and a 5 s silence in the middle (~20).
- **Risk.** Ragtime and rubato lose the lock; the confidence gate makes the source 0 there (the rest of the preset
  still moves). Essentia's own beat trackers need the whole track [B3]; this one is causal and smaller.
- **Enables.** `Heartbeat` with a tempo-locked wiggle; the camera rock locked to the bar.

## 6. Bar phase source (downbeat-aligned cycles)

- **What it looks like.** A cycle that restarts on bar 1: every four beats the capsid opens its symmetry axes in
  sequence (order 5, then 3, then 2), the camera steps on the bar rather than on "every 16th rise" (today's
  `CameraStepEvery` counts rises, no bar tracking).
- **The change.** Needs proposal 5 for the beat times, or the app's `BeatCycle` (`beat-cycle.ts`, which already counts
  kick rises): a source `Bar phase (4 beats)` = the beat count mod 4 plus the fraction to the next beat, as a sawtooth
  0-1 (~20 lines in the cycle, ~10 for the source, ~10 for the camera step to count bars). Downbeat tracking proper
  (Böck 2016 [B3]; "Beat This!" 2024, a model with public weights) is a larger lane (a worker model, ~300 lines) and
  not proposed first.
- **Enables.** `Phrase Tour` on a bar grid.

## 7. Flux onset and a percussive / harmonic level

- **What it looks like.** On music with no stems (the radio): hits that fire on the drum and not on a vibrato; a
  "harmonic" level that moves with a pad or a held vocal and ignores the kick; on ambient and classical the harmonic
  level carries the whole preset. SuperFlux cuts false onsets by up to about 60 % on vibrato [B1]; FitzGerald's
  median-filter split is fast and simple [B2].
- **The change.** In `audio-reactor.ts` (the reactor keeps one spectrum per frame): a max-filtered log-spectral flux
  (~40 lines, a ring of 3 spectra), and a running median across time (harmonic) and across frequency (percussive)
  per band group (~60 lines, preallocated), exposed as `onsetFlux`, `percussive`, `harmonic` on the frame (~10) and
  as sources `Onset (flux)`, `Percussive level`, `Harmonic level` (~10). Cost: about one more pass of the spectrum
  per frame; the rings must be preallocated (the per-frame path allocates nothing, AGENTS.md; no scaling guard exists yet). Rule 1 of the
  routing spec (the signal path is fixed) means this is a decision of Ludo's, not a quiet change: the new sources are
  additions, no existing source moves.
- **Enables.** A stand-in for stems that is better than the band stand-ins: `Drums & Bass Burst` on the radio would
  fire on the drum onsets; `Soft Focus` on ambient.

## Already in the queue or built (not repeated)

- Prominence as a route source: Ludo's decision 13 ([architecture.md §7](architecture.md#7-decisions-ludo-2026-11-26)).
- Audio-driven clock ("time" in Synesthesia): the camera spin already integrates its drive (`cameraSpinAngle`), so a
  spin driven by `songLoudness` is the clock; no new target.
- Duck (sidechain), phrase step, background flash, curves, Hit threshold, stand-ins: built.
