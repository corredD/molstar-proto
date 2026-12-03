# Current

What is in flight, one line a lane, linking to its progress file. Only the coordinating session (the main checkout,
`~/molstar-votr`) edits this file (How we work). What was built is the dated files beside it; what is not built is the
queue ([TODO.md](../TODO.md)).

## In flight

- shape-loop (branch `votr/shape-loop`, [progress](2026-12-02-shape-loop.md), port 1356, Opus): the parts rearrange into a shape or a face (heart, star, face, word, your own picture) and back, a new loop in Cycle.
- queued, waiting on Ludo's OK: motion-registry (one spec for sources, motions, presets), entry-card (summary + provenance card, (i) toggle), then share-link (preset in a `#p=` URL), then preset-gallery (landing page, recorded loops).

## Waiting on Ludo

- **P1, approximate spheres** ([perf review](2026-11-30-perf-review.md)): HIV 53 → 19 ms with ring artifacts; a look call. Screenshots in `~/molstar-votr-lanes/_notes/perf-overnight-2026-11-30/scratch/hiv-*.png`.

## Merged 2026-12-02

- #94 title-delay (Random per song changes the model when the new song is heard), #95 random-empty ([progress](2026-12-01-random-empty.md)), #96 alphabet-name ([progress](2026-12-01-alphabet-name.md): names in protein letters, the AUTINLAB greeting, `alphabet/tools/`), #97 stem-cache ([progress](2026-12-01-stem-cache.md): weights in Cache Storage), #98 stem-retry (Failed badge retries). Open: digits 2, 4, 5, 8 (Chroma on the workstation), 0 from 4z0c; keep the stem model loaded while Off, a Clear cached models control, hosting the HTDemucs weights ourselves.

## Merged 2026-12-01

- #90 colour theme route, #91 motion loops (Tower, Vortex, Gravity, Cycle; grid tower, fixed near/far), #92 presets (Steady & Hits, Section Palette, Tower Rise, Parts cycle), #93 Attract. Open on #93: collisions good enough, feature Parts attract, reframe per motion, amend the closed-form loop rule.

## Merged 2026-11-30

- perf-overnight ([PR #87](https://github.com/corredD/molstar-proto/pull/87)): 40 → 60 fps playing, no redraw when paused, no beat-detector resets.
- user-presets ([PR #88](https://github.com/corredD/molstar-proto/pull/88)): Lpump and Viruspump chips.
- clip-plane ([PR #89](https://github.com/corredD/molstar-proto/pull/89)): clip plane in the Clipping card; mol-gl draw-stall fix.
