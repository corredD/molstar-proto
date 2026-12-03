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

## Decided

## Learned

## Size

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
