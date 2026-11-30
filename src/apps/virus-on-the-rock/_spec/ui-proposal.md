# Virus on the Rock — UI Redesign Proposal

*Status: Proposal + interactive Storybook mockups (the live app UI in `ui/controls.tsx` and `ui/cards/*` is kept unchanged).*

## 1. Why change the UI now

Today's UI ([`ui.md`](ui.md), `ui/controls.tsx`, `style.scss`) is a single 280–360 px left glass sidebar stacking 13 `ControlCard`s over the Mol\* canvas, plus a bottom-right `Session` card and a full-screen SVG visualizer overlay. It worked well while VotR had a handful of controls, but three things are colliding:

1. **Vertical sprawl & mixed cadence.** Setup actions (`Load Structure`, `Audio`, `Stem Separation`), live performance controls (`Play/Pause`, `Audio Presets`, `Prominence`, `Visualizers`), and deep configuration (`Audio Routing`, `Effect Sensitivity`, `Axis Mode`, `Loaded Structures`) all sit in one long scrolling column (~2,400 px tall). Switching presets or muting a route while watching the virus requires scrolling past structure loaders and sliders.
2. **Upcoming controls (`TODO.md` D4, D5, D13, D17) will break the column.** Adding `floor` and `releaseMs` per route, raising gain to `40`, exposing Prominence `Onset Weight` and `Temperature`, exposing Stem `WebGPU / WASM` provider and `Delay (0–25 s)`, adding sphere/plane clip creation in `Clip Reactivity`, and adding a `Record` WebM button will push each route block to 5+ rows and make the left stack even heavier.
3. **Canvas vs. controls tension.** The 3D virus, radial ring, wave lines, and bottom histogram are the product. Today:
   - When the sidebar is open, it covers the left quarter of the canvas and overlaps the left edge of the histogram/wave lines.
   - When the sidebar is collapsed (`←`), **everything** disappears — including Play/Pause, active track, active preset, and Recording.
   - Transport (`Play / Pause`) is buried halfway down card #2 (`Audio`), while session status sits in a separate card (`Session`) at the bottom right.

## 2. Design goals

1. **Keep the current UI intact** while evaluating alternatives in Storybook (`npm run storybook`).
2. **Separate *Perform* from *Configure*.** Always keep playback, track/stream status, active preset, and Record one click away without blocking the 3D scene.
3. **Give `Audio Routing` breathing room.** Make source → target → Who → gain/curve/shaping legible at a glance, enforce the 8-Who slot limit visibly (D3), and hide per-route `floor` / `releaseMs` behind an inline expand toggle until needed (D5).
4. **Integrate pending TODOs cleanly:**
   - **D3**: Explicit `N / 8 narrowed` badge; 9th route's `Who` selector disabled with an inline explanation.
   - **D4**: `Add Sphere Clip` / `Add Plane Clip` + quick enable in `Clip Reactivity`.
   - **D5**: Per-route `Floor` & `Release (ms)`, Gain `0–40`, Prominence `Onset Weight` & `Temperature`, Stem `Provider` (`WebGPU` / `WASM`) & `Delay (0–25 s)`.
   - **D13**: Band prominence sources selectable alongside raw bands in routes.
   - **D14**: Corrected copy ("Cycle Every N Rises", Random note, Stem Drift description, route wave lines).
   - **D17**: Persistent `Record` button (one WebM of the canvas plus the sound that is heard) with live timer indicator.

## 3. Three alternative UI concepts (mocked in Storybook)

All three concepts keep Mol\*'s dark `#09111a` aesthetic, cyan/mint accents (`#79b8ff` / `#1fd1a5`), and existing card logic, and can be tried interactively in Storybook against `Current UI (Baseline)`:

### Concept A — **Stage & Dock** *(Recommended for daily use & authoring)*
A light studio layout that keeps **>85% of the viewport open** while making every control reachable without vertical scrolling:
- **Top Transport & Stage Pill (`48 px`):**
  - Left: App mark + active structure pill (`2TBV · Blob Surface`, click to switch/load) + `Random` toggle.
  - Center: `Play / Pause`, track title + CORS/stream status dot, live mini beat/stem indicator, quick `Preset` picker.
  - Right: `Record` WebM button (D17), `Visualizers` popover (`Bars / Waves / Ring`), `Hide UI` zen toggle.
