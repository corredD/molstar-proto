# Current

What is in flight, one line a lane, linking to its progress file. Only the coordinating session (the main checkout,
`~/molstar-votr`) edits this file (How we work). What was built is the dated files beside it; what is not built is the
queue ([TODO.md](../TODO.md)).

## In flight


## Waiting on Ludo

- **perf-overnight** ([PR #87](https://github.com/corredD/molstar-proto/pull/87), [progress](2026-11-30-perf-review.md)): playback 40 → 60 fps on Machinery of Life, no redraw when paused, the beat detector no longer resets every cycle step; check the overlay look live. P1 (`approximate` spheres, HIV 53 → 19 ms) is a look call.
