# 2026-11-29 — clear scene, one UI, heard-in bar

Lane `clear-scene-hud`, branch `votr/clear-scene-hud`, port 1361. Lane model: Sonnet (advisor tool); gate Opus.

## Ludo's words

"after loading too many virus, GL_INVALID_OPERATION, also it show we need a reset button that will clear anything
loaded." — "we can commit the work and use the new UI (we can remove the legacy UI), add the clear scene button. Also
the progress info, it would be nice to have a progress bar showing the 25 s delay, so we know when the music will
start."

## What to build

1. **Clear scene.** `VirusOnTheRockApp.clearScene()`: stop Random per song (`setRandomPerSong(false)`), remove every
   structure (`hierarchy.remove`, all refs, one call), `pruneDataWithoutStructures()`, `syncSelectedStructure()`,
   `resetCamera()`, restore the representation mode a mesoscale example switched (`restoreModeAfterMesoscale`). The
   audio, the routes and the preset stay: the song does not stop. A button **Clear scene** in the HUD's model area
   (`ui/perform-hud.tsx`, beside the model loader), disabled while a model loads. Why: PDB IDs added from the loader
   stack on a grid (`loadPdb`, `replaceCurrent = false`); many of them exhaust GPU memory and Chrome logs
   `GL_INVALID_OPERATION: glDrawElementsInstanced: Insufficient buffer size`.
2. **One UI: the HUD.** Remove the legacy UI: `VotrUiMode`, `UiModeButtons`/`UiModeToggle`, the Legacy UI / New UI
   buttons, and the legacy sidebar branches of `ui/controls.tsx` (`uiMode === 'legacy'`). What only the sidebar had
   moves into the HUD's drawer, as the live cards: Axis Mode, Entries (the structure list with its remove), Session.
   Remove state that only the legacy layout read (`showSidebar`, `showSessionInfo` if nothing else reads them) and
   its scss. Nothing a user could do before is lost; list each control's new place in the PR.
3. **Heard-in bar, from the audio, not a timer.** Today `LoadDelayBar` is a timer started by the HUD's source
   buttons: it does not run at boot (the default stream), and it does not wait for the stream to buffer. The manager
   knows the real moment: `primedUntil` (the clock time the delay line starts handing over sound). Add
   `heardInMs` to `AudioReactiveStatus` (0 when heard or no delay; `max(0, primedUntil − clockNow)` while playing and
   primed; emitted only on change, rounded to 100 ms so the status does not emit every frame). Core change: its own
   commit, no app hunks, listed in `_spec/core-changes.md`. The HUD shows the bar while `heardInMs > 0`: "Music in
   N s", filled by `1 − heardInMs / delay`. It shows at boot, after a source change, and after a seek or a
   pause long enough to drain the line. `LoadDelayBar`'s timer and `startLoadDelay` go.

## Spec

- `_spec/ui.md`: the HUD is the only layout; Clear scene; the heard-in bar; the drawer's new cards.
- `_spec/features.md`: Clear scene row; heard-in bar row; legacy UI removed.
- `_spec/core-changes.md`: `heardInMs` on `AudioReactiveStatus`.
- `_spec/audio-routing-spec.md` is not changed (no route math).

## Tests

- `clearScene`: with two structures loaded (the app's existing test harness, or a plugin in jest as the other app
  specs do), after clear: no structure, no data cell left under root but the audio's, `randomPerSong` false, the
  preset unchanged.
- `heardInMs`: the manager spec with a fake clock: delay 25 s, play → ~25 000 then falls to 0 at the primed time;
  delay 0 → always 0; emits at most once per 100 ms step (count the status emissions over 1 s of ticks at 60 fps).
- Fails-first is not required (new features), but each test must fail with the feature removed.

## Ludo checks

On `http://localhost:1361/build/virus-on-the-rock/`: the page opens on the HUD, no Legacy UI button. A bar "Music in
25 s" runs at boot and the music starts when it ends. Change the station: the bar runs again. Load five PDB IDs, press
Clear scene: the scene is empty and the music goes on; load one again.

## Size

About 150 production lines added, more removed (the legacy layout). The frame loop gains no allocation (one number
compared per frame).

## Models

Lane: Sonnet. The `heardInMs` manager change (hot path): one Opus subagent. Gate: lane-reviewer and lane-skeptic (Opus).

## Checks

How we work's list, plus `node scripts/votr-sync/clicksync.mjs --port 1361` (the status emission touches the frame loop).
