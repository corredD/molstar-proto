# Current

What is in flight, one line a lane, linking to its progress file. Only the coordinating session (the main checkout,
`~/molstar-votr`) edits this file (How we work). What was built is the dated files beside it; what is not built is the
queue ([TODO.md](../TODO.md)).

## In flight

Two lanes at a time (Ludo, 2026-12-02); a lane is cleared once merged.

- shape-loop ([PR #99](https://github.com/corredD/molstar-proto/pull/99), [progress](2026-12-02-shape-loop.md)): the parts rearrange into a shape, a face, a word or your picture and back; Shape in Cycle, Parts shape preset. Open: the closed form chosen over the spring (no overlap at the hold); a long word pulls the camera far back.
- motion-registry ([PR #100](https://github.com/corredD/molstar-proto/pull/100), [progress](2026-12-02-motion-registry.md)): one spec page for sources, motions, loops and presets, with a test that keeps it complete. Open: the shape row (whichever of #99/#100 merges second).
- entry-card ([PR #101](https://github.com/corredD/molstar-proto/pull/101), [progress](2026-12-02-entry-card.md)): summary and provenance card top right, (i) under the virus pill. For Ludo: the card follows the entry loaded last (not the pill's first); no release year (the PDBe file has none). Open: S8 wire the adapter in `VirusOnTheRockApp.create`.
- share-link (branch `votr/share-link`, [progress](2026-12-02-share-link.md), port 1358, Sonnet): Share copies a `#p=` link with the preset, the virus and the audio; opening it restores them.
- queued: preset-gallery (landing page of preset cards with recorded loops).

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
