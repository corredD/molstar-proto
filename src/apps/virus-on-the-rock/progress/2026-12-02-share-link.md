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

- `share-link.ts` (pure): the document (`v:1`, base preset name, only what differs: analysis, animation, loop, routes;
  `structure`, `audio`, `unshared`), `#p=` base64url of deflate-raw JSON, `buildShareDocument`, `createShareLink`,
  `decodeShareFragment`, `openShareLink` (ports: structure, preset, routes, loop, analysis, animation, audio, play, notify).
- `app.tsx`: `shareSource` (what the scene came from), `shareLink()`, `openShared()` at boot (the link replaces the
  startup preset, model and audio; the hash stays, no hashchange).
- UI: Share chip in the HUD, "Copy link" in the Routing card, one popover (`ui/share-link.tsx`, `ui/share-copy.ts`).
- Spec pages: features (Share row), ui (chip, popover, toast), audio-routing-spec (rules 3 and 4). motion-registry
  (#100) is not merged: its "A preset as data" page gets a share-document section after it merges.

## Decided

- The baseline a link diffs against is what `applyAudioPreset(preset,'replace')` leaves (core defaults, preset analysis,
  effect knobs, preset animation, boot loop); a fresh boot has pump2 routes, so the page's own link carries pump2 (242
  characters), not the 50 of the bare preset (Opus subagent).
- Stem model, delay, lookahead and the axis card's fields never travel: a link must not switch the receiver's model or sync.
- Applying sets the whole resolved state, not only the diff, so the result does not depend on what the receiver loaded before.
- Routes are read only through `parseAudioRouting` (the route files' reader); no change under `src/mol-*`.
- A local file, a stack of entries, a non-http(s) address: left out with a note on both sides; the receiver opens defaults.
- Notes reach Mol*'s toast HTML-escaped; payload at most 8192 characters, inflated JSON at most 64 KB, 64 routes.

## Learned

- `viewer.loadPdb` resolves when the download fails (`State.transaction` swallows the error): the app checks for added
  structures instead of waiting for a rejection.
- Mol*'s toast renders a string message as HTML: any text from a link is escaped before it gets there.
- `mol-util/zip` exports `inflateRaw` but not its deflate-raw; `CompressionStream` is in jest's node and in browsers.
- jest here does not take `.tsx`: UI helpers that need a test live in `.ts`.

## Size

Brief ~300 production lines; built: `share-link.ts` 500, `app.tsx` +40 (brief ~30; the ports object of `openShared`
took the room), UI ~55, spec ~430. Over by the format's validation (clamping per param definition, caps, truncation
reports at every cut, the `unshared` notes) which the brief's tests ask for.

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
| M1 toast renders HTML: a link's preset name ran script | must-fix | confirmed | fixed, escapeHtml in openShareLink |
| M2 bad PDB id: empty scene, success toast, no fallback | must-fix | confirmed | fixed, loadPdb says if it added; ids under 4 characters left out (NEW-3) |
| S1 share source drifts (stack, Clear scene, Remove) | should-fix | confirmed | fixed, shareStructureAfterPdb, reset on clear |
| S2 no cap on routes in a link | should-fix | plausible (about 1,280 fit, not 1,300) | fixed, 64 |
| S3 bundled example audio reported as a local file | should-fix | confirmed | fixed, full address |
| S4 audio-routing-spec rules 3 and 4 | should-fix | confirmed | fixed, spec text |
| S5 route follower race | should-fix | refuted (the link's patch lands last) | none |
| N1 periodS unclamped; N2 localOnly examples; N3 no audio fallback; N4 all-unknown routes; N6 Safari clipboard after await; NEW-1 failed fallback shows a success title; NEW-2 http on https | nit | agreed | open, to the queue |