- **Left Icon Rail (`48 px`) + Single-Tab Contextual Drawer (`336 px`, collapsible):**
  - Replaces the 13-card scroll stack with **5 focused workspaces**:
    1. **Perform**: Featured Audio Presets, Inspired Routings, live 4-stem meters, Prominence Radar, quick Motion Target switches (`Wiggle`, `Instances`, `Whole Object`), and Visualizers.
    2. **Routing**: Compact route rack with live output meters, `3 / 8 Who` slot meter, per-route expandable `Curve / Floor / Release` shaping drawer, Gain `0–40`, and Library (`Save / Export / Import`).
    3. **Motion & Axes**: `Atom Wiggle`, `Instance Beats`, `Whole Object` (`Uniform` / `Spectral`), interactive `Axis Mode` & `Beat Cycle` target chips (`X / Y / Z / 2-fold / 3-fold / 5-fold`), `Clip Reactivity` (`+ Sphere`, `+ Plane`, Scale), and `Effect Sensitivity` (`LOD Scale`, `Beat Threshold`, scales).
    4. **Audio & Stems**: File/URL/Radio presets, Stem Separation (`Off / Spleeter / HTDemucs / SCNet`), `WebGPU / WASM` provider, `Delay 0–25 s`, and Prominence tuning (`Onset Weight`, `Temperature`).
    5. **Structures**: PDB ID + quick chips (`2TBV`, `2PLV`), `Random`, Mesoscale virion catalog (`SARS-CoV-2`, `HIV`, `Exosome`, `Machinery of Life`), `Representation` (`Blob Surface` / `Spacefill`), and the `Loaded Structures` tree (`Eye`, `Who ▸`, `Remove`).
- **Bottom-Right Micro Session Pill:** Compact 1-line readout (`2TBV · Drums & Bass Burst · Beat Cycle 5-fold`) instead of the bulky bottom-right card; expands only on click.

**Why it fits Mol\* / VotR:** Every existing card in `ui/cards/*.tsx` maps 1-to-1 into the 5 tabs — migration can happen incrementally without rewriting state or manager logic.

---

### Concept B — **Patchbay Studio** *(Signal-flow rack for power users & VJ patching)*
Treats VotR explicitly as an audio-visual modular synthesizer (`Sources → Routes → Visual Targets`):
- **Top Header:** Structure & Audio Transport + Presets + Record + Rack collapse toggle.
- **Bottom 3-Column Signal-Flow Rack (~300 px tall, leaving the entire top ~68% for the 3D virus):**
  1. **Inputs (Sources & Stems):** Live 4-stem meters (`Drums`, `Bass`, `Other`, `Vocals`), 6-band / Prominence mini-bars, and Stem model/provider/delay strip.
  2. **Patch Matrix (Routes):** Compact horizontal strips showing `[On] Source (Mode) → Target [Curve] · Who (or Whole View) · Gain 0–40 + live meter`, with an inline `Tune` toggle for `Floor / Release` and a `3/8 Who` slot counter. Hovering/selecting a route highlights its source on the left and its target on the right.
  3. **Outputs (Targets & Stage):** Live drive bars for `Symmetry Axes`, `Atom Wiggle`, `Instance Wave`, `Whole Object`, `Illumination`, `Clip`, plus `Axis Mode` cycle pills and `Visualizers`.
- **Slide-over Inspector (on demand):** Opens from top bar for `Load Structure`, `Loaded Entries` tree, `Effect Sensitivity`, and `Prominence` calibration.

**Strength:** Best mental model for understanding *why* the virus is moving (you literally read left-to-right from sound to route to 3D motion). **Trade-off:** Shorter vertical budget on laptop screens when the bottom rack is open.

---

