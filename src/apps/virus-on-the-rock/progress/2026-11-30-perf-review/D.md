# D: VotR React UI main-thread and compositor cost during playback

Scope: src/apps/virus-on-the-rock/ui/* (not storybook), app.tsx, style.scss, ui/perform-hud.scss, mol-plugin-ui/controls/audio-*.tsx.
Read-only review. No code run, no profile taken: every cost below is an estimate from reading the code, marked "unverified" where it rests on browser behaviour.
Paths are relative to src/apps/virus-on-the-rock/ unless stated.

## Ground truth first

- Status is emitted by the Mol* loop, not by a UI rAF. `updateStatus` (mol-plugin-state/manager/audio-reactive-animation.ts:645-667) drops emissions when `timeMs - lastUiUpdateMs < 32`, so the rate is <=~30 Hz (31 Hz at 60 fps draw rate, since it ticks on every 2nd frame at best).
- No `requestAnimationFrame` and no `setInterval` anywhere in the VotR UI or in mol-plugin-ui/controls/audio-*.tsx (grep, zero hits). Answer to Q1 "two rAF loops": no. Good.
- app.tsx:143 is a plain rxjs subscription (`updateAxisCycle`, song detector, a 3-field compare, `patchState` only on change). It is not a React render. Cheap. Not a finding.
- Q2 forced layout: none. `getBoundingClientRect/offsetWidth/clientWidth` have zero hits in ui/*, app.tsx, audio-*.tsx. `useWindowSize` (visualizer-overlay.tsx:34-47) reads `window.innerWidth` only inside the resize handler. The only per-render "read" is `camera.project`/`getPixelSize` (visualizer-overlay.tsx:62-65), pure math on the camera, no DOM. The overlay never mixes layout reads with style writes.
- Who re-renders per status emission with the drawer CLOSED (the common performance state):
  1. `AudioVisualizerOverlay` (visualizer-overlay.tsx:107). The big one.
  2. `BeatDot` (perform-hud.tsx:111-115, mounted :312): 1 span, trivial.
  3. `StemStatusBadge` (perform-hud.tsx:117-124, mounted :337): 1 span, trivial. Its text/class change rarely, so React commits nothing, but it still runs.
  4. `StemMeters` (stem-separation.tsx:44-67, mounted perform-hud.tsx:418): 4 meter rows, each 1 `<i>` width style + 1 button with inline SVG (2 paths). ~40 DOM nodes reconciled; 4 style writes.
  `HeardInBar` and `HeardDelay` do NOT re-render per status (distinctUntilChanged map in HeardInBar :84-91; HeardDelay reads params only). `PerformHud` itself uses `useStateSlice` (not status): good pattern, already in place.
- With drawer open, folds are lazily mounted (`{open && children}`, perform-hud.tsx:155-163), so a closed fold costs nothing. Open folds add: Prominence (prominence.tsx:15), Routes rows (audio-routing.tsx:211), Session TempoReadout (session.tsx:44), StemSeparationCard (stem-separation.tsx:69), RoutesSection badge fold (perform-hud.tsx:151, routes only, no status).
- mol-plugin-ui/controls/audio-reactive.tsx:39-41 and the radar are not used by VotR's perform layout except `AudioProminenceRadar` via prominence.tsx:20. audio-reactive.tsx `AudioReactiveAnimationControls` is not mounted in VotR (grep). Ignore.
- `useBehavior` is `useSyncExternalStore` on React 18 (hooks/use-behavior.ts:30+): every status emission schedules one render per consumer, batched into one commit.

## Findings, ranked by expected gain

### D1. Per-element CSS blur()/drop-shadow() filters on ~170 SVG children of a full-screen overlay (steady compositor/raster)
- Severity: steady compositor + raster (likely the single largest UI cost). Unverified in numbers.
- Where: style.scss:93-97 (`.vor-wave-shadow` blur 10), :99-103 (`.vor-wave-line` drop-shadow 14; class not emitted by the overlay today, dead rule), :105-107 (`.vor-bar-group` two drop-shadows on the group, 22 px and 20 px radius), :113-116 (`.vor-bar-reflection` blur 8 on EACH reflection rect, up to 56), :118-122 (`.vor-radial-ring-shadow` blur 16), :128-131 (`.vor-radial-segment-glow` blur 10 on EACH glow line, 56), :155 (handle drop-shadow), visualizer-overlay.tsx:359 (inline `filter: drop-shadow(0 0 10px ${color})` on each route path, 1 per route, string rebuilt each render).
- Counts (visualizer-overlay.tsx:184, 257-282, 128): radialCount = clamp(spectrum.length/2, 12, 28) so up to 28 x 2 mirrors = 56 segments, each a glow `<line>` (blur 10) plus a plain line; bars: barCount up to 56 (width/14 clamp 20..56), each with a main rect and a reflection rect (blur 8). So up to 56 + 56 individual blur filters + 1 group filter with two shadows + ring shadow + N routes. Each filtered element gets its own filter region (blur radius expands the bounds by ~3 sigma: a 10 px blur on a 15-60 px line allocates a ~70-110 px square). The filters re-run whenever the element's geometry changes, which is all of them, every status tick.
- Frequency: every status emission (~30 Hz) while playing; also on every resize/pointer-drag re-render.
- Estimated cost (unverified): Chrome rasterises SVG filters on the main/raster thread with Skia image filters, no GPU shader reuse across elements. ~112 small blurs + 3 big ones at 30 Hz is plausibly 4-12 ms of raster per tick on a laptop iGPU, on top of the WebGL draw. Cheap to confirm with a one-line CSS kill (see "prove").
- Fix (pick the cheapest that keeps the look):
  a. Replace the 56 per-line glow blurs with ONE blur on the group: put all glow lines inside `<g class='vor-radial-glow-group' filter='url(#vor-glow)'>` (or CSS filter on the `<g>`). One filter over the union region instead of 56 filter passes. Same visual, since the glow lines already overlap radially and blur is linear. Same for reflections: one group `<g filter=blur(8px)>` around all reflection rects.
  b. Or drop the glow lines and give the main lines `stroke-opacity` plus a wider translucent twin (no filter): looks 90% the same, costs nothing.
  c. Drop the inline per-route `drop-shadow` (visualizer-overlay.tsx:359); the already-present `.vor-wave-shadow` path (a wider translucent line) does the glow.
  d. Bar group's double drop-shadow (:106): one shadow, smaller radius.
- Prove: Chrome DevTools > Performance, record 5 s of playback with all three visualizers on, look at "Paint"/"Raster" and "Layerize" per frame; then in DevTools console run `document.querySelectorAll('.vor-radial-segment-glow,.vor-bar-reflection,.vor-bar-group,.vor-radial-ring-shadow').forEach(e=>e.style.filter='none')` and record again. Delta = D1's cost. Also Rendering > Paint flashing to see the per-element repaints.
- Risk to look: a (group blur) is near identical; b/c/d are slightly less soft. A/B screenshot against the current overlay in the same song.

### D2. `mix-blend-mode: screen` on a full-viewport element above the WebGL canvas (steady compositor)
- Severity: steady compositor. Unverified.
- Where: style.scss:73 (`.vor-visualizers { position:absolute; inset:0; mix-blend-mode: screen }`), i.e. the whole window.
- When: always while the overlay is mounted (even with all three visualizers off, the empty `<svg>` still exists: visualizer-overlay.tsx:284, `status` truthy -> rendered). Cost scales with window pixels, not with what is drawn.
- Cost (unverified): a blend mode forces an isolated stacking group and a render pass that reads back the canvas texture under the overlay; since the canvas is redrawn every frame the blend is recomputed every frame at 100 % of the viewport (e.g. 2560x1440 x DPR 2 on a retina laptop). Usually 0.5-2 ms GPU per frame on discrete GPUs, more on iGPU. In Safari it can fall to software.
- Fix: remove the blend mode and get an additive look by colour choice (the strokes are already bright cyan/violet on a dark scene), OR keep it but only on a small element: wrap the radial group and the bars separately so the blend rect is their bounding box, not the window. Cheapest A/B: toggle `mix-blend-mode: normal` in devtools.
- Prove: Performance panel, "GPU" lane / `chrome://tracing` compositing; or Rendering > Layer borders; compare frame time with `mix-blend-mode: normal` on `.vor-visualizers`.
- Risk to look: medium. `screen` over a dark scene differs from normal alpha where strokes overlap bright geometry. Show Ludo an A/B screenshot before landing.

### D3. backdrop-filter: blur(18-22px) on always-visible glass panels over the continuously redrawn canvas (steady compositor)
- Severity: steady compositor. Unverified.
- Where (ui/perform-hud.scss): :31 `.votr-alt-pill` (top-left pill; the rule 25-35; small, ~260x40), :292 `.votr-c-bottom-left` capsule (280 px wide, ~150 px tall: the stem meter capsule, always visible, 280x150 = 42k px), :184 `.votr-c-pop` (menus, only while open), :307-318 `.votr-c-load` (boot bar, pointer-events none, only while `heardInMs > 0`, otherwise unmounted), :399 `.votr-c-drawer` blur(22px) + 80 px box-shadow, 348 x up to (viewport - 176 - top) px, only while the drawer is open. style.scss:160 `.vor-card` blur(18) is neutralised in the perform layout (perform-hud.scss:409-413 sets `backdrop-filter: none`), so it costs nothing there.
- When: every frame the WebGL canvas changes, which is every frame during playback (the canvas is a different layer under the panel, so the backdrop must be re-captured and re-blurred). Not just at 30 Hz: at the canvas frame rate, up to 60 Hz.
- Cost (unverified): blur radius 18 is a 2-pass separable blur on the backdrop region plus an edge-mode copy. ~40k px region is cheap (~0.1-0.3 ms). Drawer open at 348 x ~600 = 210k px with blur 22: ~0.5-1.5 ms GPU per frame, and it also forces the drawer's own contents (sliders, inline SVG, the status-driven cards) to be composited behind a blur, so their per-tick repaints re-trigger the blur. Total pill+capsule+drawer worst case maybe 1-2 ms/frame on a recent GPU, several ms on an iGPU.
- Fix: (1) drawer: raise background alpha 0.88 -> 0.94 and drop backdrop-filter while `playing` (class on `.vor-perform`, e.g. `.vor-perform.is-playing .votr-c-drawer { backdrop-filter: none; background: rgba(7,16,26,.96) }`), (2) the always-on capsule and pill: keep (small). (3) Drop the 80 px drawer box-shadow (:402): a large shadow is rasterised once per layer change, but the status-driven repaints inside the drawer invalidate the layer.
- Prove: Performance panel with the drawer open vs closed during playback; or DevTools console `document.querySelector('.votr-c-drawer').style.backdropFilter='none'` mid-playback and compare frame time/GPU lane.
- Risk to look: the drawer reads less "glass" when playing; user does not interact with its look while a song plays. Low.

### D4. Overlay re-renders ~230 SVG elements and rebuilds all paths/arrays/strings at every status tick (steady main)
- Severity: steady main thread, ~30 Hz.
- Where: visualizer-overlay.tsx:101-389, the whole component body runs on each status.
- Per render (worst case, all three visualizers on, 8 routes):
  - Radial: `radialSegments` array of 56 object literals (:247-282) built each render, plus `for (const mirror of [0,1] as const)` allocating an array literal for every one of 28 iterations (:266), plus a `getRadialColor` template string per i (:98, 1 `toFixed` x2 + template). Renders 112 `<line>` + 56 `React.Fragment` (:333-353), each line with 7-8 props.
  - Bars: `barRects` array of up to 56 object literals (:224-245) with `Math.pow` x56; renders 112 `<rect>` (:364-385), each with x/y/width/height/rx/ry/style objects (`style={{opacity}}` is a fresh object per rect per render).
  - Wave lines per route (:154-172): `new Float32Array(150)` alloc (:159), 150 modulo-index copies, max scan over 150 (:158), `buildWavePath` (:86-92) does 150 template-string concatenations with 300 `toFixed(2)` calls and builds a ~2.5 KB string; that same string is set on TWO `<path d>` (:358-359), so the SVG path parser runs twice. The inline `style={{ stroke, filter: \`drop-shadow(0 0 10px ${color})\` }}` object+string is rebuilt each time (:359). `routes.forEach` closure (:154). Plus a `<text>` with a template-string label rebuilt each tick (:168) although it only changes when the route changes.
  - Also `heardRoutes` does `.filter` + `isRouteHeard` (wave-lines.ts:13) per render, `routeLines` array, `ordered` per route.
  - `Date.now()` (:175) drives hue/rotation; so React cannot skip a tick even when the status is unchanged, and the rotation is stepped at 30 Hz (visible stutter on the slow spin is minor).
- Cost (unverified, from op counts): ~2400 `toFixed` + string builds for 8 routes (<0.5 ms), ~230 React element creations + diff (~1-1.5 ms in prod build) + ~230 DOM attribute sets (x6 props for lines/rects: ~1300 setAttribute calls/tick; ~1 ms) + SVG style recalc and paint invalidation of the whole svg. Realistic total ~2-4 ms main per tick = 6-12 % of a 33 ms budget; the GC pressure from ~400 small object/array/string allocs per tick adds minor-GC every few seconds (jank candidate on lower-end hardware).
- Fix (ordered cheap -> larger):
  a. Compute the path once: set `d` on both paths from the same variable (already), but merge the shadow and line into one `<path>` with the filter-free glow from D1 (halves path parse + paints).
  b. Hoist `[0,1]` mirror array to a module constant; reuse typed arrays: keep `ordered` Float32Arrays in `historyRef` keyed by route id (reuse, no per-render alloc).
  c. Memoise the label string and colour per route (`useMemo` on `routes`), not per tick.
  d. Replace per-tick object-literal arrays (`barRects`, `radialSegments`) by direct JSX emission in the loop, or better see D5.
  e. Drive `Date.now()` hue/rotation from the same status tick (already, effectively) - nothing to fix.
- Prove: React DevTools Profiler (prod build via `npm run build`), record 5 s, read "Render duration" of `AudioVisualizerOverlay` per commit; Chrome Performance panel "Scripting" slice at 30 Hz tick; a jest micro-benchmark calling the path builder 10k times and counting `performance.now()` (a bench harness already exists at .perf-notes/bench.js; adapt).
- Risk to look: none for a-c; d none.

### D5. Imperatively updating the overlay (refs + setAttribute) or drawing it in a 2D canvas instead of React (steady main; answer to Q4)
- Severity: steady main (fixes D4 root cause); optional, larger change.
- Estimate:
  - SVG via refs, no React reconcile: keep the static DOM (112 lines, 112 rects, 2 gradients) mounted once, and on each status tick write ~6 attributes per element from a subscribe callback (not `useBehavior`). Saves the React diff and allocations: from ~2-4 ms to ~0.7-1.5 ms main/tick. SVG attribute writes still invalidate style/paint for the SVG (and with filters from D1 still dominate), so gain is main-thread only, ~1-2.5 ms/tick.
  - 2D canvas: one `<canvas>` sized to the window, `ctx.clearRect`, 56 `moveTo/lineTo/stroke` for the radial, 56 `fillRect/roundRect` for bars, a few `Path2D`/polyline strokes for the route lines, and `shadowBlur` replaced by a pre-rendered radial/vertical gradient sprite or drawing every line twice (wide low-alpha + narrow bright). ~0.4-1 ms main per tick at DPR 2, no DOM mutation, no React, no SVG filters (D1 gone), blend via `globalCompositeOperation='lighter'` on the canvas itself (cheap) and optionally `mix-blend-mode` removed (D2). Whole thing (D1 + D2 + D4 collapse) plausibly 5-15 ms/frame saved, unverified.
  - Hit-testing of the ring (drag/scale handles, :323, :330) stays as 2 small SVG circles or becomes pointer math on the canvas.
  - It could also be driven from `canvas3d.didDraw` at the full frame rate (smooth 60 Hz rotation/radial) at ~1 ms, versus 30 Hz React renders at 2-4 ms + filters.
- Verdict: the 2D canvas is the biggest win but a rewrite (~250 lines) and a look-change risk (text label, blur softness); the SVG-with-refs middle path is ~half the gain for ~half the work. Do D1+D2 first (CSS-only, hours), D6 next, and only then decide on D5 with a profile in hand.
- Prove: build a prototype behind a flag and compare Performance panel "Scripting + Rendering + Painting" over 10 s; side-by-side screenshot.
- Risk to look: medium for the canvas path (glow look), low for the refs path.

### D6. Prominence/status cards: all rows re-render at 30 Hz when the card is open (steady main while the drawer is open)
- Severity: steady main, drawer open only. Known item, confirmed with sizes.
- audio-routing.tsx:211-251 (`AudioRoutingCard`): subscribes to `routes` and `status` at the card level. Each row (:218-306 region) is ~10 DOM controls (checkbox, 5 `<select>` with ~19-30 `<option>` each from `AudioRouteSources.map`/`AudioRouteTargets.map`, 3 sliders, 1 meter). With R routes (default ~8) that is R x ~120 DOM nodes reconciled every ~33 ms. The `<option>` lists are recreated as fresh React elements each tick (React still diffs them: ~35 option elements x 4 selects x R). Estimated 1-3 ms/tick at R = 8 (unverified); actual DOM writes are only the meter width (`value`), the 1 `<i style>` per row, but React diffs everything.
  Fix: split `RouteRow` into `React.memo(RouteRow)` taking `route` (stable identity from the routes behavior) and move the live meter into its own child `RouteMeter({app, routeId})` that subscribes to status through a selector: `status.pipe(map(s => s.routeValues.get(id) ?? 0), map(v => Math.round(Math.min(100, v * 12.5))), distinctUntilChanged())` (quantised to 1 %, saves renders when the value is stable). Move `slotsFull` to a prop so memo works. Keep `AudioRoutingCard` subscribed to `routes` only.
  Alternative with no render at all: a ref to the `<i>` and a `status.subscribe` in `useEffect` writing `style.width` (D5 style).
- Prominence: prominence.tsx:15-31 re-renders `AudioProminenceRadar` (audio-prominence-radar.tsx:50-121) each tick: 4 grid polygons built with `new Array(count).fill(r)` + `polygon()` string building (:30-48 area), 3 `.map` arrays, ~8 labels; ~25 SVG nodes. ~0.2 ms. Fine. Quick win: `React.memo` on the radar with shallow props does nothing (frame.bandProminence is a mutated shared object? `presented.frame` is "the same object every emission" per the manager comment, mol-plugin-state/manager/audio-reactive-animation.ts:661 "the same every emission"), so memo would WRONGLY skip updates if the arrays are mutated in place: pass numeric arrays or snapshot, or leave as-is. Mark: unverified whether `frame.bandProminence` is mutated in place; check before memoising anything that takes `status.frame.*` (applies to D6 and D7).
- StemSeparationCard (stem-separation.tsx:69-122): `status`+`params`+`listen` subscription at card level re-renders chips, Lookahead buttons, two CommitRange sliders every tick; only `<StemMeters>` and the help text depend on status. Fix: remove `status` from the card (read `status.stemStatus` in a tiny `StemStatusText` child, and `sampleRate` once via `manager.audioContext`/params). Gain: ~0.3 ms/tick, drawer open only.
- SessionCard (session.tsx:40-49) already isolates `TempoReadout`: fine.
- Prove: React DevTools Profiler, drawer open on Routes, record 5 s: "Why did this render?" shows `hooks changed` for AudioRoutingCard and each RouteRow; after the fix only `RouteMeter` commits. Jest: render `AudioRoutingCard` with `react-test-renderer`/RTL, count `RouteRow` function calls over 5 fake status emissions; expect 0 after memo.
- Risk to look: none.

### D7. Selector-based subscriptions for the always-on small consumers (steady main, minor)
- Severity: minor.
- BeatDot (perform-hud.tsx:111-115): renders each tick although only `frame.beatIntensity` (changes continuously, so it does need ~30 Hz). Fine as is, but it could write `style.opacity` to a ref and skip React: ~0.05 ms. Skip.
- StemStatusBadge (:117-124, mounted at :337 and :448): re-renders at 30 Hz but its output changes rarely; use `useBehavior(createStateSlice-like pipe(map(s => describe(s.stemStatus)...), distinctUntilChanged()))`. state-slice.ts already provides `createStateSlice(source, select)` (shallowEqual + distinctUntilChanged); it is shaped for app state but works with any `{value, pipe}` source, so `createStateSlice(manager.state.status, s => ({behind, label: shortStemStatus(...), title}))` needs no new code. Gain ~0.05 ms/tick x2 badges.
- StemMeters (stem-separation.tsx:44-67): the 4 widths change continuously (needs ~30 Hz) but `status.stemsSeparated`, `params`, `listen` are static. Keep; but the CSS `transition: width 60ms linear` (style.scss:479) means each tick starts a new width transition whose frames are LAYOUT-affecting (width animates on the main thread: 2 frames of re-layout of the tiny grid per tick). Fix: `transform: scaleX(v)` with `transform-origin: left` on the `<i>` (compositor-only, no layout) or drop the transition (ticks are already 33 ms apart; looks fine). Cost small (~0.05-0.1 ms/frame) but it also dirties the backdrop-filter capsule behind it (D3), so each meter tick re-blurs the capsule region: coupling worth removing.
- Prove: Performance > Layout events per frame count during playback, drawer closed. After the transform change expect zero Layout from the meters.
- Risk to look: none.

### D8. Overlay refresh while idle/paused and rendering with the all-visualizers-off toggle (minor)
- visualizer-overlay.tsx:117-121: the component still renders the full SVG, defs and the mix-blend-mode full-window element when all three `show*` props are false (and when paused at 0.22/0.58 opacity). With paused audio, `status` is not re-emitted (updateStatus gating at :646 only blocks when playing state unchanged and <32 ms... when paused `timeMs` is 0 so `timeMs - last < 32` is true: skipped), so idle cost is zero re-renders; but the blend layer and filters remain composited.
- Fix: `if (!showWaveformLine && !showHistogramBars && !showRadialVisualizer) return null;` and set `.vor-visualizers { display:none }` when status is not playing and opacity 0.22 (it is unreadable anyway). Gain: removes D2 blend layer when the user hides visualizers (Zen mode screenshots/records).
- Prove: Layers panel count; Performance with visualizers off.
- Risk to look: none.

### D9. Smaller observations (minor, no action needed unless profiling points here)
- `status.routeValues.get(route.id)` Map lookup per row per tick: negligible.
- `useWindowSize` + `setRadialOffset/Scale` while dragging the ring re-render the whole overlay per pointermove (not rAF-throttled, up to 120-1000 Hz on a high-poll mouse): visualizer-overlay.tsx:201-211. Coalesce with a ref + rAF, or write the circle `cx/cy` imperatively during the drag. Only while dragging; jank only then. Add to D5 if done.
- `beginRadialInteraction` closure and 2 pointer handlers are recreated per render (:189), trivial.
- `getSceneVisualizerFrame` returns a new object every tick (:51-76), trivial.
- `.vor-radial-hit` has `strokeWidth={10}` inline but CSS says 58 (style.scss:136, `stroke-width: 58`; CSS wins over the presentation attribute): a hit area 58 px wide ring is intended; not a perf item.
- No `will-change`, no CSS animations/keyframes found in style.scss or perform-hud.scss besides the two `transition`s (style.scss:233, 342, 479; perform-hud.scss transitions not grepped in full). `box-shadow`: style.scss:8 var(--vor-panel-shadow) (80 px, only legacy `.vor-card`, neutralised in perform), perform-hud.scss:34, 79, 187 (34 px 0.36), :402 (80 px, drawer). Static shadows are painted once per layer invalidation; they matter only because the backdrop-filter panels (D3) invalidate every canvas frame.

## Order of work (gain per effort)
1. D1 + D2: CSS-only A/B in the console, then land. Likely the biggest steady cost.
2. D6: memo rows + meter child (when drawer open).
3. D4a-c: hoist allocations, one path per route, memoised labels.
4. D3: drop drawer backdrop-filter while playing.
5. D7/D8: cosmetic small wins; transform-based meters.
6. D5: only if the profile after 1-4 still shows the overlay on the main thread.

## One-shot profiling recipe (covers all findings)
1. `npm run build:apps`, serve, open /build/virus-on-the-rock/, load a song, turn on the 3 visualizers, drawer closed.
2. DevTools > Performance, CPU 4x slowdown, record 6 s. Note per-frame: Scripting (React), Recalculate Style, Layout (should be ~0 per frame: confirm Q2), Paint, Raster, GPU.
3. Repeat with D1 CSS neutralised, then with `mix-blend-mode: normal`, then with the drawer open on Routes.
4. React Profiler tab (prod profiling build via `?react_perf` or the dev build) for D4/D6 commit counts and durations.
