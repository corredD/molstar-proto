# Current

What is in flight, one line a lane, linking to its progress file. Only the coordinating session (the main checkout,
`~/molstar-votr`) edits this file (How we work). What was built is the dated files beside it; what is not built is the
queue ([TODO.md](../TODO.md)).

## In flight

- **theme-route** PR #90 ([progress](2026-11-30-theme-route.md)): colour theme route; a swap still hitches 47-118 ms on Machinery of Life (chunked commit). Waits on Ludo.
- **order-tower** PR #91 ([progress](2026-12-01-order-tower.md)): always-on motion loop (Tower, Vortex, Gravity, Cycle), speed from the route, grid tower, fixed near/far (Camera.clipSphere), camera framed once. Ludo: all good (2026-12-01). #90/#91 both add a target: the second to merge rebases.
- **routes-night** PR #92 ([progress](2026-12-01-routes-night.md)): Tower Rise, Section Palette- **attract** PR #93 (stacked on #91; [progress](2026-12-01-attract.md) on its branch): a stateful Attract motion (one ping-pong pass over all parts, packing-shell collisions), fourth in Cycle. Waits on Ludo: collisions good enough, feature the chip, reframe per motion, amend the closed-form loop rule. Merge order #90, #91, #92, #93.
, Steady & Hits; stacked on #90 + #91 (carries their conflict resolution). Waits on Ludo.

## Waiting on Ludo

- **P1, approximate spheres** ([perf review](2026-11-30-perf-review.md)): HIV 53 → 19 ms with ring artifacts; a look call. Screenshots in `~/molstar-votr-lanes/_notes/perf-overnight-2026-11-30/scratch/hiv-*.png`.

## Merged 2026-11-30

- perf-overnight ([PR #87](https://github.com/corredD/molstar-proto/pull/87)): 40 → 60 fps playing, no redraw when paused, no beat-detector resets.
- user-presets ([PR #88](https://github.com/corredD/molstar-proto/pull/88)): Lpump and Viruspump chips.
- clip-plane ([PR #89](https://github.com/corredD/molstar-proto/pull/89)): clip plane in the Clipping card; mol-gl draw-stall fix.
