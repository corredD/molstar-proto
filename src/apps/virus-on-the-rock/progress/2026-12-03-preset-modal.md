# preset-modal (2026-12-03)

## Brief

Ludo (2026-12-03): "the preset page should be modal and dont close the current page, so it only apply the preset
without reloading everything."

**What Ludo sees:** the Presets chip opens the gallery as a modal over the app (the page stays; the model, the song
and the stems keep playing). The same cards as `gallery.html` (featured presets with their recorded loop, then My
presets saved in this browser). Click a card: its preset applies in place (preset, routes, motion loop, analysis,
animation as the card's link carries them), the modal closes, a toast names the preset. The model and the audio stay
as they are: a card's structure (`GalleryStructure`, 2tbv) and audio are ignored here. Esc, the close button or a click
on the backdrop closes it without change. `gallery.html` stays as the standalone page (its links still open the app).

**How he checks:** play a song on a mesoscale model; Presets; pick Club Pump: the model and the song do not reload,
the preset select reads Club Pump, the routes are Club Pump's. Pick a saved preset under My presets: same. Esc closes.

**Spec it changes:** `_spec/ui.md` (Presets chip: a modal, no longer a link), `_spec/features.md` (preset gallery row),
`_spec/motion-registry.md` only if it names the chip.

**Design:**
- Split `share-link.ts`'s apply: today `openShareLink` loads the structure and the audio then applies preset, routes,
  loop, analysis, animation. Factor the "apply the settings" part (no structure, no audio) into one exported function
  used by both, so the modal and a shared link apply the same thing. Decoding a card's fragment is
  `decodeShareFragment`.
- Reuse the gallery's card building (`gallery/cards.ts` `galleryCards`, `presetFragment`; `gallery/store.ts`
  `listSaved`) for the modal's content; the DOM/React for the modal in `ui/` (a React component, as the other HUD
  cards, styled with the HUD tokens). Videos load only while the modal is open (`preload="none"` or created on open)
  and play on hover, as on the page; removed on close.
- The Presets chip becomes a button (`aria-haspopup="dialog"`); the modal is `role="dialog"`, `aria-modal`, focus moves
  in, Esc closes, focus returns to the chip.
- A preset applied in place counts as the active preset for Share (the share source keeps the current model and
  audio).

**Tests:** jest for the factored apply (a fake ports object: it applies preset, routes, loop, analysis, animation and
never calls loadStructure or loadAudio), for the modal's card list (featured then saved), and for the chip being a
button. Headless probe (one browser): load, wait for a model, open the modal, click a card, check that the structure
ref and the audio element src did not change and `state.activePreset` is the card's.

**Size:** ~180 production lines.

**Models:** lane Sonnet; the apply split to one Opus subagent; gate Opus.

**Rules:** VotR AGENTS.md How we work; memory rule (jest `-w 1` with `--max-old-space-size=2048`, one build and one
browser at a time); never serve on 1338 or build in ~/molstar-votr; probe port 1354; PR to corredD/molstar-proto base
virus-on-the-rock; no merge. Another lane (rec-live) edits `ui/perform-hud.tsx` near the Rec button: keep your
perform-hud.tsx hunk to the Presets chip.
