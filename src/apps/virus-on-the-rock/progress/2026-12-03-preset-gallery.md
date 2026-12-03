# A landing page of preset cards (2026-12-03, lane `preset-gallery`)

## Brief

- **Asked** (Ludo's words, 2026-12-02): "So we could have a landing page with preset card, that show a really quick
  small preview of it. This preset can be saved / shared, meaning one url can be shared with the preset." His answer:
  previews are **pre-recorded loops** (not live canvases). The share link is built (#102, `share-link.ts`, `#p=`).
  **Check:** open the gallery page: one card per preset (all 26 of `AudioReactivePresetDefinitions`, Parts shape
  included), each with a few-second loop playing, its label and the one-line description from the registry; the
  featured chips first. Click a card: the app opens on that preset (its share link). "My presets": a preset saved from
  the app's Share (or the Routing card's Save) appears as a card too (no loop: a still or the base preset's loop), and
  its link opens it. Re-run the recording script after a preset change and the card's loop updates.

- **Where:** a page beside the app in the same build, `build/virus-on-the-rock/gallery.html` (a second entry, or a
  section the app shows when the URL has `#gallery`, whichever fits `scripts/build.mjs` and Mol*'s app pattern best;
  read how `examples/angine.mp3` and the alphabet JSON are copied). A link to it from the app's HUD (a small
  "Presets" chip by the preset select) and back. Also: **every preset becomes reachable**: today the HUD's select lists
  only `FeaturedPresetNames` plus the active one (registry lane learned: 15 of 25 cannot be picked); the gallery is
  the way to all of them.
- **Recordings:** a script `scripts/votr-gallery/record-presets.mjs` (Playwright at
  `/Users/ludovicautin/molstar-prism-me/node_modules/.pnpm/playwright@1.63.0/node_modules/playwright/index.js`,
  Chromium `--use-angle=metal`, the app's `window.__vorProbe`): for each preset, open the app on its share link with
  a fixed scene (2TBV, Blob) and a fixed clip of `examples/angine.mp3` (seek to the same second), Zen on, wait for the
  audio to be heard, record ~4 s at 360x240 (the canvas only: `canvas.captureStream` + `MediaRecorder` webm, or
  frames to an animated webp; the smaller, the better), and write `gallery/<preset>.webm` plus a poster `.jpg`.
  **Sequential, one browser at a time, closed between presets** (memory rule). Report the total size; target under
  ~150 KB per preset. The recordings are committed (they are build assets) and copied into the build.
  For loops (Parts tower/shape/cycle…), record later in the round so the motion shows (the loop's phase is reachable
  through the app; read motion-loop.ts).
- **Cards:** `<video autoplay muted loop playsinline preload="metadata" poster=…>`, lazy (IntersectionObserver plays
  only visible ones); the app's style tokens (`style.scss`), dark like the app; light mode per the app if it has one.
  Description from `AudioReactivePresetDefinitions` (one line: the first sentence). The card's link is
  `index.html#p=<encodeShareDocument(baseline of that preset)>` via `share-link.ts` (one format: no `?preset=`).
- **My presets:** stored per browser (localStorage, try/catch) as share fragments when the user presses "Save to
  gallery" in the Share popover; listed on the page with their name; delete per card. No server.
- **Spec:** `_spec/features.md` (Gallery row), `_spec/ui.md` (the page, the Presets chip, Save to gallery),
  `_spec/motion-registry.md` (a "Gallery" column or note: each preset has its recording; the registry test checks that
  every preset has a `gallery/<name>.webm` or is listed as not recorded).
- **Tests:** `_spec/preset-gallery.spec.ts`: the card list covers every preset name, featured first; each card's link
  decodes (`decodeShareFragment`) to that preset; My presets round trip (save, list, delete; storage throwing does not
  break the page). The recording script is checked by running it on two presets.
- **Touches:** new `gallery/` page files, `scripts/votr-gallery/`, `scripts/build.mjs` (copy the recordings and the
  page), `ui/perform-hud.tsx` (Presets chip, Save to gallery in the Share popover), `share-link.ts` only to export a
  helper if needed. `app.tsx`: nothing, or the smallest hook; stop and report past ~20 lines.
- **Size:** ~350 production lines plus recordings.
- **Lane model:** Sonnet; the page structure (entry vs section) to one Opus subagent.
- **Steps and models:** 1. read build.mjs, share-link.ts, the HUD, the registry page (Sonnet) 2. page structure
  (Opus subagent) 3. gallery data + spec failing first (Sonnet) 4. page and cards (Sonnet) 5. recording script, two
  presets, then all, sequentially (Sonnet) 6. headless check of the page: cards play, a click opens the preset (Sonnet)
  7. checks 8. gate (Opus) 9. PR.
- **Port:** 1359.
- **Memory (Ludo, 2026-12-02):** every jest run is `node --max-old-space-size=2048 node_modules/.bin/jest -w 1 <files>`;
  one build, one jest, one headless browser at a time; stop the dev server when idle and before reporting. The
  recording runs one preset per browser launch, never in parallel.

## Built

- `gallery.html` + `gallery.js` + `gallery.css` beside the app, a second bundle (no plugin: 35 KB production against the app's 10 MB). Plain DOM: `gallery/cards.ts` (pure: a card per preset, featured first, label and first sentence of the registry description, link `index.html#p=` of the preset on 2TBV), `gallery/store.ts` (pure: My presets in localStorage, every call in try/catch, checked on read, capped at 100), `gallery/page.ts` (sections My presets / Featured / All presets, videos play only in view, a missing recording leaves the poster), `gallery/index.ts`, `gallery.scss` (the app's dark tokens; the app has no light mode).
- `share-codec.ts` (the wire format) and `featured-presets.ts` split out of `share-link.ts` and `catalog.ts`, re-exported: the page needs the codec and the list, not the plugin.
- HUD: a **Presets** chip (a link) by the preset select; **Save to gallery** in Share's popover (`ui/share-copy.ts › saveToGallery`). `app.tsx`: 0 lines.
- `scripts/build.mjs`: an app item may have `pages` and an `entry`; the recordings are copied to `gallery/`; the dev server answers byte ranges and knows `.webm`/`.jpg` (a looping video seeks; the server sent whole files).
- `scripts/votr-gallery/record-presets.mjs`: one Chromium per preset, in turn; opens the app on the preset's share link, Zen, the same clip (angine.mp3 from 40 s), the canvas copied each draw to 360x240, MediaRecorder VP8 200 kbit/s, `ffmpeg -c copy` for the duration, a poster jpg. 26 presets recorded.
- Spec pages: features (Gallery row), ui (the page, the chip, Save to gallery), motion-registry (note + recipe step "Record its loop"), core-changes (build.mjs).

## Decided

- **Second bundle, not a `#gallery` section of the app** (Opus subagent): a section would download the 10 MB plugin bundle for a list of links, branch `app.tsx` before mount, and put `#gallery` and `#p=` on one hash. Trap it found: the page must not import `share-link.ts` or `catalog.ts` (they import the animation manager and the passes: the whole plugin; no `sideEffects` in package.json), hence the two splits. A spec guards it (`gallery bundle`).
- **The card's link carries `structure: 2TBV`** (Opus subagent): a preset-only link opens on the default mesoscale example, not on what the loop shows. The audio is left out: the default audio plays. **Ludo's call:** whether the link should also carry angine.mp3 (the loop was recorded to it).
- Stems are off in the recordings: the same band-only reading of the same clip for every preset, no model download (the HTDemucs weights are ~170 MB). Presets built on stem events (Drums & Bass Burst, Steady & Hits) show their stand-in routes.
- Camera: a preset with its own loop keeps the app's frame (closer, 0.75x the distance); the others frame the model, because the app frames the Cycle's whole reach, which leaves the capsid a dot.
- Saved cards store the fragment only (no origin: a saved link opens on any host) and play the loop of their base preset.
- No `?preset=` anywhere: one format, `#p=`.

## Learned

- Many presets look alike for 4 s of this clip: the capsid is the same, the differences are in how it bursts, wiggles and colours. The loops are honest, not distinct. A longer or a second clip is a call for Ludo.
- `fileLoaderPlugin` writes an html by its basename: the page cannot be called `index.html`.
- `copy` in `build.mjs` runs once and is not watched: re-record, then restart the dev server (or build) for the build folder to get the files.
- The repo's linter parses `.mjs` as an older ecmaVersion: no `import.meta`, `??`, `?.`, optional catch binding or top-level await in scripts.
- MediaRecorder's webm has no duration; `ffmpeg -c copy` adds it. Chromium plays and loops the result from the dev server (with ranges).
- Memory during the 26 recordings: the heaviest process stayed near 1.2 GB (the Claude helper); nothing passed 3 GB.

## Size

Brief: ~350 production lines plus recordings. Built: ~600 production lines (`cards.ts` 64, `store.ts` 73, `page.ts` 118, `index.ts` + html + scss 82, HUD and share-copy 35, `build.mjs` 39, the script 176; the codec and featured-list splits, 98 lines, are moved code). What took the room: the recording script (camera, loop phase, remux), the page's own styles, the store's read checks. Recordings: 26 webm of ~72 KB (1.9 MB) and 26 jpg posters (204 KB): 2.1 MB in all, under the ~150 KB a preset target.

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
| 1 core-changes.md lacks the recording script | must-fix | confirmed | 2dc0115a4a |
| 2 recording script's page.evaluate waits unbounded (stalled fetch, `--start 0`) | should-fix, lowered to nit | plausible (a failed load does reject and the browser closes) | open: a dev script run by hand, Ctrl-C ends it |
| 3 `listSaved` has no cap on read | should-fix, lowered to nit | confirmed | bec7cf6679 |
| 4 a saved preset cannot be named; the Routing card's popover has no Save | should-fix | confirmed | 3a19d767a4 |
| 5 bundle guard sees only single-line direct imports | should-fix | confirmed (probe) | bec7cf6679: the spec builds `page.ts` with esbuild and reads its inputs and size |
| 6 weak assertions (registry page, 0-byte webm, cap 1) | should-fix | confirmed | bec7cf6679 |
| 7 the Presets chip leaves the app in the same tab (song stops, local routes lost) | should-fix (design call) | confirmed | open: Ludo's call (same tab as built; `target=_blank` is one attribute) |
| 8 the save failure message blames storage for every cause | should-fix, lowered to nit | plausible | 3a19d767a4: the message names both causes |
| 9 dev server: `%2f` path traversal, a bad `%` escape kills it | pre-existing (fork commit 1a32a9c8a0), out of lane | confirmed | open: its own fix; it binds 0.0.0.0 |
| N1 `isSaved` accepts any preset string | nit | confirmed | bec7cf6679 |
| nits 10, 11, 15-19, N2 (416 for `bytes=5-2`, `e.g.` in firstSentence, ffmpeg error text, `fragmentOf` hand-built, delete re-renders every video, no autoplay without IntersectionObserver, token copy, no line clamp, spec imports from catalog) | nit | left open | |
| nits 12, 13, 14 (misplaced comment, header phase, registry table check) | nit | fixed | 3a19d767a4 |

