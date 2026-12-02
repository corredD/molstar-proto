# Lane random-empty (2026-12-01)

Ludo: "The random just clear the scene, and doesnt load anything anymore, but there is an entry in the list".

**Cause.** `ensureSpacefillRepresentation` removed the structure's components, then applied the `mesoscale` preset.
After a mesoscale scene (the startup cellPACK scene), the preset's `tryCreateComponent('static-all')` came back
undefined right after that removal. The component manager's `syncPreset` then saw no kept component and cleared them
all. The structure was marked as styled anyway, so no later sync retried: it stayed listed with no representation.
Traced headless (`random-empty/random-probe.mjs.txt`, with `tryCreateComponent`, `hierarchy.remove` and
`ensureSpacefillRepresentation` wrapped): `REMOVE structure-component`, then `TCC static-all -> UNDEF`.

**Fix.**
- No removal before the preset: it updates its tagged `all` component in place, and `syncPreset` deletes the others.
- A structure with no representation is not marked as styled, so the next sync tries again.

**Measured.** The headless probe (port 1356) loads the startup scene, turns on Random, then calls Random again.

| | Visible render objects | Scene sphere |
|---|---|---|
| Before, first Random | 0 of 3 | radius 0 |
| Before, second Random | 0 of 3 | radius 0 |
| After, first Random | 6 of 9 | radius 116 |
| After, second Random | 3 of 6 | radius 132 |

The screenshot shows 2BUK drawn.

**No unit test.** No spec runs a real plugin, and the race needs the state tree. The probe is the check.

**Open.** Why `tryCreateComponent` came back empty right after the removal was not pinned down (Mol\* core). The fix
avoids the path.
