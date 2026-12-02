# Lane alphabet-name (2026-12-01)

Branch `votr/alphabet-name`, stacked on `votr/title-delay` (PR #94, open; Ludo chose to stack). The PR targets
`virus-on-the-rock` once #94 merges. Port 1355.

## Ludo's ask, in his words

"for each scene / virus / files loaded add a motion to add the name of the virus in alphabets", with Mark Howarth's
protein alphabet (https://www.howarthgroup.org/alphabet). His answers (2026-12-01): the name is the virus name, else
the file or ID; the letters fly in, hold, fly out.

## Brief

**What Ludo sees.** He loads a scene: a PDB chip, a file, Random per song, a catalog virion. The name is spelled in
protein letters. The letters fly in beside the virus, hold for a few bars while they move with the audio, then fly out.
Check: load 2TBV, the name flies in, holds, and leaves. Load a file, and its name does the same.

**Assets (already baked, read them).**
- `~/molstar-votr-lanes/_alphabet/letters/<L>.json`: 26 letters.
  - Each letter has the cartoon-shown chains, backbone N/CA/C/O only, in Howarth's PyMOL view (x right, y up).
  - x is centred, the baseline is y = 0, and the size is real.
  - Fields: `pdb`, `width`, `height`, `depth`, and `atoms` as rows of [chain, resn, resi, icode, name, ss, x, y, z].
- `tools/bake.py` made them. `tools/compose.py` writes a word as one mmCIF (one chain per letter chain, GAP 12 Å,
  SPACE 45 Å). `out/autinlab-scripps-2026.cif` is the result, rendered in `out/*.png`.
- Commit only derived assets in the app, never the zip or the .pse files. Put the credit in the files and in a
  README, Howarth's terms: "Please use these files freely for any non-commercial purposes". Pick a compact format,
  copied into the build like `examples/angine.mp3` in `scripts/build.mjs`. Say the size in the PR.
- Digits: a separate search is running. For now, 0 is O (2wcd) and 2 is Z (4bta), and the other digits are skipped.
  Keep the digit map one table, so the search's picks drop in.

**Rules that bind (AGENTS.md and the root AGENTS.md).**
- Letters keep their real size and are never mirrored. AGENTS.md rule (Ludo, 2026-12-01): a part keeps its real size.
- The name structure is invisible to everything that works through `getAllStructures`, with a test for each:
  - Random's replace step, Clear scene, grid placement, the camera reset;
  - `applyAudioPreset` routes, the motion-loop ranks, the theme route;
  - the hierarchy selection sync.

  Clear scene removes the name too.
- The fly path stays inside the fixed reach sphere from #91 (`Camera.clipSphere`), so nothing clips. Letters can be
  wide (a long name): use a short name (catalog label, else a short title, else the ID or file name), cap its length
  or wrap it, and skip characters with no glyph.
- The per-frame path allocates nothing and is O(routes), not O(letters × frames) work on the CPU. The fly motion is a
  closed form of time, like the motion loops: prefer the shader or one transform per letter, never a state commit per
  frame.
- A load during a fly cancels the old name cleanly.
- Mol* principles: narrow ports wired in `VirusOnTheRockApp.create`, no module singleton, one write path.

**Done when.** It works as the check above says. It has tests. These pass: lint, `npx tsc --noEmit -p tsconfig.json`,
`npx jest src/apps/virus-on-the-rock src/mol-plugin-state src/mol-repr/structure`, and
`node ./scripts/build.mjs -a virus-on-the-rock --prd`. The `_spec` pages are updated (features.md, ui.md). Core
changes are commits of their own, listed in `_spec/core-changes.md`. The review gate runs (lane-reviewer, then
lane-skeptic, both Opus). Then push and open a PR: `gh pr create -R corredD/molstar-proto --base votr/title-delay`,
saying in the body to retarget to `virus-on-the-rock` once #94 merges. Ludo merges; never merge.

**Size.** About 300–450 production lines, plus assets.

**Models.** Design and the hot path: Opus. Mechanical steps (asset conversion, running checks): Sonnet subagents.

## Log

- 2026-12-01, design (Opus, after the advisor): the name lives **outside the state tree**: one standalone cartoon
  representation per placed letter, added with `canvas3d.add`, owned by a `NameFlight` the composition root wires. So no
  hierarchy walker (getAllStructures, the selection sync and its gate, order-tower ports, `syncAudioAffect`,
  `applyCurrentAnimationToScene`, theme route, presets) can see it, by construction; Clear scene gets a `clearName` port.
  The scene-bounds consumers that read `scene` directly (camera reset, the loop's scene sphere, canvas3d's auto reset)
  are handled by a core opt-out, `RenderableState.excludeFromBounds`. Each letter's rest pose is its hold slot (camera
  right, up, right x up: a rotation, never mirrored, never scaled), set once with `repr.setState({ transform })`; the fly
  in and out is a closed form of `uTime` in the shader (`applyFly`, per-object `uFlyFrom`, `uFlyTo`, `uFlyTime`), lateral
  only (right and up), so near/far never clip it; the CPU writes the uniforms once per name and asks a draw per frame
  while it flies (O(1)). Asset: one JSON, backbone with complete N/CA/C/O only, 0.1 A, zigzag varint deltas, base64.
- Found on the way: `Visual.setTransform` computed the bounding sphere without the matrix, so a letter moved by
  `setState({ transform })` was frustum-culled at the origin (invisible when the camera looked at its slot). Fixed in
  core (aTransform, as every geometry's update), own commit and spec. The plugin ticks on a clamped clock, so the
  shaders' `uTime` is not `didDraw`'s wall time: `Canvas3D.time` added (core) and read in the didDraw handler.
- The letters take the scene's animation props but instance tumble (its axes are the scene's); wiggle, glow and hue
  are the audio motion during the hold.
- Checked headless (Playwright, Metal, port 1355): boot scene (Machinery of Life) and a 1GRM file: the name flies in,
  holds, flies out and is removed; `boundingSphereVisible` and the camera radius unchanged throughout; with the camera
  moved by hand onto the block at the hold, "PARKOUR JR" reads right way round. 2TBV draws no representation in headless Chromium (no repr cell at all; the same
  at the base commit 2cf0ceeb7c), so its name could not be checked there: stage() sees an empty scene and shows nothing.
- Size (first pass): ~770 production lines against 300-450 (alphabet.ts 226 with the layout and mmCIF writer, name-flight.ts 206,
  ports 142, the encoder 93, core ~40, app wiring ~50); the room went to the out-of-tree drawing and the layout.
  Asset 364 KB.
- Review gate (lane-reviewer, lane-skeptic, Opus): 12 findings, 0 refuted. Fixed, a failing test first each: M1 a name
  bigger than a small scene's frame (one F is 291 A) was out of view and cut by the near plane: the camera now frames
  the scene and the name once (Ludo's call to confirm; alternative: skip the name), the tower's framing moved to
  camera-frame.ts and is shared; M2 the shaders' clock jumps (setClipPlane's `tick(now())`, a screenshot's resetTime(0)):
  the name keeps its progress; S3 the scene's sphere read after one draw (stale after a replace); S4 the auto reset's
  skip extracted (`renderablesNeedCameraReset`) and tested; NEW-1/N2 a load ticket (the last load started shows its
  name, none after Clear scene during a load); N1 a cancelled build stops; N3 removing the last model removes its name.
  Left open: N4 a title of digits beats the ID, N5 tiny on mesoscale scenes (real size, by design), N6 the hold uses the
  clamped clock, N7 order-tower.spec fails between d21b5b7bb5 and 66617d9df9 (not bisect-clean), and a loop route
  (Tower Rise) reframing on its own reach mid-hold after a new scene can zoom back in on a small scene.
- Re-checked headless after the fixes: 1CRN file (r 22 A): "CRN" (its file name; title too long) flies in fully in view
  beside crambin and leaves; camera framed once.
- After the gate (advisor): the camera transition clamps its radius to radiusMax (the scene's), so the name's framing
  was clamped back and near still cut deep letters; fixed: excludeFromBounds now keeps the overlay in the whole scene's
  sphere (radiusMax) and out of the visible one only (core commit), the name's framing raises radiusMax at once, and the
  loop's own framing (a round starting mid-hold zoomed back in on the scene) merges the name's sphere. Re-checked
  headless: "OXFORD" (deepest glyphs, O 136 A) beside 1CRN, camera radius 270-288 A through the hold, no letter cut.
- Final: lint 0 errors (2 old warnings in app.tsx), tsc clean, jest 57 suites, 709 passed, 2 skipped; `--prd` build
  OK. clicksync not run: no change to the signal path, the route math or the animation loop (applyFly is off unless
  uFlyLeg > 0; the didDraw handler adds one O(1) call).
- Size after review: ~940 production lines (encoder 93), against 300-450.
