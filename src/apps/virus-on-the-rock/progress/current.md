# Current

What is in flight, one line a lane, linking to its progress file. Only the coordinating session (the main checkout,
`~/molstar-votr`) edits this file (How we work). What was built is the dated files beside it; what is not built is the
queue ([TODO.md](../TODO.md)).

## In flight

- `stem-live` ([brief](2026-11-28-stem-live.md), branch `votr/stem-live`, port 1354): the one branch Ludo tests
  (#76 + #77 + #78); the worker as a stream buffer, every stop of the kick signal named and fixed.

## Waiting on Ludo

- `stem-listen`: PR #78 into `votr/stem-events` (a speaker per stem, heard through the delay; port 1354). Headed:
  HTDemucs drums in time with the mix (median 0.02 ms), SCNet 2.7 ms (seams unmeasured). Open: by ear, the tail
  before a pause or the end, D changed in a pause's drain un-mutes the mix.

- `stem-events`: PR #77 into `votr/lookahead-sync` (retarget to `votr/overnight` once #76 merges). Kick, snare/hat and
  bass-note events from all three models; Drums & Bass Burst hits symAxis on each kick. Open: 48 kHz snare/hats ~85 %
  (the worker's linear resampler), Spleeter 5.2 % false on the drive, by ear. Round 2 on
  the same PR: lost stretches go to the stand-ins, instant pause, HTDemucs yields every 3 pieces (127 % → ~98 %,
  thin margin: worst run 7.08 s of 7.45 s).

- `lookahead-sync`: PR #76 into `votr/overnight` (the analysis reads the delay line ahead; the stem study's two
  fixes; angine.mp3 as an example). Ludo: the "to confirm" list (a)–(i), by ear, then merge.

- The overnight of 2026-11-27: eight lanes merged on `votr/overnight` (#67–#74), one PR into `virus-on-the-rock`
  ([record](2026-11-27-overnight.md#built)). Ludo: the checks by ear listed there, the four "Ludo to confirm" decisions,
  then merge.
