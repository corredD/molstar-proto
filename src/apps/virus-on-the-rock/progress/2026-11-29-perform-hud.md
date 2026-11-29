# 2026-11-29 — performance HUD in the app

Built in the main checkout, not a lane. Not committed.

The glass Alt C HUD (`ui/perform-hud.tsx`) is the screen the page opens on. The sidebar stays.
Legacy UI / New UI is in the bottom-right pill, next to Zen, and on the sidebar next to "i".
Zen leaves that same corner. A reload returns to the new HUD.

The drawer uses the live cards. The delay bar is `getAudioDelaySeconds` at the load, hidden at 0.
Rec is disabled (D17, canvas plus the sound that is heard, not built). Axis Mode, Entries, and Session
stay on the sidebar. Kick, snare, and bass-note lamps are not on the HUD: those events are not on
`AudioReactiveStatus`.
