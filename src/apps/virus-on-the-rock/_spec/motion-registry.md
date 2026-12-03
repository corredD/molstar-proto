# Motion registry: sources, motions, loops, presets

One page for what the audio can drive and how. Every audio source, every motion (route target), every motion loop and
every preset of the menu is a row below; `_spec/motion-registry.spec.ts` reads this page and fails, naming the id, when
the code has an id with no row, or a row names an id the code does not have (and when a label, a switch, a Cycle
membership or a chip/menu place differs). The routing contract stays in [audio-routing-spec.md](audio-routing-spec.md);
the behaviour and status of each feature in [features.md](features.md).

Read at `origin/virus-on-the-rock` of 2026-12-02. The `shape` loop of PR #99 had not merged: whichever of that PR and
this one merges second adds its row to the loops table and its line to the Cycle sentence.

## 1. Sources

A source is one number per frame that a route reads (`AudioRouteSources`, `src/mol-plugin-state/manager/audio-routing.ts`).
Stem sources need a separation model; without one the three level stems read a band stand-in and the three event
sources read 0 (a route's own `noStemsSource` and `standIn` settings cover that case).

<!-- registry:sources -->
| Source | Label | What it measures | Range | Needs a stem model | Stand-in without one |
| --- | --- | --- | --- | --- | --- |
| `stemDrums` | Drums (stem) | Level of the separated drums stem (dB under its own running peak, `stem-separator.ts`); instant attack, 160 ms release | 0-1 | yes | Band stand-in: onset of sub-bass, bass or beat over its running peak, squared; or the route's `noStemsSource` (default drums route: `onsetFlux`) |
| `stemBass` | Bass (stem) | Level of the separated bass stem | 0-1 | yes | Louder of the sub-bass and bass bands |
| `stemOther` | Other (stem) | Level of the separated "other" stem | 0-1 | yes | Mean of the low-mids, high-mids and treble bands |
| `stemVocals` | Vocals (stem) | Level of the separated vocals stem | 0-1 | yes | The mids band |
| `stemKick` | Kick (stem events) | Strength of a kick event on its frame, from the drums stem (dB under the loudest recent kick) | 0-1, 0 between hits | yes | None: reads 0 (events are not live); use `noStemsSource` or a stand-in route |
| `stemSnare` | Snare/hats (stem events) | Strength of a snare or hi-hat event on its frame, from the drums stem | 0-1, 0 between hits | yes | None: reads 0 (events are not live); use `noStemsSource` or a stand-in route |
| `stemBassNote` | Bass notes (stem events) | Strength of a bass-note event on its frame, from the bass stem | 0-1, 0 between notes | yes | None: reads 0 (events are not live); use `noStemsSource` or a stand-in route |
| `beat` | Beat | Beat pulse: spectral flux over its running baseline, fast attack, 160 ms release (`audio-reactor.ts`) | 0-1 | no | - |
| `amplitude` | Loudness | RMS loudness of the audio, smoothed (25 ms attack, 180 ms release) | 0-1 | no | - |
| `songLoudness` | Loudness (vs. the song) | Loudness against its own 8 s running average in Level mode: average reads 0.5, twice it or more reads 1 | 0-1 | no | - |
| `subBass` | Sub-bass | Energy of the 20-60 Hz band | 0-1 | no | - |
| `bass` | Bass band | Energy of the 60-250 Hz band | 0-1 | no | - |
| `lowMids` | Low-mids | Energy of the 250-500 Hz band | 0-1 | no | - |
| `mids` | Mids | Energy of the 500-2000 Hz band | 0-1 | no | - |
| `highMids` | High-mids | Energy of the 2-8 kHz band | 0-1 | no | - |
| `treble` | Treble | Energy of the 8-20 kHz band | 0-1 | no | - |
| `midsTreble` | Mids/Treble | Weighted mix of the overall mix, mids, high-mids and treble bands | 0 to 1.3 in practice (capped at 2) | no | - |
| `beatLfo1` | Beat LFO (1/1) | Cosine wave at the tracked tempo, one cycle per beat (`audio-tempo.ts`) | 0-1; 0 with no tempo lock | no | - |
| `beatLfo2` | Beat LFO (1/2) | Cosine wave at the tracked tempo, one cycle per 2 beats | 0-1; 0 with no tempo lock | no | - |
| `beatLfo4` | Beat LFO (1/4) | Cosine wave at the tracked tempo, one cycle per 4 beats | 0-1; 0 with no tempo lock | no | - |
| `barPhase` | Bar phase (4 beats) | Sawtooth over the 4 beats of a counted bar | 0-1; 0 with no tempo lock | no | - |
| `dominantFrequency` | Pitch (dominant frequency) | Loudest FFT bin's frequency on a log scale, A2 (110 Hz) up 5 octaves | 0-1; 0 under 110 Hz | no | - |
| `songLoudnessSoft` | Loudness (vs. the song, soft) | Loudness over its 8 s running average, r / (1 + r) in Level mode: 0.5 at the average, never clamped | 0-1 | no | - |
| `sectionRise` | Section (rise) | Loudness over the last 1.5 s against the last 12 s; positive change (a drop), 4 s warm-up reads 0 | 0-1 | no | - |
| `sectionFall` | Section (fall) | Same comparison; negative change (a breakdown), 4 s warm-up reads 0 | 0-1 | no | - |
| `onsetFlux` | Onset (flux) | Max-filtered log-spectral flux, summed over bands (`audio-flux-hpss.ts`), for music with no stems | 0-1 | no | - |
| `percussive` | Percussive level | Percussive part of a median-filter split, RMS over bands (`audio-flux-hpss.ts`) | 0-1 | no | - |
| `harmonic` | Harmonic level | Harmonic part of the same split, RMS over bands (`audio-flux-hpss.ts`) | 0-1 | no | - |

## 2. Motions (route targets)

A motion is one channel: the routes that point at it add up to one drive (0 to 40) that something consumes
(`AudioRouteTargets`, same file). `Switch` is the animation flag that must be on for the target to move anything
(`MotionFlagOfTarget`, `src/mol-plugin-state/helpers/audio-reactive-presets.ts`); `-` means none. `Who` is whether a route
to it can be narrowed to a model, entity, instance or chain.

<!-- registry:targets -->
| Target | Label | What moves on screen | Drives (uniform or CPU channel) | Switch | Who | Shader or CPU file |
| --- | --- | --- | --- | --- | --- | --- |
| `symAxis` | Symmetry axes (beat cycle) | Instances kick out along the structure's symmetry axes; also feeds the axis beat cycle in the app | `uAudioDriveSymAxis` (plus app.tsx axis cycle) | `instanceTumbleEnabled` | yes | `common-animation.glsl.ts` (`applyTumble`) |
| `instanceRandom` | Instances: random | Instances tumble and drift in random directions | `uAudioDriveInstanceRandom` | `instanceTumbleEnabled` | yes | `common-animation.glsl.ts` (`applyTumble`) |
| `instanceAxis` | Instances: along an axis | Instances move along a chosen axis | `uAudioDriveInstanceAxis` | `instanceTumbleEnabled` | yes | `common-animation.glsl.ts` (`applyTumble`) |
| `instanceNormal` | Instances: along the normal | Instances move along their normal (out from the surface) | `uAudioDriveInstanceNormal` | `instanceTumbleEnabled` | yes | `common-animation.glsl.ts` (`applyTumble`) |
| `instanceWave` | Instances: position wave | A wave of position offset travels across the instances | `uAudioDriveInstanceWave` | - | yes | `common-animation.glsl.ts` (`applyTumble`) |
| `wiggle` | Atoms: wiggle | Atoms jitter in place | `uAudioDriveWiggle` | `atomWiggleEnabled` | yes | `common-animation.glsl.ts` (`applyWiggle`) |
| `object` | Whole object | The whole object (all instances) moves as one | `uAudioDriveObject` | `objectTransformEnabled` | yes | `common-animation.glsl.ts` (`applyObjectTransform`) |
| `motionLoop` | Motion loop | The speed of the motion loop (tower, vortex, gravity, attract), 0.5x at no drive to 2x at full; the loop runs without it, on its own CPU clock | `uOrderDrive`, `uLoopPhase` (loop clock, not the route drive; the route drive paces the clock) | - | no | `common-animation.glsl.ts` (`applyLoop`), `motion-loop.ts` |
| `illumination` | Illumination | Surfaces glow brighter | `uAudioIllumination` (all) and per-vertex scoped glow | - | yes | `apply-light-color.glsl.ts`, `common-animation.glsl.ts` |
| `cameraZoom` | Camera zoom | Field of view narrows (zooms in) | CPU: camera fov (`cameraZoomFov`) | - | no | `cpu-channels.ts`, `canvas3d-channel-target.ts` |
| `cameraSpin` | Camera spin | Camera orbits steadily around its target | CPU: camera position (`cameraSpinAngle`) | - | no | `cpu-channels.ts`, `canvas3d-channel-target.ts` |
| `cameraRock` | Camera rock | Camera swings back and forth | CPU: camera position (`cameraRockAngle`) | - | no | `cpu-channels.ts`, `canvas3d-channel-target.ts` |
| `colorSpectrum` | Colors: spectrum | Hues rotate around the colour wheel | `uAudioHue` (all) and per-vertex scoped hue | - | yes | `apply-light-color.glsl.ts`, `common-animation.glsl.ts` |
| `opacity` | Opacity (fade) | Objects fade out, drawn transparent meanwhile | CPU: render objects' `alphaFactor` (`opacityFactor`) | - | no | `cpu-channels.ts` |
| `clipPosition` | Clip object: position | A clip plane slides along its normal | CPU: `uClipObjectPosition` of each render object | - | no | `cpu-channels.ts` |
| `clipSize` | Clip object: size | Non-plane clip shapes grow | CPU: `uClipObjectScale` of each render object | - | no | `cpu-channels.ts` |
| `background` | Background flash | Background colour flashes toward white on a rise | CPU: `renderer.backgroundColor` (`backgroundFlashShare`) | - | no | `cpu-channels.ts`, `canvas3d-channel-target.ts` |
| `cameraStep` | Camera step (phrases) | Camera turns by a fixed step on each phrase (first beat of every 4th bar under a tempo lock, else every Nth rise) | CPU: camera position (`updateCameraStep`) | - | no | `cpu-channels.ts` |
| `duck` | Duck the other routes | Nothing directly: lowers the other routes while it fires, like a sidechain, down to a 0.1 floor | Router scale in `AudioRouter.update` (no uniform) | - | no | `audio-routing.ts` |
| `cameraStepEach` | Camera step (every rise) | Camera turns by a fixed step on every rise of the route | CPU: camera position (`updateCameraStep`) | - | no | `cpu-channels.ts` |
| `colorTheme` | Colors: theme (on events) | Colour theme of the structure changes on each rising edge (cycle) or by level (pick) | app.tsx `ThemeCycle` (`drives.colorTheme`) | - | no | `theme-cycle.ts`, `app.tsx` |

## 3. Motion loops

A loop is a closed motion of every instance that the routes distort (`MotionLoopKindOptions`,
`src/mol-geo/geometry/motion-loop.ts`); parts keep their real size (AGENTS.md, Ludo 2026-12-01). Cycle runs the members
marked `yes` one per round (`MotionLoopCycle`).

<!-- registry:loops -->
| Loop | Label | What the parts do | Layout and shader | State | Cycle |
|---|---|---|---|---|---|
| `off` | Off | Nothing runs: the clock stays at phase 0 with amplitude 0 and no part is moved. | `src/mol-geo/geometry/motion-loop.ts` (`MotionLoopClock`; the default setting is `off`) | nothing runs | no |
| `tower` | Tower | Every part flies to its slot in a tower beside the scene, holds, and flies back (a shelf per part group, staggered by rank, arcing toward the camera). | Layout `src/apps/virus-on-the-rock/order-tower.ts`; motion `applyLoop` in `src/mol-gl/shader/chunks/common-animation.glsl.ts`; constants in `motion-loop.ts` (`LoopTower*`, `LoopHold*`) | closed form (home position, rank, phase) | yes |
| `vortex` | Vortex | Parts swirl round an axis through the scene (fast in the core, slower outside), spiral out and up, and unwind back. | Axis from `order-tower.ts`; motion `applyLoop` in `common-animation.glsl.ts`; constants `LoopVortex*` in `motion-loop.ts` | closed form (home position, rank, phase) | yes |
| `gravity` | Gravity | Parts fall to a floor below the scene, bounce, rest, and rise back, a shelf after another. | Down direction from `order-tower.ts`; motion `applyLoop` in `common-animation.glsl.ts`; constants `LoopFloor`, `LoopFall*`, `LoopBounce*` in `motion-loop.ts` | closed form (home position, rank, phase) | yes |
| `attract` | Attract | A point on a closed path pulls every part, which speeds up, drags, piles up round it and scatters; a spring then brings all parts home. | `src/mol-geo/geometry/attract.ts` (reference step), `src/mol-gl/attract-sim.ts` (GPU pass), `src/mol-gl/shader/attract.frag.ts`; read in `applyLoop`; constants `Attract*` in `motion-loop.ts` | texture (offset and velocity per part in float textures; `attractTexturesWanted` is true for `attract` and `cycle`) | yes |
| `shape` | Shape | Every part flies, at its real size and never mirrored, to its slot in a shape facing the camera (heart, star, smiley, face, Mol*, AUTINLAB, or a picture the user loads), holds it while the routes shake it, and flies home; no two slots overlap. | Targets `src/apps/virus-on-the-rock/shape-targets.ts` (placement at real size, matched along a Hilbert curve) and `shape-sources.ts` (the shapes); texture `src/mol-gl/shape-target-texture.ts`; motion `applyLoop` in `common-animation.glsl.ts` | texture of targets, set once per round; the motion is a closed form of the phase | yes |
| `cycle` | Cycle | Runs the Cycle members (tower, vortex, gravity, attract, shape) one per round, switching where the phase wraps and all parts are home. | `MotionLoopCycle`, `nextLoopKind`, `MotionLoopClock` in `src/mol-geo/geometry/motion-loop.ts`; each round uses that member's shader path | per round: closed form for tower, vortex, gravity; texture for attract | no |

## 4. Presets

A preset sets the analysis, the shapes of the motions, the routes and, for some, a loop (`AudioReactivePresetDefinitions`,
`src/mol-plugin-state/helpers/audio-reactive-presets.ts`). `chip` is in `FeaturedPresetNames` (`src/apps/virus-on-the-rock/catalog.ts`),
the others are `menu`: in the Mol* procedural-animation panel and the mesoscale explorer, not in the VotR picker. "hit trio on X g" is `hitRoutes`: the kick at level g, the bass note at 0.45 g, and the beat
onset as the stand-in that acts only without stem events.

Every preset has a card on the gallery page with its recorded loop: `gallery/recordings/<preset>.webm` and `<preset>.jpg`, written by
`scripts/votr-gallery/record-presets.mjs` (re-run it after a preset changes). `_spec/preset-gallery.spec.ts` fails for a preset with no
recording unless `GalleryNotRecorded` (`gallery/cards.ts`) lists it. A new preset: record it (recipe "Add a preset" below).

<!-- registry:presets -->
| Preset | Label | Menu | Routes (source > target, mode, gain) | Motions on | Loop | Analysis | Origin |
|---|---|---|---|---|---|---|---|
| `drums-bass-burst` | Drums & Bass Burst | chip | getDefaultAudioRoutes: stemDrums>symAxis onset 6.5 (stand-in; no stems: onsetFlux); stemBass>symAxis level 6.5 (stand-in); stemOther>wiggle level 2 floor 0.2; stemVocals>illumination level 0.6; stemKick>symAxis level 6.5; stemBassNote>symAxis level 3 | wiggle, tumble (axis, assembly), object (on, still until a route drives it) | - | own (same values as BurstAnalysis) | Reference preset, added with the routing (git 05f17081e9); symAxis gain 6.5 was Ludo's pick 2026-11-25 (comment in audio-routing.ts) |
| `punchy-drums` | Punchy Drums | menu | from the animation (getPresetRoutes): highMids>wiggle level 0.8; beat>instanceRandom level 2.6 (tumble is in noise mode) | wiggle, tumble (noise); object off | - | own | Original set, git 3700c2b757 (Add audio-reactive procedural animation controls) |
| `bass-groove` | Bass Groove | menu | from the animation: lowMids>wiggle level 0.7 floor 0.05; bass>symAxis level 1.55 floor 0.14; bass>symAxis level 0.8 | wiggle, tumble (axis, assembly); object off | - | own | Original set, git 3700c2b757 |
| `bass-groove-strong` | Bass Groove Strong | menu | from the animation: lowMids>wiggle level 0.4 floor 0.02; bass>symAxis level 2.0 floor 0.22; bass>symAxis level 0.8 | wiggle, tumble (axis, assembly); object off | - | own | Original set, git 3700c2b757 |
| `bass-spectrum` | Bass + Spectrum | menu | from the animation: midsTreble>wiggle level 1.65 floor 0.14; bass>symAxis level 1.9 floor 0.18; bass>symAxis level 0.8; midsTreble>object level 0.9 floor 0.08 | wiggle, tumble (axis, assembly), object | - | own | Original set, git 3700c2b757 |
| `subtle-drift` | Subtle Drift | menu | from the animation: midsTreble>wiggle level 1.2 floor 0.1; bass>symAxis level 1.2 floor 0.12; bass>symAxis level 0.8; midsTreble>object level 0.7 floor 0.06 | wiggle, tumble (axis, assembly), object | - | own | VotR default preset once (git 021f978906: Subtle Drift as default) |
| `stem-drift` | Stem Drift | menu | from the animation: stemOther>wiggle level 1.3 floor 0.1; stemDrums>symAxis level 1.4 floor 0.04; bass>symAxis level 0.8; stemBass>object level 0.8 floor 0.05 | wiggle, tumble (axis, assembly), object | - | own | Added with browser stem separation (git 1a32a9c8a0); its description says it is picked when Stem Separation is turned on; nothing does that (features.md marks it Broken) |
| `ambient-pulse` | Ambient Pulse | menu | from the animation: midsTreble>wiggle level 1.35 floor 0.22; midsTreble>object level 1.25 floor 0.18 (its amplitude>tumble route is dropped: tumble is off) | wiggle, object; tumble off | - | own | Original set, git 3700c2b757 |
| `performance` | Performance | menu | from the animation: bass>symAxis level 1.4 floor 0.14; bass>symAxis level 0.8 (no wiggle route: wiggle is off) | tumble (axis, assembly); wiggle off, object off | - | own | Original set, git 3700c2b757 |
| `full-spectrum` | Full Spectrum | chip | from the animation: midsTreble>wiggle level 1.55 floor 0.12; amplitude>instanceRandom level 1.7 (the animation's `mix`, read as Loudness) floor 0.06 (tumble is in noise mode); midsTreble>object level 1 floor 0.1 | wiggle, tumble (noise), object (spectral mode) | - | own | Original set, git 3700c2b757 |
| `heartbeat` | Heartbeat | chip | hit trio on symAxis 5 (kick, bass note x0.45, beat stand-in); midsTreble>wiggle level log 1 floor 0.12; stemOther>wiggle 1; midsTreble>illumination log 0.5; stemVocals>illumination 0.4; mids>cameraZoom log 0.7; beatLfo1>wiggle 0.6 | wiggle, tumble, object (BurstMotion) | - | BurstAnalysis | Lane presets 2026-11-28 (git 02ca595883); MilkDrop bands (Geiss), per _spec/preset-research.md and progress/2026-11-28-presets.md |
| `club-pump` | Club Pump | chip | hit trio on symAxis 7; hit trio on duck 0.6; hit trio on background 1 (threshold 0.3); midsTreble>wiggle log 1.2; mids>instanceNormal log 1.5; mids>cameraZoom log 0.8 | wiggle, tumble, object (BurstMotion) | - | BurstAnalysis | Lane presets 2026-11-28 (git 02ca595883); sidechain ducking (Pack, Sonarworks 2020) and Ikeda's contrast, per code comments and preset-research.md |
| `phrase-tour` | Phrase Tour | chip | hit trio on symAxis 3.5; hit trio on cameraStep 1; sectionRise>cameraStepEach 1 (threshold 0.4); sectionRise>colorSpectrum 1; midsTreble>cameraSpin log 0.5; mids>cameraZoom log 0.8; midsTreble>colorSpectrum log 0.6; midsTreble>wiggle log 1 | wiggle, tumble, object (BurstMotion) | - | BurstAnalysis | Lane presets 2026-11-28 (git 02ca595883); DJ phrasing and Synesthesia (code comments); camera step retuned in progress/2026-11-29-route-shaping.md |
| `parts-tower` | Parts tower | menu | amplitude>motionLoop level 1.5 floor 0.2; sectionRise>motionLoop level 3; hit trio on symAxis 3.5; midsTreble>wiggle log 1; mids>cameraZoom log 0.5 | wiggle, tumble, object (BurstMotion) | tower | BurstAnalysis | Ludo's 2026-12-01 order-tower brief (progress/2026-12-01-order-tower.md); git 6f23f1803f; chip dropped for Parts cycle (same file) |
| `parts-vortex` | Parts vortex | menu | same routes as Parts tower (amplitude>motionLoop 1.5, sectionRise>motionLoop 3, hits>symAxis 3.5, midsTreble>wiggle, mids>cameraZoom) | wiggle, tumble, object (BurstMotion) | vortex | BurstAnalysis | Motion loop commit e3efe5d91d (loop kinds, 2026-12-01); progress/2026-12-01-order-tower.md |
| `parts-gravity` | Parts gravity | menu | same routes as Parts tower | wiggle, tumble, object (BurstMotion) | gravity | BurstAnalysis | Motion loop lane 2026-12-01 (progress/2026-12-01-order-tower.md); git e3efe5d91d, with parts-vortex |
| `parts-attract` | Parts attract | menu | same as Parts tower; the amplitude route also scales the pull (code comment) | wiggle, tumble, object (BurstMotion) | attract | BurstAnalysis | Attract lane 2026-12-01 (git 855a5ea3f9; progress/2026-12-01-attract.md) |
| `parts-shape` | Parts shape | menu | same routes as Parts tower | wiggle, tumble, object (BurstMotion) | shape | BurstAnalysis | Ludo's 2026-12-02 ask (Drew Berry's Hollow as the inspiration); PR #99, progress/2026-12-02-shape-loop.md |
| `parts-cycle` | Parts cycle | chip | same routes as Parts tower | wiggle, tumble, object (BurstMotion) | cycle | BurstAnalysis | Loop always-on commit (git 6f75f72445); the one loop chip per progress/2026-12-01-order-tower.md |
| `soft-focus` | Soft Focus | chip | midsTreble>wiggle log 1.4 floor 0.15 (attack 400); mids>object log 0.9; midsTreble>illumination log 0.6; mids>cameraRock log 0.5; midsTreble>instanceWave log 3; hit trio on symAxis 2.5 (threshold 0.5) | wiggle, tumble, object (BurstMotion) | - | BurstAnalysis | Lane presets 2026-11-28 (git 02ca595883); kynd's liquid reading, TouchDesigner lag (code comment), preset-research.md |
| `spectral-garden` | Spectral Garden | chip | midsTreble>instanceWave log 4; dominantFrequency>colorSpectrum 2.5 (attack 250); hit trio on instanceNormal 2; stemVocals>illumination 0.6; midsTreble>illumination log 0.4; midsTreble>wiggle log 1; midsTreble>cameraSpin log 0.3 | wiggle, tumble, object (BurstMotion) | - | BurstAnalysis | Lane presets 2026-11-28 (git 02ca595883); Synesthesia uniforms (code comment); hue route retuned in progress/2026-11-29-route-shaping.md |
| `tower-rise` | Tower Rise | menu | sectionRise>motionLoop 1.3 (threshold 0.6, attack 1200); sectionRise>colorSpectrum 1; hit trio on symAxis 4.5; midsTreble>wiggle log 1; midsTreble>illumination log 0.4; mids>cameraZoom log 0.5 | wiggle, tumble, object (BurstMotion) | tower | BurstAnalysis | Routes night 2026-12-01 (git 79df9075c1; progress/2026-12-01-routes-night.md); Temple 2020, Dzwonczyk 2024 (code comment) |
| `section-palette` | Section Palette | chip | sectionRise>colorTheme 2 and sectionFall>colorTheme 2 (threshold 0.4); dominantFrequency>colorSpectrum 2.5; midsTreble>illumination log 0.5; stemVocals>illumination 0.5; midsTreble>wiggle log 1; hit trio on symAxis 2.5 | wiggle, tumble, object (BurstMotion) | - | BurstAnalysis | Routes night 2026-12-01 (git 79df9075c1; progress/2026-12-01-routes-night.md); Dzwonczyk 2024 (code comment) |
| `steady-hits` | Steady & Hits | chip | stemKick>symAxis 16 and stemBassNote>symAxis 4 (threshold 0.5); onsetFlux>symAxis 18 (threshold 0.7, stand-in); stemOther>wiggle 2 and >instanceWave onset 4 (threshold 0.5), both no stems: harmonic; stemVocals>illumination 0.9 and >cameraSpin exp 2.5, both no stems: songLoudnessSoft | wiggle, tumble, object (BurstMotion) | - | BurstAnalysis | Routes night 2026-12-01 (git 79df9075c1; progress/2026-12-01-routes-night.md); Temple 2020, Correia 2012, Ludo's viruspump split (code comment) |
| `lpump` | Lpump | chip | LpumpRouteDrafts: stemKick>symAxis level 7.1; stemBass>illumination onset 2.8; stemOther>instanceWave onset 6.8; stemVocals>colorSpectrum onset 8 | wiggle, tumble, object (BurstMotion) | - | BurstAnalysis | Ludo's saved routing pump2 (2026-11-29); git 11715fb757; _spec/features.md |
| `viruspump` | Viruspump | chip | ViruspumpRouteDrafts: stemDrums>symAxis onset 14.2; stemBass>symAxis onset 9.6; stemOther>wiggle level 2 floor 0.2; stemVocals>illumination 0.9; stemOther>colorSpectrum onset 1; stemVocals>cameraSpin exp 3.4 | wiggle, tumble, object (BurstMotion) | - | BurstAnalysis | Ludo's saved routing MyRouting (2026-11-30); git 11715fb757; _spec/features.md |

## 5. Recipes

Every step names the file and the symbol, in the order to touch them. "Fails" says what stops you if you skip the
step, and how I know: **TS** = read from the types (I did not run `tsc`), **test** = a spec in the repo that fails,
**nothing** = no test or compiler stops you (a silent gap). Where I could not tell, it says "unverified".

Two rules that hold for all four recipes:

- New source and target ids are **appended at the end** of their lists, so existing goldens hold
  (`src/apps/virus-on-the-rock/_spec/core-changes.md` records the earlier additions that way: sources
  `dominantFrequency`, `songLoudnessSoft`, `sectionRise`, `sectionFall`, target `cameraStepEach`).
- Almost every file in these recipes is outside the app folder (`src/mol-plugin-state`, `src/mol-geo`, `src/mol-gl`,
  `src/mol-plugin`, `src/mol-canvas3d`). Those changes go in commits of their own, with no app hunks, and each is
  listed in `src/apps/virus-on-the-rock/_spec/core-changes.md` (the AGENTS rule; the page already has one bullet per
  earlier source, target, loop and preset change).

### Add a source

A source is one number per frame that a route reads. It is one row of `AudioRouteSources`.

1. **If the number does not exist yet**, make it first. There are three homes, by what it is:
   - A band or analysis value: add the field to `AudioReactiveScalarSet` in
     `src/mol-plugin-state/manager/audio-reactor.ts` (the last three, `onsetFlux`, `percussive`, `harmonic`, are
     the model), set it in `createEmptyScalarSet` and in `analyze`. Then give it a slot in the ring that the heard
     frame is read from: `writeScalarSet`, `readScalarSet` and `ScalarSetSize` in
     `src/mol-plugin-state/manager/audio-presented-frame.ts`, and compare it in `areFramesClose` in
     `src/mol-plugin-state/manager/audio-reactive-animation.ts`. If you skip the ring slot the route reads 0 from
     the heard frame: `src/mol-plugin-state/manager/_spec/audio-presented-frame.spec.ts` ("every scalar of the frame
     and its raw set gets its own slot") fails, because it fills every number of the frame and expects it back. A
     scalar added without growing `ScalarSetSize` fails the same test: its slot overlaps the raw set's, which is
     written after it.
   - A stem event: `StemEventValues` in `src/mol-plugin-state/manager/audio-routing.ts` (and the detector that fills it).
   - A tempo value: `TempoValues` and `NoTempo` in `src/mol-plugin-state/manager/audio-tempo.ts`.
2. **Add the row** `['id', 'Label']` at the end of `AudioRouteSources` in
   `src/mol-plugin-state/manager/audio-routing.ts`. `AudioRouteSource` (the type) follows from the list.
   Fails if skipped: nothing can name the id until it is here.
3. **Add its `case` to `getAudioRouteSourceValue`** in the same file. That function has no declared return type, so
   a missing case compiles to a `number | undefined`, so `read` and then `raw` are `number | undefined`, and `AudioRouter.update`
   fails to compile where `raw` is assigned to `state.previous` or divided (`audio-routing.ts` around lines 330-361): TS, by reading.
4. **Only if it keeps state** (an average, a window, a warm-up): add its branch in `AudioRouter.update`, with its own
   fields in `RouteState` (the song-loudness and section sources are the models). Reset what it keeps in
   `AudioRouter.restartSections` and `AudioRouter.reset` if a seek or a new song must start it again.
5. **Say whom it listens to**, in the same file:
   - A stem or a stem event: add it to `SourceStems`. Fails if skipped: test, `audio-routing.spec.ts › every stem
     source of the router is classed` (it checks every id that starts with `stem`).
   - A stem event (a hit already, normalised by nothing): add it to `isStemEventSource`. Skipped: nothing fails; Hits
     mode would then normalise it by a running peak and erase its strength.
   - A mix source (band, beat, loudness, tempo): add nothing. `isRouteHeard` treats every id that is not in
     `SourceStems` as a mix source, which rests while a stem is listened to on its own.
6. **The UI and the files need nothing.** The Source selects in `src/apps/virus-on-the-rock/ui/cards/audio-routing.tsx`
   are built from `AudioRouteSources` (the "No stems source" select leaves the stem events out through
   `isStemEventSource`), and `parseAudioRouting` accepts exactly the ids in the list (`AudioRouteSourceSet`), so an
   older file loads unchanged and a new file with the id loads. If the source needs a hint in the route row (the mode
   select has one for events and sections), edit the `title` there.
7. **The page.** Add the row to the `sources` table of `src/apps/virus-on-the-rock/_spec/motion-registry.md` (id and
   label as in the list). Fails if skipped: test, `src/apps/virus-on-the-rock/_spec/motion-registry.spec.ts` names
   the id (`missingRow`), and names the label when the page's differs. Its Sources row in
   `src/apps/virus-on-the-rock/_spec/features.md` only links here: do not write the list back. If it changes the signal path
   rules, add it to `src/apps/virus-on-the-rock/_spec/audio-routing-spec.md`.
8. **Tests to add:** in `src/mol-plugin-state/manager/_spec/audio-routing.spec.ts`, the value on a frame, the value
   that must be 0 (a gate, a warm-up), and that a saved file with the id round-trips and an older file still loads.
   `audio-routing.spec.ts › react only to what you hear` already builds one route per entry of `AudioRouteSources`,
   and runs the new id with no edit. But `all speakers off` (same file) fails unless the source reads above 0 on that
   test's fixed `frame`: set the new field in the `frame` literal, or, if it reads 0 on a steady first frame (a warm-up),
   add it to the section-source exception there.

### Add a motion (route target)

A motion is one channel: the routes that point at it add up to one drive (0 to 40), and something consumes the drive.
It is one row of `AudioRouteTargets`. What you do after step 3 depends on where it is consumed.

1. **Add the row** at the end of `AudioRouteTargets` in `src/mol-plugin-state/manager/audio-routing.ts`.
   `AudioRouteTarget` and `AudioRouteDrives` (a `Record<AudioRouteTarget, number>`) follow from it.
2. **Add `id: 0` to `createZeroDrives`** in the same file. Fails if skipped: TS, a `Record` with a missing key
   (the object literal is typed `AudioRouteDrives`).
   You need nothing else for the ring of heard frames: `src/mol-plugin-state/manager/audio-presented-frame.ts` sizes and
   fills its drives block by looping over `AudioRouteTargets`.
3. **Decide three things in the same file** (each is a plain edit, nothing fails if you forget):
   - Is it ducked? `AudioRouter.update` leaves `duck`, `motionLoop`, `cameraStep`, `cameraStepEach` and `colorTheme`
     alone (the ones that are an event or a state); every other target is scaled by the duck. Add yours to that
     condition if it is an event whose edge a ducked drive could miss.
   - Can Who narrow it? Only structure channels: add it to `AudioScopeKinds` (a new shader slot number), and to
     `maxScopeLevel` if it goes finer than a chain. `routeHasScope` and the Who row then follow. A target not in
     `AudioScopeKinds` is forced to `All` when a file is parsed.
   - Does it need a motion switch? See step 6.
4. **Consume the drive.** One of three paths, and the files to touch for each:
   - **GPU (the structure moves or changes in the vertex or fragment shader).** In this order:
     `src/mol-gl/renderable/schema.ts` (`GlobalUniformSchema`: a `uAudioDrive...` uniform);
     `src/mol-gl/renderer.ts` (create the uniform in the global uniforms, add the field to its `AudioReactiveFrame`
     type, and write it in `setAudioFrame` with `ValueCell.updateIfChanged`);
     `src/mol-plugin/animation-loop.ts` (pass `drives.<id>` in the object given to `canvas3d.setAudioFrame`);
     `src/mol-gl/shader/chunks/common-animation.glsl.ts` (declare the uniform and use it; position changes go in
     `applyTransformAnimation` or `applyWiggle`); `src/mol-gl/shader/chunks/assign-position.glsl.ts` only if the
     position assembly itself changes. The chunks are included by the vertex shaders `src/mol-gl/shader/spheres.vert.ts`,
     `src/mol-gl/shader/cylinders.vert.ts`, `src/mol-gl/shader/lines.vert.ts`, `src/mol-gl/shader/mesh.vert.ts`,
     and `src/mol-gl/shader/points.vert.ts`: spheres, cylinders and lines call `applyTransformAnimation` and
     `applyWiggle` themselves, mesh and points reach them through `assign_position`, and `applyTumble`,
     `applyObjectTransform` and `applyLoop` run only inside `applyTransformAnimation`. Images get no animation:
     `image.vert.ts` includes `assign_position` but `dGeometryType_image` skips both functions. Then **`src/mol-canvas3d/audio-redraw.ts`**: add the drive to
     `AudioRedrawFrame` and to the `motion` sum in `AudioRedrawTracker.next`. Fails if skipped: nothing. The canvas
     draws only when the tracker says so, so the channel would move only when something else redraws.
     A narrowed route reaches the shader through the 8 scope slots (`uAudioScopeKind`, `scopedDrive(kind, ...)` in
     `common-animation.glsl.ts`), so a Who-capable channel also needs its `scopedDrive(<its slot>, ...)` call; if the global drive is scaled before its
     uniform (illumination x `IlluminationGlow`), scale its scope slot the same way in `scaleScopeDrives` in
     `src/mol-plugin/animation-loop.ts`.
   - **CPU, in the app (the camera, the background, render-object properties, clip objects).** Edit
     `src/apps/virus-on-the-rock/cpu-channels.ts`: add the id to the `CpuChannelDrives` `Pick`, write its `update`
     step in `CpuChannels`, and its constants. If it needs a new call on the viewer, add it to the `CpuChannelTarget`
     interface there and implement it in `src/apps/virus-on-the-rock/canvas3d-channel-target.ts`. `CpuChannels` is built in
     `src/apps/virus-on-the-rock/app.tsx` with `drives: () => audioReactive.drives`: nothing to wire for a new drive.
     Fails if skipped: TS, if you read `drives.<id>` without adding it to the `Pick`.
   - **Read by app code** (the colour theme: `ThemeCycle` takes `drive: () => audioReactive.drives.colorTheme` in
     `src/apps/virus-on-the-rock/app.tsx`). Add your reader there.
5. **The UI needs nothing for the select**: `src/apps/virus-on-the-rock/ui/cards/audio-routing.tsx` builds the Target
   select from `AudioRouteTargets`. A target with extra settings gets its own rows there (`ThemeRouteRows` for
   `colorTheme`).
6. **If it needs its own on/off switch** (like Atom Wiggle, Instance Beats, Whole Object): add the switch to
   `AnimationParams` in `src/mol-geo/geometry/animation.ts` (`AnimationProps` follows) with its uniform in `AnimationData`,
   `createAnimationValues`, `updateAnimationValues` and `areAnimationPropsEqual` (nothing fails if that one is skipped: a
   toggle is not seen), its `UniformSpec` in `src/mol-gl/renderable/schema.ts` and the shader; widen the value type of
   `MotionFlagOfTarget`; in the app add it to `VirusOnTheRockState` (`src/apps/virus-on-the-rock/state.ts`; TS fails
   without it), `getMotionTargetState` and the keep list of `getPresetAnimationPatch` (nothing fails if skipped: a
   new model or song would reset the switch to the preset's value); map the target to it in `MotionFlagOfTarget` in
   `src/mol-plugin-state/helpers/audio-reactive-presets.ts`. `src/apps/virus-on-the-rock/route-motions.ts` takes its
   `MotionFlag` type from that map and then turns the switch on when a route is added to the target. Then add its chip
   to `src/apps/virus-on-the-rock/ui/cards/motion-targets.tsx` and its name to the union in
   `setMotionTargetEnabled` in `src/apps/virus-on-the-rock/app.tsx`. What stops you if you skip: the `Switch` column
   of the page (step 8) is checked against `MotionFlagOfTarget`, so the page fails if it disagrees. **Two hand-written
   copies of the target-to-switch map are not derived and do not fail on their own**: the target lists in
   `src/mol-plugin-state/helpers/_spec/audio-reactive-presets.spec.ts` ("no enabled route on a motion the preset turns
   off", with its `motionsOff` helper) and the `flagOf` in `src/mol-plugin-state/manager/_spec/audio-pipeline.spec.ts`.
   Add the target to both by hand, or a preset with a route on it that is off passes unchecked.
7. **Files.** `parseAudioRouting` accepts exactly the ids in the list (`AudioRouteTargetSet`), so older files load
   unchanged. A *rename* needs an alias in `draftFromUnknown` (the `order` to `motionLoop` line is the model, and
   `audio-motion-loop.spec.ts` tests it).
8. **The page.** Add the row to the `targets` table of `src/apps/virus-on-the-rock/_spec/motion-registry.md`, with
   its label and its `Switch` (`-` when `MotionFlagOfTarget` has no entry). Fails if skipped: test,
   `src/apps/virus-on-the-rock/_spec/motion-registry.spec.ts` (a missing row, an unknown row, a label or switch that
   differs). Also add it to §7 of `src/apps/virus-on-the-rock/_spec/features.md` (one row per channel, nothing checks it),
   and the labels to `src/apps/virus-on-the-rock/_spec/ui.md` if the route row changes.
9. **Tests to add.** In `src/mol-plugin-state/manager/_spec/audio-routing.spec.ts` or a new spec beside it: it is a target
   with a label and a zero drive; a route to it moves its drive and no other; whether it is ducked; an older file
   still loads (`audio-routing.spec.ts › the colorTheme target` is the model). For a CPU channel add to
   `src/apps/virus-on-the-rock/_spec/cpu-channels.spec.ts` (and `src/apps/virus-on-the-rock/_spec/canvas3d-channel-target.spec.ts`
   if the target interface grew). There is no test that runs a shader: for a GPU channel the evidence is a measured
   frame, as for the earlier channels.

### Add a motion loop

A motion loop is a closed motion of every part, run by a clock on the CPU and drawn by `applyLoop` in the shader. It is
one row of `MotionLoopKindOptions`.

1. **Add the row** to `MotionLoopKindOptions` in `src/mol-geo/geometry/motion-loop.ts`, just before `cycle` so Cycle
   stays last ( the order is the order of the chips). `MotionLoopKind` follows.
2. **Add its `case` to `motionLoopKindId`** in the same file: the id the shader reads as `uLoopKind` (today 0 off, 1
   tower, 2 vortex, 3 gravity, 4 attract; `cycle` returns 1, because the clock hands the shader the kind that runs
   now). Fails if skipped: TS, the function is declared `: number`, so a missing case is "lacks ending return statement".
3. **Decide if Cycle runs it**: add it to `MotionLoopCycle` (same file) or leave it out. Fails if you add it and
   do not update `src/mol-plugin-state/manager/_spec/audio-motion-loop.spec.ts` ("Cycle runs tower, vortex, gravity,
   attract, tower": the sequence is written in the test) and `src/mol-plugin-state/manager/_spec/audio-attract.spec.ts`
   (`MotionLoopCycle` equals the four, written in the test); `src/apps/virus-on-the-rock/_spec/motion-registry.spec.ts`
   checks the page's `Cycle` column against `MotionLoopCycle`.
4. **Write the motion in the shader.** The closed form goes in `applyLoop` in
   `src/mol-gl/shader/chunks/common-animation.glsl.ts`, with its constants in `src/mol-geo/geometry/motion-loop.ts`
   (the file's header says the shader's constants are built from them). **Read the dispatch before you add an id:**
   `applyLoop` takes `uLoopKind > 3.5` as attract, `< 1.5` as tower, `< 2.5` as vortex, and everything else as
   gravity. A new id 5 would run the attract branch, and a new closed form between would fall into gravity: change the
   thresholds. Nothing fails if you forget (there is no shader test); the update of the comment on `uLoopKind` in
   `src/mol-gl/renderable/schema.ts` ("0 off, 1 tower, 2 vortex, 3 gravity") is a doc line.
5. **If it keeps state** (a simulation, like attract, rather than a function of the phase): its textures and step live in
   `src/mol-gl/attract-sim.ts` and `src/mol-gl/shader/attract.frag.ts`; `attractTexturesWanted` and `attractStateKept`
   in `motion-loop.ts` say when they exist; `src/mol-canvas3d/canvas3d.ts` sets `attractFrame.active` from
   `motionLoopKindId('attract')`; `src/mol-plugin/animation-loop.ts` passes `attractWanted`. Copy that path, with
   its own names, for a second stateful kind. For a closed form none of this applies.
6. **Tell the camera how far it reaches**: `loopReach` in `src/apps/virus-on-the-rock/order-tower.ts` builds the
   sphere that near, far and fog are computed on, kind by kind. A kind it does not name reaches only the scene's own
   radius R, so a loop that flies the parts farther may be cut or fogged (the effect on screen is unverified, the
   code path is as read). If the kind joins Cycle, add its reach to the `cycle` case too (it counts the members through
   `all` and `kind === 'cycle'`). Nothing fails if you skip it.
7. **The chip needs nothing, its tooltip does.** The chips in
   `src/apps/virus-on-the-rock/ui/cards/motion-targets.tsx` are built from `MotionLoopKindOptions`, but the `title` is a
   hand-written chain of `kind === ...` that ends in `'No loop.'`: a new kind shows "No loop." until you add its
   sentence (and the Cycle sentence, which names the four kinds, if it joined Cycle). Nothing fails.
8. **A preset that uses it** sets `loop: { kind: '<id>' }` in its definition and routes to `motionLoop` (see Add a
   preset). `applyAudioPreset` in `src/apps/virus-on-the-rock/app.tsx` calls `setMotionLoop(preset.loop)` only when the user
   picks the preset (`'replace'`).
9. **The page.** Add the row to the `loops` table of `src/apps/virus-on-the-rock/_spec/motion-registry.md` with its
   label and `Cycle` yes or no. Fails if skipped: test, `src/apps/virus-on-the-rock/_spec/motion-registry.spec.ts`.
   Update §7 of `src/apps/virus-on-the-rock/_spec/features.md` (the loop rows), `src/apps/virus-on-the-rock/_spec/audio-routing-spec.md`
   (the `motionLoop` target paragraph), the chip list in `src/apps/virus-on-the-rock/_spec/ui.md` and the Motion loop
   bullet of `src/apps/virus-on-the-rock/_spec/core-changes.md`.
10. **Tests to add.** The kind in the clock (`audio-motion-loop.spec.ts` for the Cycle sequence and the clock);
    its closed form: `src/apps/virus-on-the-rock/_spec/order-tower.spec.ts` keeps a TypeScript mirror of the shader's
    closed forms for kinds 1 to 3 (home at phase 0 and 1, no part changes size): add a mirror for the new kind there.
    For `loopReach`, a case in the same file.
11. **Order with PR #99.** In this worktree `MotionLoopKindOptions` has no `shape` row (I read the list: off, tower,
    vortex, gravity, attract, cycle). Whichever of #99 and the next loop merges second adds the page row and says so
    in its PR.

### Add a preset

A preset is one entry of `AudioReactivePresetDefinitions`. It names a reading of the music (analysis), the motions that
are on (animation), the routes, and optionally a loop. It needs no new code unless it uses a new source, motion or loop:
do those recipes first.

1. **Add the name** to the `AudioReactivePresetName` union in
   `src/mol-plugin-state/helpers/audio-reactive-presets.ts`. Fails if skipped: TS, the entry's `name` is of that type.
2. **Add the entry** to `AudioReactivePresetDefinitions` in the same file: `name`, `label`, `description`,
   `analysis`, `animation`, and usually `routes` and `loop`. The usual build: `analysis: BurstAnalysis`,
   `animation: BurstMotion`, routes from `hitRoutes(target, gain, releaseMs, threshold)` (kick and bass-note events,
   with the beat's onsets as the stand-in) and `createAudioRoute({...})`. A preset made from saved routes uses
   `routes: () => routesFromDrafts(MyRouteDrafts)` with an exported `AudioRouteDraft[]` (as `LpumpRouteDrafts`).
   What the tests hold you to, all in `src/mol-plugin-state/helpers/_spec/audio-reactive-presets.spec.ts`: the name is
   unique; every route's source and target is in the lists; gain and floor finite and at least 0; release at least 0;
   threshold between 0 and 0.95; **no route to `clipPosition` or `clipSize`** (clip objects exist only if the user
   added one); a label and a description longer than 40 characters. `getPresetRoutes` drops a route whose motion the
   preset turns off, so "no route on a motion that is off" cannot fail for any preset, with or without `routes`.
   Not enforced for a new preset: the rule "a hit target has events and a stand-in" (the test loops over five named
   presets, not over all).
3. **Make it a chip, or leave it out of the app's picker.** To be a chip, add the name to `FeaturedPresetNames` in
   `src/apps/virus-on-the-rock/catalog.ts` (the order is the order on the page).
   `src/apps/virus-on-the-rock/_spec/routes-night.spec.ts` checks the list has no duplicate and that every name is a
   defined preset, and `src/apps/virus-on-the-rock/_spec/ludo-presets.spec.ts` pins the first three
   (`drums-bass-burst`, `lpump`, `viruspump`): put yours after them. A preset that is not featured still shows in the
   other menus that list `AudioReactivePresetDefinitions` (`src/mol-plugin-ui/structure/procedural-animation.tsx` and
   `src/apps/mesoscale-explorer/ui/states.tsx` build theirs from the whole list, no edit).
   In VotR the only picker is the HUD select in `src/apps/virus-on-the-rock/ui/perform-hud.tsx`, which lists the featured
   names plus the active one (the core panel is hidden there): a preset that is not featured is reached from the Presets modal (the HUD's Presets chip; a card applies it in place).
   `ui/storybook/alt-c-minimal-vj.tsx` keeps a hand-written copy (`HudPresetNames`) that nothing checks.
4. **The page.** Add the row to the `presets` table of `src/apps/virus-on-the-rock/_spec/motion-registry.md`:
   name, label, `Menu` = `chip` if it is in `FeaturedPresetNames` and `menu` if not. Fails if skipped: test,
   `src/apps/virus-on-the-rock/_spec/motion-registry.spec.ts` (missing row, wrong label, wrong chip or menu).
   Add the evidence file under
   `src/apps/virus-on-the-rock/progress/`, and list the change in `src/apps/virus-on-the-rock/_spec/core-changes.md`
   (the presets file is outside the app folder).
5. **Record its loop.** With a dev server up, `node scripts/votr-gallery/record-presets.mjs --port <port> --presets <name>` writes
   `src/apps/virus-on-the-rock/gallery/recordings/<name>.webm` and `.jpg`; commit both. Fails if skipped: test,
   `src/apps/virus-on-the-rock/_spec/preset-gallery.spec.ts` (unless `GalleryNotRecorded` lists the name).
6. **Tests to add.** A spec of its own in `src/apps/virus-on-the-rock/_spec/` (the models:
   `src/apps/virus-on-the-rock/_spec/routes-night.spec.ts`, `src/apps/virus-on-the-rock/_spec/ludo-presets.spec.ts`):
   defined once, its routes survive `draftsFromRoutes` then `parseAudioRouting` (noStemsSource included), what its
   routes do in `AudioRouter` on a loudness step. `src/mol-plugin-state/manager/_spec/audio-pipeline.spec.ts` already
   loops over every preset for dead routes on a motion that is off, with the hand-copied `flagOf` (see Add a motion,
   step 6).

## 6. A preset as data

### The fields of `AudioReactivePresetDefinition`

All in `src/mol-plugin-state/helpers/audio-reactive-presets.ts`.

| Field | Type | Data or code | Notes |
| --- | --- | --- | --- |
| `name` | `AudioReactivePresetName` | data | a kebab-case id from a closed union in the source; a new name needs a code edit |
| `label` | string | data | the text in menus |
| `description` | string | data | the tooltip; the spec asks for more than 40 characters |
| `analysis` | `Partial<AudioReactiveAnimationManagerValues>` | data | FFT size, sample rate, attack and release times, beat threshold and the rest of the analysis params. Fifteen entries use the shared constant `BurstAnalysis`, ten write the object in place |
| `animation` | `Partial<AnimationProps>` | data | which motions are on (`atomWiggleEnabled`, `instanceTumbleEnabled`, `objectTransformEnabled`) and their shapes (speed, amplitude, frequency, axis mode). Fifteen use the constant `BurstMotion` |
| `routes?` | `() => AudioRoute[]` | **code** | a function. Built by `hitRoutes(...)`, `createAudioRoute({...})`, `getDefaultAudioRoutes`, or `routesFromDrafts(Drafts)`. Optional: a preset without it (nine of the 25: `punchy-drums`, `bass-groove`, `bass-groove-strong`, `bass-spectrum`, `subtle-drift`, `stem-drift`, `ambient-pulse`, `performance`, `full-spectrum`) gets its routes from `getPresetRoutes`, made from the `audio*Source`, `audio*Strength` and `audio*Floor` fields of its `animation` |
| `loop?` | `Partial<MotionLoopSettings>` | data | `{ kind, periodS }`; the presets that set it set only `kind` (tower, vortex, gravity, attract, cycle) |

What `routes` is, in a plain sentence: the *result* of calling it is plain data. `routesFromDrafts` makes routes from
`AudioRouteDraft[]` and `draftsFromRoutes` goes back (both in `src/mol-plugin-state/manager/audio-routing.ts`; the route
loses its runtime `id`, which `createAudioRoute` hands out fresh). So every preset's routes can be written as an
`AudioRouteDraft[]` by running `draftsFromRoutes(preset.routes())`. The function exists only to build them (helpers,
spread of `hitRoutes`, comments with the sources of each number). Only `lpump` and `viruspump` are already stored as
drafts (`LpumpRouteDrafts`, `ViruspumpRouteDrafts`, exported from the same file). `getPresetRoutes(preset)` is the one call
that gives the routes to use: it runs `routes` or builds them from the animation fields, then removes any route on a
motion the preset turns off.

A route draft (`AudioRouteDraft` = `AudioRoute` without `id`), the fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `enabled` | boolean | muted when false |
| `source` | an id of `AudioRouteSources` | what it listens to |
| `mode` | `'level'` or `'onset'` | the level, or how much it just rose |
| `curve` | `'linear'`, `'log'` or `'exp'` | the bend before the gain |
| `target` | an id of `AudioRouteTargets` | the channel it drives |
| `gain` | number | route value = floor + gain x source |
| `floor` | number | the value at silence (held only while sound is heard) |
| `releaseMs` | number | the time to fall back |
| `attackMs` | number | the time to rise; 0 is immediate |
| `threshold` | number | the Hit threshold: at or under it reads 0, above it rescaled to 0 to 1 |
| `standIn` | boolean | acts only while no stem events arrive |
| `noStemsSource?` | an id of `AudioRouteSources` | read instead of `source` while no stem model runs; absent: its own always |
| `affect` | `AudioAffect` | who it moves: `level` (`all`, `model`, `entity`, `instance`, `chain`, `residue`, `atom`) plus the ids that name the part (`modelRef`, `entryId`, `modelNum`, `entityId`, `operatorName`, `asymId`, `seqId`, `insCode`, `atomId`, `altId`) |

### What the Routing card's Save and Export write today

All in `src/mol-plugin-state/manager/audio-routing.ts` and `src/apps/virus-on-the-rock/ui/cards/audio-routing.tsx`
(`AudioRoutingLibrary`).

There are **two shapes**, both read by one parser:

- **Export** (the button) downloads one preset as a file named after the preset (spaces and odd characters become `_`):
  `{ "version": 1, "name": ..., "routes": [...] }`. It is written in `AudioRoutingLibrary` with `JSON.stringify(..., null, 2)`.
- **Save** (the button) keeps the routing in this browser, under the local-storage key `vor.audioRouting.v1`, as
  `serializeAudioRouting(presets)`: `{ "version": 1, "presets": [ { "version": 1, "name": ..., "routes": [...] }, ... ] }`.
  At most 50 presets are kept (`MaxStoredAudioRoutingPresets`); Save puts the new one first and replaces one of the
  same name. At startup `applyBootRouting` in `src/apps/virus-on-the-rock/app.tsx` stores a built-in `pump2` there if
  no preset of that name is saved.

An exported file, built from real fields (the first route is the first of `LpumpRouteDrafts`; the second is a
steady-hits-style route with a Who taken from `audio-routing-inspired.ts`; the combination is for illustration):

```json
{
  "version": 1,
  "name": "My routing",
  "routes": [
    {
      "enabled": true,
      "source": "stemKick",
      "mode": "level",
      "curve": "linear",
      "target": "symAxis",
      "gain": 7.1,
      "floor": 0,
      "releaseMs": 220,
      "attackMs": 0,
      "threshold": 0,
      "standIn": false,
      "affect": { "level": "all" }
    },
    {
      "enabled": true,
      "source": "stemOther",
      "mode": "level",
      "curve": "linear",
      "target": "wiggle",
      "gain": 2,
      "floor": 0.2,
      "releaseMs": 350,
      "attackMs": 0,
      "threshold": 0,
      "standIn": false,
      "affect": { "level": "model", "entryId": "mesoscale:membrane" },
      "noStemsSource": "harmonic"
    }
  ]
}
```

The keys come out in the order `draftsFromRoutes` writes them; `noStemsSource` is written only when set, and `affect`
is written in its canonical form (only the keys that have a value).

### What `parseAudioRouting` accepts, clamps and drops

`parseAudioRouting(text)` returns the list of presets, or `undefined` when there is none. It never throws on a bad file.

- **The file.** JSON that does not parse: `undefined`. The text may be a bare array of presets, an object
  `{ "presets": [...] }`, or one preset object. The `version` field is **not read**: a file of any version is taken and
  the result is always `version: 1`. A list item that is not an object is skipped.
- **A preset.** `name`: trimmed, cut to 80 characters, `"Routing"` when missing or empty. `routes` must be an array and
  at least one route must survive, or **the whole preset is dropped**. Anything else in the object is ignored.
  `description` and `label` are not part of this shape.
- **A route is dropped** (the others stay) when: it is not an object; `source` is not a known id; `target` is not a
  known id (the old name `order` is read as `motionLoop`); `mode` is not exactly `level` or `onset`.
- **A route is repaired, not dropped**, field by field:

| Field | Rule |
| --- | --- |
| `enabled` | false only when the value is exactly `false`; anything else is true |
| `curve` | not `linear`, `log` or `exp`: `linear` |
| `gain` | a finite number held to 0 to 40; otherwise 1 |
| `floor` | held to 0 to 40; otherwise 0 |
| `releaseMs` | held to 0 to 10000; otherwise 250 |
| `attackMs` | held to 0 to 10000; otherwise 0 |
| `threshold` | held to 0 to 0.95; otherwise 0 |
| `standIn` | true only when exactly `true` |
| `noStemsSource` | kept only when it is a known source id; otherwise left out (the route stays) |
| `affect` | its own `affect` is read by `affectFromUnknown`: an unknown or missing `level` gives `all`; each id is kept only if it has the right type (strings non-empty, numbers finite). With no `affect` on the route, the preset-level `affect` of an old file (from before affect was per route) is used, else `all`. A target that cannot be narrowed (not in `AudioScopeKinds`) is forced to `all` whatever the file says |

  The 8-slot limit on narrowed routes is not applied by the parser; `setRoutes` in
  `src/mol-plugin-state/manager/audio-reactive-animation.ts` widens the ones past the 8th to `All` when they are installed.
  The preset-level `affect` is read but not written back (the result has `routes` with their own `affect`).
- **Loading** (the card's Saved select, or Import) calls `routesFromDrafts` and `setRoutes`, then `setRouteAffect` for
  each route so a Who is reattached to the models loaded now. Import merges by name into the saved list (a file's
  preset replaces a saved one of the same name) and then loads the first preset of the file.

### What a preset has that the file does not

The file is **routes only** (plus a name). A preset definition also has:

- `analysis`: the reading of the music (FFT, attack and release, beat threshold...). Not in the file. Applying a preset
  sets it with `setParams`, keeping the user's sensitivities, beat threshold and axis order (`applyAudioPreset` in
  `src/apps/virus-on-the-rock/app.tsx`); loading a file does not touch it.
- `animation`: which motions are on and their shapes. Not in the file. A file does not set the motion switches either;
  what turns a switch on is the follower in `src/apps/virus-on-the-rock/route-motions.ts`, which turns on a motion that a
  newly added, enabled or retargeted route needs, and never turns one off.
- `loop`: the motion loop kind. Not in the file. A file with a route to `motionLoop` speeds up whatever loop is chosen
  at that moment (the page starts on Cycle; core default is Off); it does not choose one.
- `label` and `description` (the file has only `name`, free text up to 80 characters, not the closed `AudioReactivePresetName`
  union), and the preset's place in `FeaturedPresetNames` (chip or menu).
- The `routes` function itself: the file has the values the function returned, not the helper calls (`hitRoutes`) or the
  comments with the sources.
