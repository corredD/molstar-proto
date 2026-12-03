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

## Built (2026-12-03)

- `share-link.ts`: `applyShareSettings` (preset, routes, loop, analysis, animation; one order) used by `openShareLink` and by
  `applyShareFragment` (a card's fragment, structure/audio/unshared ignored; plain-text notes, the caller escapes).
- `app.tsx`: `settingsPorts()` shared by a link and `applyPresetInPlace(fragment, label)` (toasts the result).
- `gallery/cards.ts › modalSections` (Featured, My presets, All presets); `ui/preset-modal.tsx` (portal to body, dialog,
  focus in/return, Esc, Tab trap, backdrop, loops `preload='none'` and on hover, mounted only while open);
  `ui/preset-pick.ts › pickGuard`; the Presets chip is a button (hud hunk: chip, its state, the mount, nothing near Rec).
- Specs: ui.md, features.md, motion-registry.md.

## Decided

- Apply split designed by an Opus subagent: `applyShareFragment` strips structure/audio/unshared before the document
  reader, so those notes never appear. (lane)
- The modal lists All presets too (not only Featured): a non-featured preset was reachable only through the page.
- A pick in flight ignores Esc, Close, backdrop and a second pick (reviewer S1).

## Learned

- A `position: fixed` inside `.votr-c-top-center` is clipped by its `translateX(-50%)` above 1620 px and ranks only inside
  its z-18 stacking context: a modal goes through a portal. The 1280x720 probe could not show it; the probe now runs at 1920x1080.
- jest here transforms `.ts` only: `.tsx` components are guarded by source checks and by pure helpers.

## Review

Reviewer: 2 must-fix, 2 should-fix, 5 nits. Skeptic: M1 confirmed, S1 confirmed, S2 confirmed, M2 a coordination note
(rec-live also edits app.tsx, perform-hud.tsx/scss; trial merge: app.tsx and hud clean, scss append-at-EOF conflict);
3 new minor (chip left the drawer open: fixed; Zen under the modal: moot with the portal, which covers the Zen button).
Open to the queue: N1 tokens for colours, N2 card keys use `SavedPreset.id`, N3 empty-My-presets line position, N4 keyboard
focus does not play the loop, N5 busy as a ref (now covered by pickGuard).

## Size

Brief ~180 production lines; built ~215 (ts/tsx ~150, scss ~60 of the modal's styling, the portal/guard fixes ~35).
