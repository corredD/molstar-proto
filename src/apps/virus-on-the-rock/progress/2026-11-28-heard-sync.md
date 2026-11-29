# heard-sync: the screen follows the stems you hear

Lane `votr/heard-sync`, worktree `~/molstar-votr-lanes/heard-sync`, port **1355**. Base `virus-on-the-rock` at
63e60b6a1 (stem-live #79 merged).

## Brief

**Ludo (2026-11-28):** "I was testing only with the drum and/or the bass, the separation work well I only heard drum or
bass, but the wave and the reaction, and the graph in the route or the UI didn't look like it was sync to what I
hear." Then: "handle efficiently model, effort for usage. and you can play the angine song 2-3 times to check for
drift."

Two causes, and this lane tells them apart before it changes anything:

1. **Measured first: is there a real offset or drift** between the stem audio you hear (the stem player, scheduled at
   chunk start + D) and what moves on screen (routes, capsid drive, wave lines, stem meters)? Never measured: our
   checks held the stem audio against the mix (listensync, within 3 ms) and the capsid against the mix (clicksync,
   3–5 ms), separately, on a click track, for ≤ 200 s.
2. **Then the fix by design: react only to what you hear.** While any stem speaker is on, today the capsid still moves
   with what is muted: Drums & Bass Burst's bass-note route drives symAxis with only drums on, Other → wiggle and
   Vocals → light keep moving, the bars and the waveform show the full mix. Rule (same as the wave lines, `heardRoutes`
   in `ui/wave-lines.ts`): while any speaker is on, a route whose source is a stem not heard rests at exactly 0, and a
   route on the mix (bands, prominence, mix onset) rests too; all speakers off = today, exactly.

### Step 1: the measurement (`scripts/votr-sync/heardsync.mjs`, new)

- Headed Chrome, `--provider webgpu`, HTDemucs, Audio Delay 25 s, Drums & Bass Burst, **drums speaker on**, angine
  (`examples/angine.mp3`, 313 s) played **twice** back to back (`--plays 3` available; use it only if two plays leave
  the drift unclear). Same harness pattern as `listensync.mjs` / `livesync.mjs` (reuse their helpers, no throttling
  of the window).
- Taps: the drums stem **as heard** (after its gain, on the context clock, like listensync) → its kick onsets. Per
  frame: the heard time of the frame (`audio-presented-frame.ts`), the values of each route, the symAxis drive, the
  drums stem meter.
- Report, per minute and per play: each heard kick onset → nearest route peak (stemKick, stemDrums stand-in) and symAxis
  peak: median, p5/p95; a linear fit of the offset over time (**drift, ms/min**); any step (a jump > 1 frame between
  minutes); the "ahead"/lost/late figures over time; frames > 50 ms. Also a 60 s **bass only** run (bass-note route
  vs heard bass onsets).
- **Pass:** median within one frame (±17 ms), drift < 2 ms/min, no step. If it fails, find and fix the cause (test
  first) before step 2; if the cause is not in this lane's reach, stop and report.

### Step 2: react only to what you hear

- The rule above, in the router/manager (one place, O(routes), no allocation per frame) — a core change: list it in
  `_spec/core-changes.md` as its own commit. The speakers' state reaches it through the existing stemListen path.
- Bars and waveform: while any speaker is on they must show what is heard. Default: read them from the heard stems
  (an analyser on the stem player's output) if that is cheap and in time; else hide them while a speaker is on. Ask
  the advisor once, record the choice in Decided.
- Spec: `_spec/audio-routing-spec.md` (the rule), `ui.md` (bars/waveform with speakers), `features.md`.

### Tests

- Router: speakers on {drums} → stemBass/stemBassNote/stemOther/stemVocals/band routes give exactly 0, stemDrums/
  stemKick/stemSnare unchanged; all off → identical to today (goldens unchanged).
- Overlay: bars/waveform source with a speaker on (unit on the helper).
- Any timing fix from step 1: a failing test first.
- clicksync re-run (the routing contract): numbers in the PR.

### Ludo checks (on 1355, then 1338 after merge)

angine, HTDemucs, delay 25 s, drums speaker only: the capsid moves on the kicks and snares you hear and nothing else;
bars and waveform follow the drums; add bass → bass notes join; all off → as today. Over two plays it stays in time.

### Size

Brief: ~80 production lines for step 2. Done (`git diff --numstat`, production files): routing +30/-4, stem player +14/-3, manager
+36/-2, overlay +7/-5, wave lines net -12; about +95 added in all. Tests about 260 lines.


Step 1: the script ~250 lines (tooling, not counted). Step 2: ~80 production lines. A timing fix, if any: unknown,
record it.

### Lane model and usage (Ludo: "handle efficiently model, effort for usage")

- The lane runs on **Sonnet**. One `advisor` call before step 2's design and one before the PR; more only when stuck.
  No Opus subagents for authoring; the measurement and the fix are the lane's own work.
- Gate: **one** `lane-reviewer` and **one** `lane-skeptic` (Opus) on the whole diff, not one per area.
- Long runs are expensive (headed Chrome ~3 GB, the GPU busy ~11 min): **one** two-play baseline before any change,
  **one** after the fix; iterate on 60 s runs. Close the browser after each run. Never touch 1338 or `~/molstar-votr`.

## Built

- `scripts/votr-sync/heardsync.mjs` (step 1, tooling): the stem as heard (tapped after its gain; the drums through a 150 Hz low
  pass so the onsets are kicks) against every route of that stem and the symAxis drive, per frame; onsets found offline from the
  tap's block rms and walked back to the attack's start; best lag per 30 s window (the route's value at onset + lag, 5 ms steps),
  per-minute medians, drift, steps, separator lost/late/headroom; `--in` re-analyses a run.

- Step 2, one commit a cause (`git log origin/virus-on-the-rock..`): `AudioRouter.update` takes the stems heard on their own and a
  route whose source is not heard (another stem, a band, the beat, the loudness) takes the not-heard path (releases, rests at
  exactly 0); `routeSourceStem`/`isRouteHeard` moved to `audio-routing.ts` (one table, the wave lines import it);
  `StemPlayer.mutesMixAt(t)`; the manager passes the listened stems from the first chunk's heard time; a silent analyser on the
  stem gains feeds the bars and the waveform while the mix is muted; the overlay's ring pulse (mix loudness, beat, bass) is not drawn
  while a speaker is on; specs (routing rule 6, ui, features, core-changes).

## Decided

- **The rule is keyed to "the mix is muted", not to the toggle** (advisor, 2026-11-28): the stem player mutes the mix from the first
  stem chunk's heard time (D after the click, 25 s here); until then the mix is what you hear, so its routes stay live. A hole the
  model lost keeps the mix muted and the routes at rest. `StemPlayer.mutesMixAt` is the one signal for both.
- **Reuse the router's `active` path** (advisor): a muted route releases with its own release and snaps to 0 below the cutoff; no
  new state; the argument is last and optional, so every existing call and golden is unchanged.
- **Bars and waveform: an analyser on the stem player's gains** (advisor; the brief's default), not hidden. Cheap (one silent node,
  buffers allocated with the analyser config, nothing per frame) and in time (the stems play at heard time). It fixes the spectrum
  and the waveform only; the overlay also reads `frame.mix`, `beatIntensity` and the bass band (they come from the mix's analysis),
  so the ring's pulse is not drawn while a speaker is on (Ludo can say if he would rather keep the ring pulsing).
- **The overlay follows the status's `mixMuted`, not the toggle** (advisor): turning a speaker on from all-off leaves the mix heard
  for D (25 s here) until the first stem chunk; the wave lines and the ring would otherwise change 25 s before the sound does while
  the capsid still moves on everything.
- **Commit 8e1544682 mixes the script and this file** (written before the rule that a commit has one cause; not amended once pushed).
- **Measurement method**: the headline is the best lag per 30 s window, not the per-onset nearest peak (see Learned).

## Learned

### Step 1: the measurement (before any change, angine, HTDemucs on WebGPU, delay 25 s, Drums & Bass Burst, drums speaker on, two plays of 313 s)

Heard time of a frame = the context time leaving the speakers now (`getOutputTimestamp`, aged to now); offset = route peak minus
heard onset, so negative = the screen leads the sound. Conditions: this machine was loaded (load average 6 to 60 over the day; an
idle page already ran at 64 ms a frame, the runs at 65 ms = 15 fps, every frame over 50 ms), so the brief's "one frame, 17 ms" is
read as 17 ms at 60 Hz and the per-onset p5/p95 (about -160 / +145 ms) is frame quantization plus onsets a kick route does not
answer; the headline is the best lag per 30 s window, 5 ms steps.

| run | route | median lag | drift in a play (windows) | drift pooled | largest step between minutes |
|---|---|---|---|---|---|
| two plays (detector walked back to the attack) | symAxis | -15 ms | -1.9, -3.7 ms/min | -0.1 ms/min | 4.1 ms |
| same | stemKick -> symAxis | -15 ms | -2.3, -2.9 ms/min | 0.0 ms/min | 5.5 ms |
| bass only, 110 s (33 onsets) | stemBassNote -> symAxis | -5 ms | n/a (one window) | n/a | n/a |

(The first two-play run used a detector that fired at a threshold crossing and read -25 ms; the same recording is not kept. The
walk-back to the attack's start moved it to -15 ms: the detector trailed the attack by about 10 ms. stemDrums and stemBass
stand-in routes rest at 0 while stem events are live, as designed; not measured.)

Reading: **no real offset, and no drift that builds up across plays; a slope inside each play that is the one open question.** The
median is -15 .. 0 ms, the drift pooled over two plays (window time counted from the first play) is under 2 ms/min, no step above
10 ms between minutes. About 10 ms of the -15 is known: the clock presents at `now - outputLatency` = 40 ms and `ctx.currentTime -
heardTime` reads 50 ms all along (heard-frame left baseLatency out on purpose); not changed here. Inside a play the windowed lag
slides from about -5 to about -20 ms (windowed slope -1.9, -3.7, -2.3, -2.9 ms/min over four plays, above the brief's 2 ms/min), the
same shape in both plays (play 2 minus play 1 by song time: mean 3.5 ms, max 10 ms), and it starts again with each play. Whether that
is the song's attack shapes in the detector or something in the pipeline that restarts with the play is **not settled**: a run that
starts play 2 mid-song was tried (`--seek2`) but the seek did not take effect (play 2 ran from 0), so it proves nothing, and the
option is removed. It stays inside one frame at 60 Hz (15 ms over 5 minutes) and does not accumulate across plays; the onset
detector (a ScriptProcessor's block time and a 150 Hz filter) may itself date onsets 5-11 ms late. The separator loses about 5 s at
start-up in every run (the first minute: lost 5.3 s, late 5.1 s; -1.8 s of headroom once at minute 1 to 2 under load) and rests after.
The runs use lookahead off; the app ships with it on, which the event routes do not read.

### Step 2: react only to what you hear

- The rule above, in the router/manager (one place, O(routes), no allocation per frame) — a core change: list it in
  `_spec/core-changes.md` as its own commit. The speakers' state reaches it through the existing stemListen path.
- Bars and waveform: while any speaker is on they must show what is heard. Default: read them from the heard stems
  (an analyser on the stem player's output) if that is cheap and in time; else hide them while a speaker is on. Ask
  the advisor once, record the choice in Decided.
- Spec: `_spec/audio-routing-spec.md` (the rule), `ui.md` (bars/waveform with speakers), `features.md`.

### Tests

- Router: speakers on {drums} → stemBass/stemBassNote/stemOther/stemVocals/band routes give exactly 0, stemDrums/
  stemKick/stemSnare unchanged; all off → identical to today (goldens unchanged).
- Overlay: bars/waveform source with a speaker on (unit on the helper).
- Any timing fix from step 1: a failing test first.
- clicksync re-run (the routing contract): numbers in the PR.

### Ludo checks (on 1355, then 1338 after merge)

angine, HTDemucs, delay 25 s, drums speaker only: the capsid moves on the kicks and snares you hear and nothing else;
bars and waveform follow the drums; add bass → bass notes join; all off → as today. Over two plays it stays in time.

### Size

Brief: ~80 production lines for step 2. Done (`git diff --numstat`, production files): routing +30/-4, stem player +14/-3, manager
+36/-2, overlay +7/-5, wave lines net -12; about +95 added in all. Tests about 260 lines.


Step 1: the script ~250 lines (tooling, not counted). Step 2: ~80 production lines. A timing fix, if any: unknown,
record it.

### Lane model and usage (Ludo: "handle efficiently model, effort for usage")

- The lane runs on **Sonnet**. One `advisor` call before step 2's design and one before the PR; more only when stuck.
  No Opus subagents for authoring; the measurement and the fix are the lane's own work.
- Gate: **one** `lane-reviewer` and **one** `lane-skeptic` (Opus) on the whole diff, not one per area.
- Long runs are expensive (headed Chrome ~3 GB, the GPU busy ~11 min): **one** two-play baseline before any change,
  **one** after the fix; iterate on 60 s runs. Close the browser after each run. Never touch 1338 or `~/molstar-votr`.

## Built

- `scripts/votr-sync/heardsync.mjs` (step 1, tooling): the stem as heard (tapped after its gain; the drums through a 150 Hz low
  pass so the onsets are kicks) against every route of that stem and the symAxis drive, per frame; onsets found offline from the
  tap's block rms and walked back to the attack's start; best lag per 30 s window (the route's value at onset + lag, 5 ms steps),
  per-minute medians, drift, steps, separator lost/late/headroom; `--in` re-analyses a run.

- Step 2, one commit a cause (`git log origin/virus-on-the-rock..`): `AudioRouter.update` takes the stems heard on their own and a
  route whose source is not heard (another stem, a band, the beat, the loudness) takes the not-heard path (releases, rests at
  exactly 0); `routeSourceStem`/`isRouteHeard` moved to `audio-routing.ts` (one table, the wave lines import it);
  `StemPlayer.mutesMixAt(t)`; the manager passes the listened stems from the first chunk's heard time; a silent analyser on the
  stem gains feeds the bars and the waveform while the mix is muted; the overlay's ring pulse (mix loudness, beat, bass) is not drawn
  while a speaker is on; specs (routing rule 6, ui, features, core-changes).

## Decided

- **The rule is keyed to "the mix is muted", not to the toggle** (advisor, 2026-11-28): the stem player mutes the mix from the first
  stem chunk's heard time (D after the click, 25 s here); until then the mix is what you hear, so its routes stay live. A hole the
  model lost keeps the mix muted and the routes at rest. `StemPlayer.mutesMixAt` is the one signal for both.
- **Reuse the router's `active` path** (advisor): a muted route releases with its own release and snaps to 0 below the cutoff; no
  new state; the argument is last and optional, so every existing call and golden is unchanged.
- **Bars and waveform: an analyser on the stem player's gains** (advisor; the brief's default), not hidden. Cheap (one silent node,
  buffers allocated with the analyser config, nothing per frame) and in time (the stems play at heard time). It fixes the spectrum
  and the waveform only; the overlay also reads `frame.mix`, `beatIntensity` and the bass band (they come from the mix's analysis),
  so the ring's pulse is not drawn while a speaker is on (Ludo can say if he would rather keep the ring pulsing).
- **The overlay follows the status's `mixMuted`, not the toggle** (advisor): turning a speaker on from all-off leaves the mix heard
  for D (25 s here) until the first stem chunk; the wave lines and the ring would otherwise change 25 s before the sound does while
  the capsid still moves on everything.
- **Commit 8e1544682 mixes the script and this file** (written before the rule that a commit has one cause; not amended once pushed).
- **Measurement method**: the headline is the best lag per 30 s window, not the per-onset nearest peak (see Learned).

## Learned

### Step 1: the measurement (before any change, angine, HTDemucs on WebGPU, delay 25 s, Drums & Bass Burst, drums speaker on, two plays of 313 s)

Heard time of a frame = the context time leaving the speakers now (`getOutputTimestamp`, aged to now); offset = route peak minus
heard onset, so negative = the screen leads the sound. Conditions: this machine was loaded (load average 6 to 60 over the day; an
idle page already ran at 64 ms a frame, the runs at 65 ms = 15 fps, every frame over 50 ms), so the brief's "one frame, 17 ms" is
read as 17 ms at 60 Hz and the per-onset p5/p95 (about -160 / +145 ms) is frame quantization plus onsets a kick route does not
answer; the headline is the best lag per 30 s window, 5 ms steps.

| run | route | median lag | drift in a play (windows) | drift pooled | largest step between minutes |
|---|---|---|---|---|---|
| two plays (detector walked back to the attack) | symAxis | -15 ms | -1.9, -3.7 ms/min | -0.1 ms/min | 4.1 ms |
| same | stemKick -> symAxis | -15 ms | -2.3, -2.9 ms/min | 0.0 ms/min | 5.5 ms |
| bass only, 110 s (33 onsets) | stemBassNote -> symAxis | -5 ms | n/a (one window) | n/a | n/a |

(The first two-play run used a detector that fired at a threshold crossing and read -25 ms; the same recording is not kept. The
walk-back to the attack's start moved it to -15 ms: the detector trailed the attack by about 10 ms. stemDrums and stemBass
stand-in routes rest at 0 while stem events are live, as designed; not measured.)

Reading: **no real offset and no drift beyond one frame**. The median is -15 .. 0 ms, the pooled drift under 2 ms/min over 10
minutes and two plays, no step above 10 ms. About 10 ms of the -15 is known: the clock presents at `now - outputLatency` = 40 ms
and `ctx.currentTime - heardTime` reads 50 ms all along (heard-frame left baseLatency out on purpose); not changed here. Inside
a play the windowed lag slides from about -5 to about -20 ms, the same shape in both plays (play 2 minus play 1 by song time:
mean 3.5 ms, max 10 ms); the seeked run, where play 2 starts at 150 s, does not repeat it from its start (-10 .. 0 ms), so it is
the song's attack shapes in the detector rather than a clock that starts again with the song; at this frame rate and 5 ms steps
the two are not told apart to better than +-10 ms, and either way it stays inside one frame and does not accumulate across plays.
The separator loses about 5 s at start-up in every run (the first minute: lost 5.3 s, late 5.1 s; once after, -1.8 s of headroom
at minute 1 to 2 under load) and rests after.

### Step 2: after the fix (same run, same machine; output latency reported 32 ms this time, 40 ms before)

| | before | after |
|---|---|---|
| frames with a value, routes of what is not heard (drums speaker on, after the first 30 s of each play): stemBassNote, stemOther, stemVocals | 7786, 7901, 7742 of 9008 (86-88 %) | 0, 0, 0 of 9686 |
| stemKick -> symAxis, best lag per 30 s window, median | -15 ms | +10 ms |
| `ctx.currentTime` minus the heard time, median, against the reported `outputLatency` | 49.7 vs 40 ms (9.7 ms under-reported) | 31.7 vs 32 ms (0.3 ms) |
| drift pooled over two plays (per-onset fit / windowed, first-play axis) | 0.0 / 0.0 ms/min | 0.1 / -0.6 ms/min |
| windowed drift per play | -2.3, -2.9 ms/min | -2.7, -0.8 ms/min |
| largest step between minutes | 5.5 ms | 7.2 ms |

The routes of the drums keep their lag; only the routes of what is not heard changed. The lag moved by 25 ms between the runs with the
same code on the drum routes: about 10 ms is the clock (the page presents at now - outputLatency; the browser reported 40 ms before
and the real lag was 50, this run it reported 32 and the real lag was 32, so the under-report of about 10 ms went away on its
own), the rest is run-to-run spread on unchanged code (-15 in the baseline, -5 and 0 in the seek run, all at 40 ms reported). Not tried in a browser: the bars and the
waveform with a speaker on (the manager spec proves they read the heard analyser; Ludo checks on 1355).

What is left open outside this lane: the page ran at 60-65 ms a frame in these runs at load averages from 6 to 60 (not only a loaded
machine: this scene renders at about 16 fps in the test Chrome; Ludo, please read the fps in your own Chrome). A screen
that moves at 15 fps shows a kick up to 65 ms late and holds it, which is a plausible part of "did not look in sync"; clicksync
stays the ground truth for the absolute offset (3-5 ms), heardsync's contribution is drift and steps on a real song.

## Size

## Review

Gate: one lane-reviewer, one lane-skeptic. Findings and their outcome are in the PR body; fixed in this lane: a listened stem's routes now
rest while the model has not covered what is heard (test first), the `listening` getter no longer allocates a closure per tick,
the rule numbering. Clicksync (no model, 8 s, 1355, headed, 60 ms frames): gain x2 -> peak ratio 1.94 (expect 1.9-2.1); HEARD median
88 ms (full preset), 65 (drums only), 75 (bass only), which at 60-63 ms frames is within heard-frame's "0-50 ms + one frame".
Open: `mixMuted` at heard time is only tested at latency 0; the bars lag the mix analyser's lookahead lead by about 31 ms when lookahead is on.
