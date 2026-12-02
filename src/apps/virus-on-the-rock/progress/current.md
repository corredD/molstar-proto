# Current

What is in flight, one line a lane, linking to its progress file. Only the coordinating session (the main checkout,
`~/molstar-votr`) edits this file (How we work). What was built is the dated files beside it; what is not built is the
queue ([TODO.md](../TODO.md)).

## In flight

Merge order: #94, then #95 and #96 (both stacked on #94; retarget to `virus-on-the-rock` once it merges). #97 and #98 any time. #96 and #98 both add to `_spec/core-changes.md`: keep both entries.

- title-delay ([PR #94](https://github.com/corredD/molstar-proto/pull/94)): Random per song changes the model when the new song is heard, not the audio delay early.
- random-empty ([PR #95](https://github.com/corredD/molstar-proto/pull/95), [progress](2026-12-01-random-empty.md)): Random draws the new model after a mesoscale scene.
- alphabet-name ([PR #96](https://github.com/corredD/molstar-proto/pull/96), [progress](2026-12-01-alphabet-name.md)): the model's name in protein letters above it, a word a line, every minute; the AUTINLAB greeting once an hour; the alphabet tools (`alphabet/tools/`). Open: digits 2, 4, 5, 8 (Chroma on the workstation), 0 from 4z0c.
- stem-cache ([PR #97](https://github.com/corredD/molstar-proto/pull/97), [progress](2026-12-01-stem-cache.md)): HTDemucs weights in Cache Storage. Open: keep the model loaded while Off, a Clear cached models control, hosting the weights ourselves.
- stem-retry ([PR #98](https://github.com/corredD/molstar-proto/pull/98)): the Failed stem badge retries the model.

## Waiting on Ludo

- **P1, approximate spheres** ([perf review](2026-11-30-perf-review.md)): HIV 53 → 19 ms with ring artifacts; a look call. Screenshots in `~/molstar-votr-lanes/_notes/perf-overnight-2026-11-30/scratch/hiv-*.png`.

## Merged 2026-12-01

- #90 colour theme route, #91 motion loops (Tower, Vortex, Gravity, Cycle; grid tower, fixed near/far), #92 presets (Steady & Hits, Section Palette, Tower Rise, Parts cycle), #93 Attract. Open on #93: collisions good enough, feature Parts attract, reframe per motion, amend the closed-form loop rule.

## Merged 2026-11-30

- perf-overnight ([PR #87](https://github.com/corredD/molstar-proto/pull/87)): 40 → 60 fps playing, no redraw when paused, no beat-detector resets.
- user-presets ([PR #88](https://github.com/corredD/molstar-proto/pull/88)): Lpump and Viruspump chips.
- clip-plane ([PR #89](https://github.com/corredD/molstar-proto/pull/89)): clip plane in the Clipping card; mol-gl draw-stall fix.
