# routes-night: three presets from the literature, with measured evidence

Lane `votr/routes-night`, worktree `~/molstar-votr-lanes/routes-night`, port **1354**. Base: `votr/order-tower` (#91) with `votr/theme-route` (#90) merged in `d7cf602645` (conflicts: `AudioRouteTargets` duck-exempt list, the `didDraw` hook in app.tsx, ui.md, TODO.md; both sides kept; tsc and jest green before the commit).

## Brief

**Ludo (2026-12-01):** "some really good routes", careful with performance; he reviews tomorrow.

Three presets, built only from route features that exist (gain, floor, curve, threshold, attack, release, duck, noStemsSource):

1. **Tower Rise** (`tower-rise`). Idea: a section rise sends the parts to the tower over 1.2 s and they stay about 8 s while the beat keeps dancing, the hues turn through the section (Temple 2020: mark a structure change; Dzwonczyk 2024: big structural changes for sections, filters for notes). It differs from `parts-tower` by being rarer and shorter, not longer (amended after the evidence and the review, as built: threshold 0.6, gain 1.3, attack 1.2 s, release 3 s: a doubling of the loudness fills it for about 4 s, a x1.5 swell does nothing; Parts tower, release 6 s, stays full about 21 s on a doubling and answers a x1.5 swell), plus the hue turn, a floor on the sway and the stronger hits. Parts do not "return on the next section" (no feature for it): they return as the rise decays.
2. **Section Palette** (`section-palette`). Idea: the Mol* colour theme changes at each section (a rise or a fall of the loudness), never on a beat (a swap is a CPU colour rebuild: 3 s apart, hitch 47-118 ms); over it a note layer: the melody's pitch turns the hues, mids and treble and the voice glow the surface, floors keep the sway (Correia 2012: reactive part over a steady base; Dzwonczyk: filters for notes). Needs the theme route in Cycle (the app's setting, the default).
3. **Steady & Hits** (`steady-hits`). Idea: for music with no stems: a steady layer (a sway with a floor, a glow, a slow wave) under rare strong hits (thresholded onsets) on the symmetry axes, the biggest motion (Temple 2020, Table 3: rarer events, bigger effect; Correia 2012; Ludo's viruspump taste: drums and bass to `symAxis`, other to wiggle and wave, vocals to illumination and camera). Every stem route has a `noStemsSource`, so it works with stems off and, with a model, reads the stems.

Spec sections changed: features.md (presets row), ui.md (chips); core change: `audio-reactive-presets.ts` (own commit, core-changes.md); app: `catalog.ts` `FeaturedPresetNames` only if the evidence is good.

### Tests
`_spec/routes-night.spec.ts`: the three presets exist, every route's target and source are known, routes round-trip through `draftsFromRoutes` / `routesFromDrafts` (noStemsSource survives a save), floors: none on symAxis, order, colorTheme; every stem level route has a noStemsSource; thresholds in range; theme route has a short release (the Cycle edge re-arms); featured list.

### Ludo checks
Each preset on angine (quiet intro) and vitalic (steady), stems off and on: tower fires at the entries of angine, the theme changes at sections, the steady one never goes still.

### Evidence (below, filled in as measured)

### Size and models
Presets ~90 lines, test ~120, harness (scratch, in progress dir) ~150. Design: Opus (advisor); measuring: scripts.

## Evidence (stems off; headless Metal, M1, prod build; scripts and raw output in `progress/2026-12-01-routes-night/`)

Method: `drives.mjs.txt` applies a preset on the default scene (Machinery of Life), plays the song and samples the route drives at 20 Hz; `analyze.py.txt` reads the samples. The startup sync (`DefaultAudioSync`) delays the sound 25 s, so the drives are live from element second 25: shares below are over the live part only (angine 125 s: the quiet intro and entry, the rises and a section at the end; vitalic 65 s: a quiet start, then loud and steady). Baseline: Drums & Bass Burst, same runs. Stems on were **not measured**: the models download from huggingface.co (hundreds of MB) and the lane does not fetch them; the stem-reading routes are the same router code the stem presets use.

Share of live time a target's drive is above 0.05 (angine / vitalic); Burst: sym 100/100, wiggle 100/100, glow 81/98:

| Preset | sym | wiggle | glow | wave | hue | spin | order >1e-3 / >0.1 / >0.7 | theme swaps | tower leaves |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Tower Rise | 95 / 99 | 100 / 100 | 90 / 99 | 0 | 80 / 86 | 0 | 42 / 30 / 18 (angine), 52 / 31 / 21 (vitalic) | 0 | 1 / 1 |
| Section Palette | 92 / 98 | 100 / 100 | 90 / 99 | 0 | 100 / 100 | 0 | 0 | 7 (angine, about every 18 s) / 1 (vitalic) | 0 |
| Steady & Hits | 85 / 85 | 100 / 100 | 100 / 100 | 88 / 87 | 0 | 100 / 100 | 0 | 0 | 0 |

- **Quiet passages keep motion**: in the quietest decile of the live samples every preset, Burst included, moves (wiggle + glow + wave + hue above 0.02 in 100 % of samples); the mean total drive there is Section Palette 1.62 / 2.47, Steady & Hits 1.00 / 0.98, Tower Rise 0.88 / 0.51 against Burst 0.30 / 0.39. Floors do the work; below the router's silence rest (the first 25 s here are the delay) nothing moves, for any preset.
- **Steady & Hits, the rare hits**: the symmetry drive is above 4 for 28 % (angine) / 22 % (vitalic) of the time, against 84 % / 87 % for Burst; its mean is 3.1 / 2.4 against 7.3 / 7.8; peaks above 12 (the biggest hits, Burst reaches 12.6 at most): 26 and 6 a minute; its max is 17.3. Found while tuning: on an **Onset** route the Hit threshold does not thin the hits (the rise is normalized by its own running peak and reads 1 on most beats: thresholds 0.45, 0.7, 0.9, 0.95 left 77, 80, 66 and 56 peaks a minute above 4), so the rare hits are **Level** routes of the flux (threshold 0.7) and of the kick and bass-note events (threshold 0.5, stems on). Recorded in TODO ("Hold on repeated events").
- **Tower Rise**: the tower leaves once on each song (a build: angine's crescendo, vitalic's opening) and stays about 30 % of the time above 0.1 (18-21 % nearly full); it falls from its peak (1.2) to 0.1 in about 7 s. The culling is open (drive above 1e-3) for 42-52 % of the time: the drive's exponential tail (3 s) is 7 s to 0.1 and 21 s to 1e-3; Parts tower's 6 s release is twice that. Steady loud music keeps the parts home after the first build.
- **Section Palette**: the theme changes 7 times in 125 s of angine (rise: the entry; fall: the breaks) and once in 65 s of vitalic (steady music keeps its theme, as described); never closer than the route's 3 s.

Frame time (prod build, rAF intervals over audio 8-48 s of angine, so 23 s of live drives, stems off; headless is vsync-bound at 16.7 ms, so a mean cannot show the tower's +5-8 %; the tail and the hitch show; each preset between two Burst runs; full lines in `frames-meso.log`, `frames-6cgv.log`):

| Scene | Burst (4 runs) | Tower Rise | Section Palette | Steady & Hits |
| --- | --- | --- | --- | --- |
| Machinery of Life, p95 / max / frames over 25 ms of ~2400 | 19.0-19.1 / 25-32 / 1-2 | 19.3 / 32 / 3 | 19.3 / **62** / **11** (2 swaps) | 19.3 / 35 / 3 |
| 6CGV | 21.1-21.5 / 32-38 / 5-6 | 21.4 / 33 / 3 | 21.5 / 37 / 8 (2 swaps) | 21.5 / 35 / 3 |

No long task in any run. Only the theme swap adds a hitch (62 ms on Machinery of Life, as the theme-route lane measured 47-118 ms); the tower and the new routes add nothing visible at the 60 fps cap. rAF is vsync-bound at 16.7 ms here and no per-frame GPU timer was used (the order-tower lane's +5-8 % came from its own probe, not repeated).

Screenshots (3-4 per preset, angine and vitalic): `tower-rise-*-tower.png` (the parts in the tower, top right), `*-hit.png`, `section-palette-*-theme1.png` / `theme3.png` (the first and third theme), Burst `drums-bass-burst-*-hit.png`. The "quiet" shots are not kept: the first 25 s are the delay.

### Decisions

- **Featured:** Steady & Hits (works with stems off, the hits are rare and bigger, floors in quiet) and Section Palette (the theme follows the sections: 7 swaps on a song with sections, hitch known and capped by 3 s). **Not featured:** Tower Rise: it is a rarer, shorter Parts tower (a doubling of the loudness, full ~4 s against ~21 s) with a hue turn and a stronger dance; two tower chips would be near twins (Ludo chooses; it stays in the preset menu).
- Not built: "parts return on the next section": no route feature for it; they return as the rise ends.

### Open questions for Ludo
1. Tower: Parts tower (answers a x1.5 swell, stays ~21 s) or Tower Rise (a doubling only, ~4 s) as the tower chip? Or both.
2. Section Palette needs the theme route in Cycle (the app's setting, the default; a preset cannot set it): should a preset be able to carry app settings?
3. Stems on measured nowhere (no model download in the lane): run the three on his machine with HTDemucs.
4. A hold or a non-resetting peak for Onset routes (TODO) would let Onset thresholds thin hits.

### Review (lane-reviewer, Opus; the skeptic pass was not run, each finding was checked by the reviewer's own probe against the real router)

Must-fix 1, should-fix 6, nit 4; no wrong-behaviour bug, no double fire (flux stand-in rests while events are live). Fixed in the commits after the gate: ui.md preset chips (must-fix 1); Steady & Hits bass-note gain 10 to 4 (stems on, kick + bass note summed to 26 against 18 stems off; stems on still unmeasured) and its description (wave and camera claims, "a quarter of the time") (2, 3); the tower brief and claims (4); behaviour tests in the router for the three presets and the real save path through `serializeAudioRouting` / `parseAudioRouting` (5, 6); descriptions: voice glow needs stems, a doubling for the tower (nits). Left open: `_spec/preset-proposals.md` is not changed (it lists missing route features; the finding is in TODO) (7); the stale mock `HudPresetNames` in `ui/storybook/alt-c-minimal-vj.tsx` (storybook mock, left to the queue); the wave's Onset threshold 0.5 (a known weak knob, kept).

**Skeptic (Opus, after the fixes):** all 7 findings confirmed, 6 fixed and holding, #7 left open on purpose; 2 new nits: the tower's culling opens from about a x1.5-1.6 swell (probe: x1.6 gives 0.20, x1.8 0.75, x2 1.2, above 0.7 for 6.5 s, so "a doubling" and "full ~4 s" are rough: ~6.5 s), and a stale brief line (fixed). Weak tests it found: the steady (x1) cases pass by construction; `both > 15` is met by the kick alone, the `<= 20` bound is the guard. **Process note:** the fixes were written first and the tests after (characterisation tests, not failing-first), in two fix commits, not one per finding.
