# Current

What is in flight, one line a lane, linking to its progress file. Only the coordinating session (the main checkout,
`~/molstar-votr`) edits this file (How we work). What was built is the dated files beside it; what is not built is the
queue ([TODO.md](../TODO.md)).

## In flight

Two lanes at a time (Ludo, 2026-12-02); a lane is cleared once merged.

None. Next in the queue: a fast offline export (a song stretch rendered off-screen at a fixed fps with WebCodecs, audio analysis offline; Ludo chose live Rec first, 2026-12-03).

## Waiting on Ludo

- **Rec: a "Leave page?" prompt while recording** (a reload loses the take; [rec-live](2026-12-03-rec-live.md)).
- **P1, approximate spheres** ([perf review](2026-11-30-perf-review.md)): HIV 53 → 19 ms with ring artifacts; a look call. Screenshots in `~/molstar-votr-lanes/_notes/perf-overnight-2026-11-30/scratch/hiv-*.png`.

## Merged 2026-12-22

Published to autinlab.org/playground/virus-on-the-rock/ at 22450c33ab (site cc2caf1), the same code as the merge 78b7f2de29.

- #110 zen-toolbar: the song heard now under the bar, a close button on the entry card, Zen hides the Mol* toolbar, shadows by default (36 steps, 256 A), Clip in one click (`auto-clip.ts`), clip planes across X and Z move the right way. No reviewer/skeptic pass. Set aside by Ludo: render styles (Illustrate's shading as a post pass, QuteMol looks), prototyped 2026-12-21.

## Merged 2026-12-20

Published to autinlab.org/playground/virus-on-the-rock/ at 6d753aff33 (site 5d192f5).

- #109 stem-first-visit ([progress](2026-12-20-stem-first-visit.md)): a first visit says "Downloading HTDemucs - N of 126 MB (first visit only)" and counts the MB; the song starts at once, so the 25 s delay line fills during the download and the stems are separated from the first bar heard (measured: audible at 30 s, separated the same second, 18-22 s of headroom held over a minute); a model load that fails before any runner retries itself twice (2 s, 5 s); a late guard pauses the song only if the buffer drains before the model is in; `unload` is now `pagehide`. Open: a retry or seek while the guard holds the song leaves the worker with no audio (needs a core "fill lost" flag); nits in the progress file.
- Relay (Cloudflare, not this repo): the radio proxy now allows `Icy-MetaData` and exposes `icy-metaint`, so Random reads real song titles on Le Son Parisien and Plus FM (FIP sends none).

## Merged 2026-12-03

Published to autinlab.org/playground/virus-on-the-rock/ at 121856ba18 (site abc4703), with the gallery.

- #108 version-label: the version (v<date> · <commit>) right of the Zen pill; the play button pulses while a song waits for a click.
- #107 preset-modal ([progress](2026-12-03-preset-modal.md): Presets opens a modal, a card applies in place, model and song stay). Open: nits N1-N4.
- #106 rec-live ([progress](2026-12-03-rec-live.md): Rec writes the canvas and the heard sound to WebM, 10 min cap). Open: 5 nits.
- #105 web-fixes ([progress](2026-12-03-web-fixes.md): (i) clear of the bar, Shape as long as the others, boot on a random model in spacefill with Viruspump and Random on, the loop still until the music is heard). Open: re-record the Shape and Cycle gallery clips, fixed model for the votr-sync probes, test the boot fallback chain, phones under ~400 px.
- #104 dev-server-safe ([progress](2026-12-03-dev-server-safe.md): the dev server serves only the repo, on this machine).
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
