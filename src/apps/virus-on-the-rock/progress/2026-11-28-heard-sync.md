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

Step 1: the script ~250 lines (tooling, not counted). Step 2: ~80 production lines. A timing fix, if any: unknown,
record it.

### Lane model and usage (Ludo: "handle efficiently model, effort for usage")

- The lane runs on **Sonnet**. One `advisor` call before step 2's design and one before the PR; more only when stuck.
  No Opus subagents for authoring; the measurement and the fix are the lane's own work.
- Gate: **one** `lane-reviewer` and **one** `lane-skeptic` (Opus) on the whole diff, not one per area.
- Long runs are expensive (headed Chrome ~3 GB, the GPU busy ~11 min): **one** two-play baseline before any change,
  **one** after the fix; iterate on 60 s runs. Close the browser after each run. Never touch 1338 or `~/molstar-votr`.

## Built

## Decided

## Learned

## Size

## Review
