# A preset in one URL (2026-12-02, lane `share-link`)

## Brief

- **Asked** (Ludo's words, 2026-12-02): "This preset can be saved / shared, meaning one url can be shared with the
  preset. Like the fluid simulation we were playing around on this laptop" (Fluoddity-Web, `~/Dev/Fluoddity-Web`).
  Ludo's answers: the preset rides **in the URL itself, no server**; no preference on what else it carries (coordinator:
  the structure and the audio when they can travel, not the camera).
  **Check:** change two routes and a motion amplitude, press Share: a link is copied (and shown). Open it in a new
  window: the same preset (routes, motions, loop, analysis), the same virus (a PDB ID or a mesoscale example) and the
  same audio (a stream or public URL) come back. A scene from a local file: the link opens with the preset and a note
  that the file was not shared. Cut the link in half: a clear message, the app opens on its defaults. A link with an
  unknown field (a newer version): the known fields load, the rest is dropped (as route loading already does).

- **Model it on Fluoddity's share link** (`~/Dev/Fluoddity-Web/src/config/shareLink.ts`, read its header; reuse the ideas,
  not the code, MIT/other license aside):
  - the **fragment**, `#p=<payload>`, never the query (never sent to a server, not in logs); parsed with
    `startsWith`/`slice`, **never `URLSearchParams`** (it turns `+` into a space);
  - the payload is **base64url** (no `+ / =`) of the deflated JSON (`CompressionStream('deflate-raw')`, async; Mol* has
    no compressor to reuse: check `mol-util` first); a version field `v: 1`;
  - **one interpreter**: the share document is read by the same function that reads a loaded preset or route file
    (`draftFromUnknown` / the routing card's import path), so a link, a file and localStorage mean the same thing; a
    future version fails there with a version message;
  - a **truncated payload** is detected explicitly (inflate fails or yields empty / unparsable JSON) and reported, not
    silently ignored;
  - the hash is **left in the address bar** (no `replaceState`), and there is **no `hashchange` listener** (a pasted
    link is "open", by reload).
- **What the document holds** (read `_spec/motion-registry.md` § "A preset as data" on branch `votr/motion-registry`,
  PR #100): the base preset name (`AudioReactivePresetName`), and only what differs from it: analysis, animation
  props, the loop settings, and the routes as `AudioRouteDraft[]` (the same shape the Routing card's Save/Export
  writes, `serializeAudioRouting`); plus `structure` (`{ pdb: '2tbv' }` or `{ meso: 'petworld-sarscov2' }`, absent for a
  local file) and `audio` (`{ url, label }` when it is http(s), absent for a local file). No camera. Keep the link short:
  measure the default preset's link and Ludo's pump2 routing's link, and report both lengths in the PR.
- **UI:** a **Share** chip in the HUD's top bar (by Edit Patch) copies the link (`navigator.clipboard`, try/catch, the
  link also shown in a small popover to copy by hand), and the Routing card's Save/Export row gets "Copy link". On
  open with `#p=`: apply after boot (the startup preset, structure and audio are replaced by the link's), a short toast
  "Opened a shared preset" (or the error).
- **Spec:** `_spec/features.md` (a Share row), `_spec/ui.md` (the chip, the popover, the toast), `_spec/motion-registry.md`
  only if #100 has merged (add the share document section), else a note in the PR.
- **Tests:** `_spec/share-link.spec.ts`: round trip (document -> link -> document) for the default preset, a changed preset,
  pump2's routes; base64url has no `+ / =`; a truncated link is reported (not a silent default); an unknown field is
  dropped and an unknown version refused with its message; a local file / local audio is left out with its note; the
  diff holds only changed fields (a default preset's link is short: assert a bound); the parser never uses
  `URLSearchParams` (a `+` in a payload survives).
- **Touches:** new `share-link.ts` (pure: document, diff against the base preset, encode/decode), `ui/perform-hud.tsx`
  (the chip; entry-card also edits this file: keep your hunk small and separate), `ui/cards/audio-routing.tsx` (Copy
  link), `app.tsx` only to read the hash at boot and apply the document through the existing load paths (the preset
  select, `loadPdb`/mesoscale load, `loadAudioUrl`): if it needs more than ~30 lines there, stop and report.
  **Stays off:** the loop and shader code (#99), `entry-info.ts` and the card (entry-card).
- **Size:** ~300 production lines.
- **Lane model:** Sonnet; the document format and the boot-apply path go to one Opus subagent.
- **Steps and models:** 1. read Fluoddity's share link, the routing card's save/export, the preset apply path (Sonnet)
  2. the format (Opus subagent) 3. share-link.ts and its spec, failing first (Sonnet) 4. UI and boot apply (Sonnet)
  5. headless check: make a link, open it in a fresh page, compare state (Sonnet) 6. checks (Sonnet) 7. gate (Opus) 8. PR.
- **Port:** 1358.
- **Memory (Ludo, 2026-12-02):** every jest run is `node --max-old-space-size=2048 node_modules/.bin/jest -w 1 <files>`;
  one build, one jest, one headless browser at a time; stop the dev server when idle and before reporting.

## Built

## Decided

## Learned

## Size

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
