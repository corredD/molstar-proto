# Current

What is in flight, one line a lane, linking to its progress file. Only the coordinating session (the main checkout,
`~/molstar-votr`) edits this file (How we work). What was built is the dated files beside it; what is not built is the
queue ([TODO.md](../TODO.md)).

## In flight

Two lanes at a time (Ludo, 2026-12-02); a lane is cleared once merged.

- dev-server-safe ([PR #104](https://github.com/corredD/molstar-proto/pull/104), [progress](2026-12-03-dev-server-safe.md)): the dev server serves only the repo (403 outside), 400 on a bad escape, 500 when a file fails to open (no crash), listens on 127.0.0.1 and refuses a non-local Host unless `--host`.
- web-fixes ([PR #105](https://github.com/corredD/molstar-proto/pull/105), [progress](2026-12-03-web-fixes.md)): Ludo's notes after the lab-website publish: (i) clear of the bar below 1440 px, Shape as long as the other motions, boot on a random model in spacefill with Viruspump and Random on, the card shown, the loop still until the music is heard. Live on autinlab.org.
- rec-live ([PR #106](https://github.com/corredD/molstar-proto/pull/106), [progress](2026-12-03-rec-live.md)): Rec records the canvas and the heard sound to WebM, live (D17); probe: 5 s take, video + Opus, 4.94 s. Queued after it: a fast offline export (WebCodecs, audio analysis offline).
- preset-modal ([PR #107](https://github.com/corredD/molstar-proto/pull/107), [progress](2026-12-03-preset-modal.md)): the Presets chip opens the gallery as a modal; a card applies its preset in place (the model and the song stay). perform-hud.scss conflicts trivially with #106: merge one, rebase the other.

## Waiting on Ludo

- **P1, approximate spheres** ([perf review](2026-11-30-perf-review.md)): HIV 53 → 19 ms with ring artifacts; a look call. Screenshots in `~/molstar-votr-lanes/_notes/perf-overnight-2026-11-30/scratch/hiv-*.png`.

## Merged 2026-12-03

- #103 preset gallery ([progress](2026-12-03-preset-gallery.md): `gallery.html`, 26 cards with recorded loops, My presets, Presets chip). Open: the loops look alike (stems off, one 4 s clip: re-record with stems, a clip with a drop, loops later in their round); the Presets chip opens in the same tab; a card carries no audio; the dev-server hole is PR #104.
- #99 shape loop ([progress](2026-12-02-shape-loop.md): heart, star, smiley, face, words, a picture; open: the closed form over the spring, a long word pulls the camera back, picture not run headless), #100 motion registry ([progress](2026-12-02-motion-registry.md): `_spec/motion-registry.md`; open: Loop/Analysis columns not pinned, two hand-copied target-to-switch maps, `audio-redraw.ts` for a new GPU channel, `sameRouteDrafts` ignores `noStemsSource`), #101 entry card ([progress](2026-12-02-entry-card.md): the (i) last on the top-left row, Ludo 2026-12-03; for Ludo: follows the entry loaded last, no release year, satellite names in CapsidNames; open: S8 adapter in `create`), #102 share link ([progress](2026-12-02-share-link.md): `#p=`; open: shared stream with no fallback, http audio on https, `localOnly` meso in a link, `periodS` unclamped).

## Merged 2026-12-02

- #94 title-delay (Random per song changes the model when the new song is heard), #95 random-empty ([progress](2026-12-01-random-empty.md)), #96 alphabet-name ([progress](2026-12-01-alphabet-name.md): names in protein letters, the AUTINLAB greeting, `alphabet/tools/`), #97 stem-cache ([progress](2026-12-01-stem-cache.md): weights in Cache Storage), #98 stem-retry (Failed badge retries). Open: digits 2, 4, 5, 8 (Chroma on the workstation), 0 from 4z0c; keep the stem model loaded while Off, a Clear cached models control, hosting the HTDemucs weights ourselves.

## Merged 2026-12-01

- #90 colour theme route, #91 motion loops (Tower, Vortex, Gravity, Cycle; grid tower, fixed near/far), #92 presets (Steady & Hits, Section Palette, Tower Rise, Parts cycle), #93 Attract. Open on #93: collisions good enough, feature Parts attract, reframe per motion, amend the closed-form loop rule.

## Merged 2026-11-30

- perf-overnight ([PR #87](https://github.com/corredD/molstar-proto/pull/87)): 40 → 60 fps playing, no redraw when paused, no beat-detector resets.
- user-presets ([PR #88](https://github.com/corredD/molstar-proto/pull/88)): Lpump and Viruspump chips.
- clip-plane ([PR #89](https://github.com/corredD/molstar-proto/pull/89)): clip plane in the Clipping card; mol-gl draw-stall fix.
