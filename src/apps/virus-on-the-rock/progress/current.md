# Current

What is in flight, one line a lane, linking to its progress file. Only the coordinating session (the main checkout,
`~/molstar-votr`) edits this file (How we work). What was built is the dated files beside it; what is not built is the
queue ([TODO.md](../TODO.md)).

## In flight

## Waiting on Ludo

- `route-shaping`: PR #82 ([record](2026-11-29-route-shaping.md); port 1357). Proposals 1-4 and the scorer reads Who
  routes. Ludo decides: Phrase Tour's camera now steps on sections only (none on most clips); the pitch range 110-3520 Hz.
- `tempo-bar`: PR #83 ([record](2026-11-29-tempo-bar.md); port 1358). Tempo tracker, Beat LFO, bar phase, camera on
  bars under a lock. Merges after #82 (Phrase Tour's camera step overlaps). Open: lock needs ~60 fps; breakdowns > 2.5 s stop the bar turns.
- `flux-hpss`: PR #84 ([record](2026-11-29-flux-hpss.md); port 1359). Onset (flux), Percussive, Harmonic sources; no
  preset changed. Ludo decides: Burst's no-stems hit on the flux onset (12 goldens). Merges after #83 (frame scalars overlap).