### Concept C — **Minimal VJ HUD** *(Canvas-first for live sets, projection & recording)*
Maximizes 3D screen real estate with floating edge capsules and zero persistent panels:
- **Top-Left Pill:** The structure name opens the virus list: the 13 capsids Random picks from, plus the mesoscale virions (SARS-CoV-2, HIV, HIV cellPACK, Exosome, Machinery of Life, and Nipah, which the app shows only on localhost). Any other PDB id loads from the field at the bottom of that list. `Blob / Spacefill` and `Random` stay beside the name.
- **Top-Center Capsule:** `Play / Pause`, the track name (opens the audio input: Plus FM, Maple Leaf Rag, FIP, Le Son Parisien, Angine, plus a file and a URL), preset cycle (`‹ Drums & Bass Burst ›`), stem status, `Record`, and `Edit Patch`.
- **Bottom-Left Telemetry Pill (optional):** Compact Prominence radar + stem mini-bars + active `Beat Cycle` target (`5-fold`).
- **Bottom-Right Stage Pill:** `Histogram`, `Waves`, `Ring`, `Clip`, and `Zen (H)` button to hide all HUD chrome.
- **On-Demand Overlay Drawer:** Opens temporarily on the left when clicking `Edit Patch` or `Load`.

**Strength:** Cleanest visual presentation for demos, talks, and live music sessions. **Trade-off:** Editing routes or sensitivities takes an extra click to open the drawer.

The HUD now follows the app as of `341703156`, not the older band-only card:

- Four stem meters with the speaker toggle (the mix mutes while any stem is heard).
- A status chip from the app's own sentence: bands, warming, or `N s ahead` / `Behind`.
- Kick, bass-note, and snare lamps. With a model on they are live, and the drums and bass level routes stand in only while they are not.
- Play starts on HTDemucs with Audio Delay at 0, which is the model's 10 s default.
- Lookahead, Lead Trim, Hit threshold, and Stand-in are in the patch drawer. Provider (WebGPU / WASM) stays out: the app still has no such control. The status line reports WebGPU because that is what a running model reports.
- The virus menu and the audio-source menu load on selection. A typed PDB id or a typed URL still needs Load, as the app's cards do. In the app, the source menu only fills the URL until Load URL; the HUD loads a listed source in one gesture. Nipah is marked local, matching `localOnly` on that example.

The glass capsules stay on story 04. Story **04b** puts three other finishes on that same layout, side by side. Click a name for the full screen.

- **Console.** Lighting-desk keys (grandMA / Eos). A lit edge means on. The key face never fills.
- **Folio.** Exhibition type. Words and a rule, no box. The open menu is paper.
- **Optic.** A measuring instrument. Corner ticks, mono figures, one phosphor for the live key.

Story **04c** adds three finishes taken from interfaces people keep open, not from a style trend:

- **Clip**, from Ableton Live. Musicians live in it because a clip is either launched or empty. The on key fills with a flat color. There is no lamp and no glow.
- **Tool**, from Figma, the interface designers actually use (about 93% in the 2025 design-tool surveys). One quiet bar. Selected is a gray square. Blue is only the status, not the button.
- **Soft**, from Things. The apps people call beautiful are mostly type, one blue, and air. The word is the control. There is no box.

Story **05** leaves the capsule layout. Same performance (virus menu, audio source, stems, motions), three other rooms. Click a name for the full screen.

- **Cabinet.** An arcade pit. The virus is a CRT under a painted marquee. Play, listen, and motion are keys on the deck below the glass.
- **Orbit.** A turret. Sixteen engraved marks stand on one ring. The center of the ring is only the virus.
- **Board.** A departure board. A control is a split-flap that turns from dark to ivory. The virus is the gate window.

---

### Concept D — **Stage Strip** *(C, with the song's controls on the glass)*

Same open stage and the same top capsules. The bottom of the screen is one strip, and that strip is the whole performance surface:

- **Separation** is a single menu (Off, Spleeter, HTDemucs, SCNet), not a card you scroll to.
- **Four stems** sit in a compact grid, each with its meter and its speaker. Listening is one click, and the Sync button names what you are hearing.
- **Kick / Note / Snare** lamps show the events that actually hit. Axes, Atoms, Light, and Wave are buttons: one click mutes every route on that motion, and a hairline shows its drive.
- The status badge is the short form of the app's stem sentence (`6.4 s ahead`, `Behind`, `Bands`). The full sentence is the tooltip.
- **Late Ns** opens lookahead, Audio Delay, and Lead Trim. **Routes** opens the same route rows as C, including stand-in and hit threshold. **More** is load, mesoscale, motion switches, and clip. **Zen** clears the strip.

