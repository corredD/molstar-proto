# Virus on the Rock UI

The interface as built (read at `b1cdfbb72` plus the uncommitted work), card by card in sidebar order, with each
control's label, range, default and what it does. **Mismatch** marks a label or help text that says something the code
does not; the text is to follow the code (decision 14, [architecture.md §7](architecture.md#7-decisions-ludo-2026-11-26)).

## 1. Layout

- The Mol\* viewport fills the page; the Mol\* left panel, sequence, log and remote state are hidden; its viewport
  controls and settings stay (screenshot reachable there).
- The performance HUD (`ui/perform-hud.tsx`, the glass Alt C screen) over it: the only layout. The legacy sidebar, its UI switch ("Legacy UI / New UI") and the session panel's "✕" / "i" are gone (Ludo, 2026-11-29); sections 2 and 3 below say where each of their controls is now.
- A full-screen SVG overlay (histogram, wave lines, radial ring); opacity 1 playing, 0.58 loaded, 0.22 otherwise. While any stem speaker is on, the wave lines are only those of the routes of the stems heard (`ui/wave-lines.ts`: drums for stemDrums, stemKick and stemSnare; bass for stemBass and stemBassNote; other; vocals); the mix bands, beat and loudness are hidden, since the mix is muted. All speakers off: every enabled route. The wave lines count the speakers only once the mix is muted (the status's `mixMuted`: from the first stem chunk heard; before it the mix is heard whichever speakers are on, so every route is drawn); the router rests the same routes from then (audio-routing-spec rule 6); the histogram bars and the waveform are read from the stems as heard from then, and the ring's pulse (mix loudness, beat, bass) is not drawn (Ludo, 2026-11-28, heard-sync).
- The HUD. Top left: the loaded virus menu, Blob / Spacefill, Random, **Clear scene** and, last on the same row, a small round **(i)** (Ludo, 2026-12-03) that shows or hides the entry card (see "The entry card" below). Top centre (right of the top-left row below 1620 px; a second row under it below 1440 px, the entry card then lower): play, the audio source menu, the preset, Rec, Edit Patch, **Share** (copies the link; a small popover shows it to copy by hand, with the notes on what it leaves out, and **Save to gallery**, which keeps the preset under My presets of the gallery page; a toast says "Link copied"), and a **Presets** chip beside the preset select (a button that opens the Presets modal, below). Bottom right: Bars, Waves, Ring, Clip, Zen, and right of that pill, outside it, the build's version (`v<yyyy.mm.dd> · <commit>`, `dev · <commit>` on a dev build; the title adds the build time and the Mol\* version: `version-label.ts`, Ludo 2026-12-03). While a song is loaded and not playing and the user did not pause it (autoplay blocked, or the song ended), the play button pulses after 1.5 s and its title says to click it (`playNudge`; a still ring with reduced motion). While the late guard has paused the startup song for a stem model still downloading (`startup-guard.ts`, only on a slow first visit: the song plays at once otherwise) the play button stays live and does not pulse; its title reads "Play now: the stem model is downloading, 42 of 126 MB (the song waits for it, the stems join once it is in)", a toast says the music waits, and a click starts the song at once (`playButtonTitle`). Zen hides the capsules and leaves Zen alone in that corner; it hides Mol*'s own viewport toolbar too (its buttons and any panel they opened), so nothing but the scene and the Zen pill is over the canvas (Ludo, 2026-12-21). Under the top bar, one line names **the song heard now** (`♪ artist - title`, Ludo 2026-12-21), from the stream's ICY titles: the song already playing at once, then each new one when it is heard (the audio delay later), with Random on or off; nothing is drawn for a station that sends none (FIP), a file, or after the title connection drops. The entry card has a **close button** (the (i) shows it again). Rec records live: a click turns it red with the elapsed time (m:ss), a second click downloads `votr-<model>-<preset>-<date>.webm` (`.mp4` where the browser records only mp4): the Mol\* canvas (no overlays) and the sound that is heard; disabled with a title when the browser has no MediaRecorder. The take is kept in memory: a reload or a closed tab while recording loses it; it stops itself at 10 minutes. The drawer (Edit Patch) holds the cards: Virus (load), Routes, Motions, Stems, Clip Reactivity, Prominence, **Axis Mode**, **Entries**, **Session** (the last three folded, moved from the sidebar).
- **Clear scene** (Ludo, 2026-11-29): removes every structure and the downloads under them, turns Random off, restores the representation mode a mesoscale example switched, frames the camera. The audio, the routes and the preset stay: the song does not stop. Disabled while a model loads. Why: PDB ids added from the loader stack on a grid; many exhaust the GPU's buffers and Chrome logs `GL_INVALID_OPERATION: glDrawElementsInstanced: Insufficient buffer size`.
- **Heard-in bar** (Ludo, 2026-11-29): "Music in N s", filled by `1 − heardInMs / delay`, at the top of the HUD while the status's `heardInMs > 0`: the manager reports the real moment the delay line starts handing over sound, so the bar shows at boot, after a source change, and after a seek or a replay, and waits for a stream to buffer. It is not a timer of the HUD's buttons. Hidden when the delay is 0. The HUD shows "Heard N s late" beside Stems.
- **The model's name** (Ludo, 2026-12-01): after each load, its name in Mark Howarth's protein letters flies in from the right edge, holds 4 bars right of the scene and leaves by the top edge (`name-flight.ts`). No control: it is not a structure (no Entries row, not picked, no Who). Clear scene removes it too.
- Drag and drop anywhere: the first audio file plays, the rest load as structures.
- Keyboard: Enter in the PDB id and the Audio URL. No shortcuts of its own.

## 2. Sidebar cards (now the drawer and the HUD)

The sidebar is gone; its cards live on in the drawer, and what had a HUD control already uses it: Audio (the audio menu and play), Audio Presets (the preset select), Representation (Blob / Spacefill), Visualizers (Bars, Waves, Ring), Load Structure (the virus menu and the drawer's Virus section). The header, the intro text and the tempo readout moved (the tempo to Session). The text below is the cards' record.

**Header.** "Virus on the Rock", "←".

**Intro.** "Minimal audio-reactive virus viewer. Drag a structure or audio file anywhere onto the viewport, or use the
inputs below."

**Load Structure.**
- PDB ID (default `2tbv`, placeholder `2plv`), Load: adds.
- Chips 2TBV, 2PLV: fill and add.
- Random (toggle). **Mismatch**: turning it on says "Next model at the next song." and loads one at once.
- Mesoscale chips: SARS-CoV-2, HIV, HIV (cellPACK), Exosome, Machinery of Life, Nipah (localhost); tooltip = size and
  atoms; disabled while a model loads; replace all.
- Status: "Loading X…", or the song-change note when Random is on.
- Browser File (multiple): adds.

**Audio.**
- Audio File (`.mp3, audio/*`).
- Audio Source: Plus FM, Maple Leaf Rag, FIP Hi-Fi AAC, Le Son Parisien FLAC (default); "Custom URL" when the field
  matches none. Picking fills the URL only.
- Audio URL, Load URL.
- Play Current / Pause Current (disabled until loaded).
- Warning when the analysis reads silence for 2 s while playing (CORS).
- Help on the stream, the fallback and autoplay.
- "Tempo: NNN BPM" (a help line, tempo-bar, 2026-11-29) once a steady beat is locked (confidence ≥ 0.3 and the pulses on the beat grid); nothing otherwise, so ragtime, rubato and ambient music show none.

**Stem Separation.**
- Chips Off, Spleeter 4-stem, HTDemucs, SCNet. Startup is HTDemucs, Audio Delay 25 s (Ludo, 2026-11-29). 0 would show
  "Default (10 s)" for HTDemucs.
- Four meters (drums, bass, other, vocals); faded when they are band stand-ins. A small speaker toggle beside each
  (disabled with no model; off at startup, not saved): the separated stem is heard instead of the mix, in time with the
  visuals; the mix is muted while any is on (from the first stem chunk that plays), back when all are off.
- Status line (`ui/cards/stem-status.ts`): provider, % of real time, seconds ahead, and "(behind: x s lost per run)" while the model falls behind the window and loses audio.
- The HUD's stem badge (before Rec) and the Stems card's: "Failed · Retry" is a button when the model failed to load; a click loads the same model again on a fresh worker (Ludo, 2026-12-01).
- While the model downloads (Ludo, 2026-12-20) the badge reads the share done, "HTDemucs 33%", and its title and the
  Stems card's status line "Downloading HTDemucs — 42 of 126 MB (first visit only)."; read from the browser's cache,
  "From cache" and "HTDemucs from this browser's cache." (no percentage); once every file is in, "Starting" ("…:
  starting the model..."). Before the first file lands, "Loading" ("Loading HTDemucs"). After a failed load the line says "HTDemucs failed to load (TypeError: Failed to fetch): retrying in 2 s (1 of 2)" (twice, 2 s then 5 s), then "Failed · Retry".
- Lookahead: Off / On chips (on at startup; title: the analysis reads ahead of what is heard by its own lag).
- With a model or lookahead on: Audio Delay, a range row 0–25 s, step 0.5, committed on release, the value
  "Default (X s)" at 0 (the model's, else 0.25 s). With lookahead on: Lead Trim, −50 to 100 ms, step 1.
- "The audio is heard X s late [so the stems line up with it][; the analysis runs Y ms ahead of it]." whenever the
  delay is above 0; the Stem sources hint with a model on. The Off chip's title: "No separation: the stems come from
  the frequency bands."
- Missing: provider (WebGPU / WASM).

**Audio Routing.** One block per route:
- Enabled, Source, Mode (Level / Hits), ×. Sources end with Beat LFO (1/1), (1/2), (1/4) (a cosine on the tempo's phase, 1 on the beat, once per 1, 2 or 4 beats) and Bar phase (4 beats) (a sawtooth 0–1 over the counted bar); all four read 0 without a tempo lock; then "Onset (flux)", "Percussive level", "Harmonic level" (no stems needed).
- → Target (Motion loop follows Whole object; the last two: Camera step (every rise), Colors: theme (on events)), Curve (Linear / Log / Exp). Source labels added: Pitch (dominant frequency), Loudness (vs. the song, soft), Section (rise), Section (fall). Sources end with Beat LFO (1/1), (1/2), (1/4) and Bar phase (4 beats) (all four read 0 without a tempo lock).
- On a route to "Colors: theme (on events)": a row Mode (Cycle / Pick) and "Min. X s" (0.5-10 s, default 3), then one chip per theme
  (Mol*'s labels: Chain Id, Hydrophobicity, Entity Id, Sequence Id, Residue Name, Model Index, Secondary Structure, Illustrative; the first four on, the ones with the shortest frame gap),
  in that order; the last one on cannot be turned off.
- Who: "the whole view" for camera, opacity, clip, background, step, duck, theme; otherwise a level (All, Model, Entity,
  Instance, Chain; + Residue, Atom for wiggle, illumination, spectrum), a choice, and ◎ (from the selection).
- Gain 0–20, step 0.1; a live meter, full at 8.
- Hit threshold 0–0.95, step 0.05 (title: "Hit threshold: the source at or under it sends nothing; above it, the rest is
  spread over the full range"); Stand-in checkbox (title: "Only while no stem events arrive (no model, or the model
  falling behind)"). The Mode select's title on an event source: "An event source is a hit already: Level and Hits
  both read its strength on the frame it is heard"; on a Section source: "A section source is a change already: Level and Hits read it the same".
- No stems: a select, (default "same", then every source but the stem events, which read 0 with no model) below Hit threshold and Stand-in (the Tune rows have no more room) in its own row, label "No stems:" (title: "The source this route reads while no stem model runs (separation off, or the model not ready); with a model running it reads its own source"); "same" clears the field.
- Attack 0–2000 ms, step 10 (title: "Attack: how long the rise takes (63 % of the way in this long); 0 is immediate, which a hit wants, and a held note swells in over 300-800 ms"), above the Hit threshold.
- Missing: floor and release. **Mismatch**: an imported gain above 20, or an imported attack above 2000 ms, shows the slider pinned.
- Buttons: + Add route (drums hits → symmetry axes, gain 1), + Instance wave (drums → wave, gain 6), Defaults.
- Library: Name ("My routing"), Save, Saved… (Saved in this browser; Inspired by acclaimed audio-visual works), Delete
  (not for built-in), Export, Import, Copy link (the same popover as Share). While Saved… is still empty and the live routes match a routing saved in this
  browser, that name is selected. Startup stores pump2 when this browser has no routing of that name, and selects it.
- Once 8 routes are narrowed, the level select of every route still on All is disabled (title: the note), and the note "8 routes
  are narrowed (on or off): widen one to All first" shows once at the top of the card; the Who ▸ picker in Loaded Structures disables those routes' options
  (D3).
- Help: "Up to 8 routes can be narrowed at once; then the Who of the others is disabled."

**Prominence.** Radar (190 px) and "band NN%". **Mismatch**: the help says to tune Onset Weight and Temperature; there
are no such controls.

**Representation.** Spacefill / Blob Surface (default).

**Audio Presets.** Drums & Bass Burst, Lpump, Viruspump (default, Ludo 2026-12-03), Heartbeat, Club Pump, Phrase Tour, Parts tower, Soft Focus, Spectral Garden, Steady & Hits, Section Palette, Full
Spectrum. Replace the routes. The routes the page opens on are the saved routing pump2, not this preset's. Each chip's tooltip says what moves on what. Subtle Drift, Stem Drift, Bass + Spectrum,
Bass Groove Strong and Ambient Pulse left the chips (lane presets, 2026-11-28: scored, they saturate or go dead on some
clips; they stay in the shared list). **Mismatch**: Stem Drift's description says it is picked when separation goes on.

**Motion Targets.** Atom Wiggle, Instance Beats, Whole Object (+ Uniform / Spectral). Effect Sensitivity:
- LOD Scale Off / On.
- Beat Threshold 0–2, 0.01, 1.1. **Mismatch**: the manager's range is 0.5–4, and the beat cycle no longer reads it.
- Atom Wiggle 0–16 (1), Instance Beat 0–200 (1), Whole Object 0–32 (1), Axis Amplitude 0–200 (15).

- **Motion Targets, Motion loop** (2026-12-01; Shape 2026-12-02): chips Off / Tower / Vortex / Gravity / Attract / Shape / Cycle (the app starts on Cycle), a Loop period slider (s, 2-30) and a note: the loop always runs, its route sets the speed (0.5x to 2x), a new choice starts at the end of the round, a locked tempo rounds the period to whole bars.
- **Motion loop, Shape** (2026-12-02): with Shape or Cycle chosen, a "Shape" row of chips Cycle / Heart / Star / Smiley / Face / Mol* / AUTINLAB / Picture (Picture only once one is loaded; Cycle: each round of Shape takes the next) and a "Shape from picture" chip (a file picker, image/*); an image dropped on the row does the same. The picture stays in the page.

**Clip Reactivity.** Off / On (the HUD's **Clip** button is the same switch), Scale 0–4 (1). On works at once (Ludo, 2026-12-21, `auto-clip.ts`): with no plane it adds one through the middle, across the axis nearest the view, cutting the viewer's side; with no Clip position route it adds bass hits → Clip position, sized to move the plane to the edge at a full hit (the slice closes, and opens again between notes) and refitted to the next model; a preset's new routes get it back. Off takes away what it added; a plane or clip route of the user's own stays; the
app cannot add one.

**Axis Mode.** Off / On (default On). X / Y / Z, Assembly; Local / Global (not with Assembly); Manual / Beat Cycle;
order chips Auto + N-fold (Manual); Cycle Uses (X, Y, Z, folds; default the folds); Cycle Every N Beats 1–8.
**Mismatch**: it counts rises of the symmetry-axes drive, not beats.

**Visualizers.** Histogram, Wave Line, Circle. **Mismatch**: the help says "waveform line"; it is one line per route.

**Loaded Structures** (collapsed). The tree (wip): eye, label, Who ▸, Remove; mesoscale parts under their example.

## 3. Session card (the drawer's Session fold)

Structure ("ENTRYID | label"), Audio, Playback (Playing / Stopped), Preset, Axis Mode ("Beat Cycle · X", "Manual ·
5-fold", "Assembly unavailable", …).

## 4. Leftovers to clear

- `vor-wave-gradient` and `.vor-wave-line` (unused since wave lines are per route).
- Two stacked JSDoc blocks above `MesoscaleExample`; misplaced ones above `chooseRepresentationMode` and
  `RepresentationMode`; `ensureSpacefillRepresentation` applies the mesoscale preset.

## The entry card (top right, Ludo 2026-12-02)

What the entry is and where it comes from, for the structure loaded last (a mesoscale example is one entry, its parts together). Top right, 66 px from the top (118 px below 1440 px wide, 166 px below 860 px) and 56 px from the right (clear of Mol*'s viewport icons), 290 px wide, scrolling if long; the glass of the HUD pills. Shown by default; the **(i)** at the end of the top-left row (after Clear scene) hides and shows it (`aria-pressed`), the choice kept while the tab is open in `sessionStorage` (`votr.entryCard.shown`, in try/catch), so every visit opens with the card shown (Ludo, 2026-12-03). Zen hides it with the rest of the HUD.

- **The name**, then a line saying which one when several are loaded ("2 of 3 loaded").
- **A summary with a source link**, for the 13 capsids and the mesoscale examples with a verified line (`entry-info.ts › EntryInfos`, each line sourced by a DOI; no T number unless the source states it). An entry with no verified line (Machinery of Life, Nipah, a file, a PDB id outside the catalog) shows provenance only.
- **Provenance, from the loaded data**: from (PDB, mesoscale example, local file), the file name, the title, the organism (`entity_src_gen` / `entity_src_nat`), the method and resolution (`exptl`, `refine`, `em_3d_reconstruction`), the atom count (a mesoscale example), the primary citation, and links to the PDB entry and the DOI (PubMed when the entry has no DOI). A field the file does not have is not drawn. The PDBe file Mol* loads has no release date, so there is no release year, only the citation's.
- A mesoscale example also shows its paper (authors, title, journal, year, DOI).


## The Presets modal (Ludo, 2026-12-03)

The HUD's Presets chip (`aria-haspopup='dialog'`) opens a modal over the app: the page stays, the model and the song keep playing. Sections **Featured**, **My presets** (saved from Share, this browser), **All presets**; the cards are the gallery page's (`gallery/cards.ts`, `modalSections`). A card applies its preset in place (`applyShareFragment`: preset, routes, motion loop, analysis, animation; the card's structure and audio are ignored), closes the modal and toasts the preset. Esc, Close and a click on the backdrop close it without change; focus moves in and returns to the chip. Loops load only while the modal is open (`preload='none'`) and play on hover. The applied preset is the active one, so Share keeps the current model and audio. `gallery.html` stays as the standalone page.

## The gallery page (`gallery.html`, Ludo 2026-12-03)

A page beside the app, its own bundle (no plugin, no WebGL), dark like the app (the `--vor-*` tokens; the app has no light mode). A header (Presets, one line, **Back to the app**), then three sections of cards: **My presets** (saved from Share; an empty line says how, each card has Delete), **Featured** (`FeaturedPresetNames`, in their order), **All presets** (the rest, in the registry's order). A card is a link to `index.html#p=...`: a looping muted video (360x240, poster while it loads), the label, the first sentence of the preset's description. Videos play only in view (IntersectionObserver) and pause out of it; a missing recording leaves the poster and the card still opens the preset. A saved card plays the loop of its base preset. Storage that is blocked shows an empty My presets and no error.