**Why this and not another sidebar.** During a song you change four things: play, which stem you hear, whether the model is keeping up, and which motion is live. Those are on the strip. Routing detail, PDB load, and prominence stay one click away, and the virus stays in the middle.

## 4. Comparison & Recommendation

| Criterion | Current Sidebar | A: Stage & Dock | B: Patchbay Studio | C: Minimal VJ HUD | D: Stage Strip |
| --- | --- | --- | --- | --- | --- |
| Viewport unobstructed | ~72% (0% transport if hidden) | **~78% open / ~95% rail-only** | ~68% open / ~95% collapsed | **~94% always** | ~88% (one bottom strip) |
| Transport & Record always visible | No (buried in card #2) | **Yes (top pill)** | Yes (top bar) | Yes (top capsule) | Yes (top capsule) |
| Fits D3/D4/D5/D13/D17 cleanly | Crowded (2,400+ px scroll) | **Yes (tabbed + inline drawers)** | Yes (3-column rack) | Via the patch drawer | Strip for the live path, sheets for the rest |
| Signal-flow legibility | Medium | High | **Highest** | Low until the drawer opens | High for events, stand-in, and listen |
| Migration effort from current cards | Baseline | **Lowest (reuses `ui/cards/*`)** | Medium | Low–Medium | Low (sheets reuse the route and stem cards) |

**Recommendation:** **04 Alt C — Minimal VJ HUD** is the chosen screen (2026-11-29). Glass capsules, the virus menu, the audio-source menu, the stem corner, Zen, and Edit Patch. The later finishes on that same layout (04b Console / Folio / Optic, 04c Clip / Tool / Soft) and the other rooms (05 Cabinet / Orbit / Board, 06 Stage Strip) stay as studies. Concept A remains the reference for authoring density. The glass HUD is in the app beside the sidebar; Legacy UI / New UI, next to Zen, switches them. Do not build a finish or another room.

## 5. Viewing & testing the mockups in Storybook

```bash
npm run storybook
```

Stories included under `Virus on the Rock`:
- `Layouts / 01 Current UI (Baseline)` — Faithful interactive view of today's sidebar + floating Session card.
- `Layouts / 02 Alt A — Stage & Dock` — Recommended tabbed studio dock + persistent top transport bar.
- `Layouts / 03 Alt B — Patchbay Studio` — Bottom 3-column audio → route → motion signal-flow rack.
- `Layouts / 04 Alt C — Minimal VJ HUD` — Canvas-first capsules. The corner card is the live stem path. The top capsules change the virus (13 capsids and the mesoscale virions) and the audio source (presets, file, URL).
- `Layouts / 04b Alt C — Three looks` — The same HUD in Console, Folio, and Optic, side by side.
- `Layouts / 04c Alt C — Interfaces people keep` — The same HUD as Ableton clips, a Figma toolbar, and Things.
- `Layouts / 04d Alt C — Preset pulldowns` — The chosen glass HUD, checked against the app on 2026-11-29. The audio preset is a pulldown of the featured presets. The routing library is the app's (save, saved list, Defaults, inspired sets, delete, export, import). Routes use the live row (curve, gain 0–20, hit threshold, stand-in, Who), not the pending floor, release, or prominence sources. Motions, Stems, Clip Reactivity, and Prominence collapse and match the cards; Onset Weight, Temperature, and sphere/plane clip creators stay off this story. A new song, playlist, or URL shows a 25 s delay bar. Zen and the control that brings the HUD back share the bottom-right slot.
- `Layouts / 05 Alt E — Three machines` — Cabinet, Orbit, and Board. The layout changes. The performance does not.
- `Layouts / 06 Alt D — Stage Strip` — C's stage, with separation, listen, events, motions, and sync on one bottom strip.
- `Components / Route Row & Hidden Controls (D3, D5, D13)` — Side-by-side preview of the upgraded route card (`Floor`, `Release`, `Gain 0–40`, `8/8 Who` lock, Prominence sources), Prominence tuning, Stem `WebGPU/WASM` + `Delay`, and `Clip Reactivity` creation buttons.
