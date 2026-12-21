# stem-first-visit (2026-12-20)

## Brief

Ludo (2026-12-20), after testing the lab-website build: "it doesnt do the buffer and start playing right away, and
after that it doesnt do the demux + sync", then "add the log and message on first visit and wait for the model to be
downloaded".

The cause: a first visit to a site downloads HTDemucs (126 MB, 21 pieces + the manifest) from Hugging Face. The
startup plays the song at once and the 25 s delay line is the only head start the model gets, so on a slow first
visit the music is heard long before the stems are ready: no separation, no stem sync. The status meanwhile reads
"Loading HTDemucs from https://autinlab.org/playground/virus-on-the-rock/models/stems/htdemucs/", which names a copy
the site does not have (the bytes come from the pinned Hugging Face commit), shows no progress and never says it
happens once.

**What Ludo sees:**
1. **A first visit says what it is doing.** While the model downloads: "Downloading HTDemucs — 42 of 126 MB (first
   visit only)", with the share done; the HUD badge carries a short form (e.g. "HTDemucs 33%"). A later visit reads
   from the browser's cache and says so briefly, with no percentage.
2. **The show waits for the model.** The startup does not start the song while the model is downloading; the scene is
   up and still (the motion loop is already held until the music is heard). Once the model is downloaded the song
   starts as it does today, 25 s delay and all, and the stems work from the first bar.
3. **He is never stuck.** The hold shows a **Play anyway** control (the play button is enough if its title says so),
   and it ends by itself if the download fails or takes longer than a cap. A download that fails already leaves the
   Retry badge, and that still works.
4. No "unload is not allowed in this document" warning in the console.

**How he checks it:** on autinlab.org, clear the site's storage (a fresh first visit) and reload: the status counts
MB up, nothing plays, and when it finishes the song starts and the stems separate. Reload again: it starts at once
from the cache. The console is clean.

**Spec it changes:** `_spec/features.md` (the boot row and the stems row), `_spec/ui.md` (the stem badge and the play
button while the model downloads), `_spec/core-changes.md` for the core part.

**Design:**
- Core, its own commit, no app hunks, listed in `core-changes.md`:
  - `StemSeparatorStatus` (`audio-stems/stem-separator.ts`) gains the download's progress: the files done and their
    total, the bytes so far, and whether the bytes came from the cache. `stem-worker-core.ts` reports it as each file
    of `StemModels[id].files` lands (`loadModelBytes` already says `cached`), so the message is built from facts, not
    guesses.
  - `StemModelInfo` (`stem-models.ts`) gains the model's download size, so a percentage has a denominator. Measured
    for HTDemucs at its pinned commit: 125,881,245 bytes over the 21 pieces. Measure the other two rather than
    copying the descriptions' numbers; a test checks each model's stated size against its own files' sizes only if
    that can be done offline, otherwise the test checks the field exists and is in the right range.
  - The message the worker posts no longer names a base URL that may not hold the bytes: it names the model and where
    they come from (cache or download).
- App:
  - a pure helper (its own file, tested) turns the status into the long sentence and the short badge text;
  - `app.tsx` `initializeDefaults` waits, before `loadDefaultAudio`'s `play()`, while the separator is downloading
    (status state `loading`), with a cap (10 minutes) and an at-once exit on `error` or `off`. Verify the state
    machine first: in a live probe the state went `warming` → `running` only once audio played, so the gate must not
    wait for `running` or it deadlocks. Waiting out `loading` alone is the intent; if the real machine needs another
    state, use it and say so in the progress file.
  - the play button stays live during the hold and starts the song at once if pressed (its title says the model is
    still downloading); the hold must never disable it.
  - `app.tsx:1550` `window.addEventListener('unload', …)` becomes `pagehide` (the Permissions-Policy warning above).
- Not in this lane: hosting a copy of the weights ourselves (Ludo decides separately), and the radio relay's CORS
  (`Icy-MetaData`), which lives in Cloudflare, not in this repo.

**Tests:** jest for the message helper (downloading with a share, from cache, error, off) and for the startup gate
through its ports (held while loading; released on done, on error, and at the cap; a press of Play during the hold
plays at once). Headless probe with the Cache Storage cleared: the message counts up, nothing plays while it does,
the song starts after it, and the console has no `unload` warning.

**Size:** ~200 production lines.

**Models:** lane Sonnet; the status/progress design and the startup gate to one Opus subagent; gate Opus.

**Rules:** VotR AGENTS.md How we work; the memory rule (jest `-w 1` with `--max-old-space-size=2048`, one build and
one browser at a time); never serve on 1338 or build in ~/molstar-votr; probe port 1355; PR to corredD/molstar-proto
base virus-on-the-rock; no merge.

## Built (Opus subagent, 2026-12-20)

Commits, in order: `8ca940bbb2` (sizes), `8f07a06e2b` (core progress), `59f8e52386` (core-changes), `0e28719745`
(badge and status text), `bc14e75284` (the hold), `20a781dca6` (wiring), `89d42a1aba` (pagehide), `5b9fa97e43` (spec).
Production lines: +182 / −19 over 10 files (brief: ~200).

**Status shape.** `StemSeparatorStatus.download?: StemModelDownload = { files, filesTotal, bytes, bytesTotal, cached }`
(`stem-worker-protocol.ts`), on the worker's `loading` status. The worker posts one per file landed (22 for HTDemucs,
4 Spleeter, 1 SCNet), counting from 0 for each base URL tried (the site's copy first, which the lab site does not have,
then the pinned remote); none before the first file (the source is not known yet); none once the load was replaced.
`cached` is true while every file so far came from Cache Storage. `stem-worker.ts` feeds the `onFile` port from a
wrapped `loadBytes`; a `fresh` refetch of refused bytes is not counted again (that file keeps its `cached: true`). The
separator copies it through `setStatus`, clears it on a new load, Off, ready and error, and `setStatus` now emits only
when a field changes (a shallow check of the patch's keys).

**Messages.** Worker: "Loading HTDemucs" before the first file, then "HTDemucs: 7 of 22 files downloaded, 42 of 126 MB"
or "HTDemucs: 7 of 22 files read from this browser's cache". App (`ui/cards/stem-status.ts`, extended rather than a new
file: the badge, its title and the Stems card already read it): "Downloading HTDemucs — 42 of 126 MB (first visit
only)." / badge "HTDemucs 33%"; "HTDemucs from this browser's cache." / "From cache"; every file in (the WebGPU warm-up
still `loading`): "HTDemucs downloaded: starting the model..." / "Starting". SCNet is one file: its share goes 0 → all.

**Sizes.** Measured with HEAD Content-Length at the pinned commits: HTDemucs 125,886,563 (the brief's 125,881,245 is
the 21 pieces; the manifest adds 5,318: `downloadBytes` is the sum over `files`, so the share can reach 100 %),
Spleeter 78,856,560, SCNet 12,900,277. The test checks each against its description's MB within 1 % (offline).

**The state machine, verified in code.** `loadUrl` → `loadSource` → `ensureAnalyser` (creates the context and the
source node) → `syncStems` → `new StemSeparator` → `setModel`, which sets `loading` synchronously before its first
await; all before `waitForLoad`. So after `loadUrl` the status is `loading` unless the model is in, failed or off: no
"off but about to load" case to wait on. `warming` = the worker's `ready` (after the WebGPU warm-up run, inside
`createWarmStemRunner`); `running` is set only on a `stems` message, which needs audio through the tap, i.e. playing.
The hold waits out `loading` alone.

**The hold** (`startup-hold.ts`, ports: the manager's status observable as it is, a timer): ends `ready` on any state
but `loading`, `cap` at 10 minutes, `played` when `status.playing` turns true (Play, or a new source picked, during
the hold: the startup then does not play again, so Play then Pause stays paused), `cancelled` on dispose (the cancel
is in the app's subscriptions). In `loadDefaultAudio` between `loadUrl` and `play()`, so it covers the boot and a
shared link without its own audio; a shared link with its own audio plays at once as before. `state.stemHold`
(through `patchState`): the play button stays enabled, does not pulse (`playNudge` is off), its title says the model
is still downloading (`playButtonTitle`). `plugin.log.message` when the hold starts and if it hits the cap.

**pagehide.** Dispose on `pagehide` unless `persisted` (a page kept in the back/forward cache would come back dead).

**Open, for the lane owner:**
- "(first visit only)" is a fact for the pinned remote copy (kept in Cache Storage); a site copy next to the app is
  the HTTP cache's.
- "The log": I read it as a `plugin.log` line (the log panel is hidden in VotR); a console line is not added.
- Only a live probe can say: the stream (Le Son Parisien) still plays after a hold of minutes with the element loaded
  but paused; whether autoplay is still allowed after the hold (no user gesture either way; a refusal leaves the
  pulse as before); that the worklet's `addModule` resolves on a suspended context (the load starts before play);
  that the message counts up and the console has no `unload` warning; the probe's sizes and timings.
- `VirusOnTheRockApp.create` (and `mountVirusOnTheRockApp`) now stays pending through the hold: `window.virusOnTheRock`
  and the `pagehide` listener are set only after it (as `unload` was), so a tab closed during a first visit's hold is
  not disposed by the app (the page goes away anyway). `__vorProbe` is set before `initializeDefaults`; no script in
  `scripts/` waits on `window.virusOnTheRock`. On a shared link without audio, `randomPerSong: false` is patched after
  the hold; meanwhile no song change can fire (`feedSongDetector` reads nothing until `heardPlaying`).
- No other `unload` listener in VotR's sources or its build (`onunload` in `molstar.js` is React's attribute map); the
  viewer's and the mesoscale explorer's `index.html` still have theirs (not VotR's pages).
- A cached visit still holds through the WebGPU warm-up (about 5–7 s, stem-cache progress): quick, not instant.
- Not unit-tested: the `fresh` filter in `stem-worker.ts` (worker wiring; only the probe covers it).

## Probe, review, size (lane owner)

**Probe** (headless Metal Chromium, port 1355, fresh context = first visit): the status went `loading` ("Loading
HTDemucs", nothing playing) and, 2 s later, `error` ("Failed to fetch"): this machine's headless browser cannot reach
huggingface.co (a page-side `fetch` of the manifest fails; curl from the shell gets 200). The hold ended at once on
`error` and the song played and was heard (~28 s with the 25 s delay), as designed; the worklet `addModule` resolved on
the suspended context (the load started before play). Not covered: the MB counting up, the hold lasting through a real
download, the song and stems starting after it, the cached path, the stream after minutes paused, the console's
`unload` warning (covered by code only: the listener is now `pagehide`). Ludo checks those on autinlab.org.

**Review gate**: reviewer 1 must-fix (the live probe; run above, partly covered), 4 should-fix, 6 nits. Skeptic:
0 refuted. Fixed, each with a failing test first, one commit: S1 `playAfterHold` skips play if the source changed
(3616baa7a6); S2 console.info line too (e57b960c70, with M1 the cap label read when it fires); S3 Random off before a
shared link's audio loads (a82228f4f6); S4 play-button title from the real download state (7992bbedca). Left open to
the queue: nits N1 ("first visit only" for a site copy or no Cache Storage), N2 ("From cache" while a partly cached
model downloads its first uncached file), N3 stale "one write path" comment (`sample()` writes headroom in place),
N5 title reader after a dispose, N6 pagehide registered after the hold (tab closed during a hold is not disposed).

**Size**: ~239 production lines added over 11 files (brief ~200): the sizes, the status plumbing and the review fixes
(`playAfterHold`, share `opened()` port, `stemDownload` state) took the extra.

## Rework: no hold, the fill runs during the download (Ludo, 2026-12-20)

Ludo: "can we do the 25 sec caching while downloading the model?" The first build held `play()` while the model
downloaded, so a first visit waited download + 25 s before any sound. Measured by the lane owner in a real browser (empty
cache, music started by hand at t=0): countdown 24.6 s; model 17 MB at t=3, 46 at t=6, 119 at t=8, 126 at t=10; warming
t=12, running t=14; at t=25 countdown 0.8 s; **t=28 stemsSeparated true with headroom 21 s**. The separator already
supports it: `setModel` turns the tap on right after posting `load`, the worker accepts audio once `this.model` is set,
`resetWindow()` runs before the download and the ring is sized to the heard delay, so the audio captured during the
download is kept and processed once the runner exists. The wait is max(25 s, download).

**Built** (new commits, none amended; tests first, each failing in its own commit):
1. `c5e1fc2aab` test (failing), `13e65b7014` core: `stem-separator.ts` retries a load that fails before any runner
   (the worker's `error`, or the worker's own error) twice, after about 2 s then 5 s (`StemRetryDelaysMs`, option
   `retryDelaysMs`). The status stays `loading` and its message says "HTDemucs failed to load (TypeError: Failed to
   fetch): retrying in 2 s (1 of 2)"; then `error` and the Retry badge, whose `retry()` starts with a fresh count. One
   timer, cleared by any new request (Off, another model or provider, dispose), so a retry cannot run twice or over a
   changed request; a failure after a runner was made (a run's) is not retried. Listed in `_spec/core-changes.md`. Why in
   core and `loading`, not `error` + an app timer: the guard below reads `loading` as "still coming", so a retry wait must
   not look like a failure. (Ludo saw "Failed to fetch" on 2 of 4 fresh loads on this machine; a manual Retry always worked.)
2. failing test commit, then `startup-hold.ts` becomes `startup-guard.ts` and the hold is gone: `loadDefaultAudio(guarded)`
   plays at once as it did before the lane. The late guard (pure, ports; `_spec/startup-guard.spec.ts`, 21 cases):
   when the model is still `loading` and the music, never heard yet, is heard in under 1.5 s (`heardInMs`), it pauses the
   song (`audio.pause()`, not `pauseAudio()`: not the user's pause), a toast and the log say so, `stemHold` makes the play
   button's title say why; it resumes when the state leaves `loading` (ready or error), at the 10 minute cap or if the
   user presses Play (the guard then lets go). At most once per source; never if `userPaused` (checked at the trigger and at
   the resume) or the user paused earlier (playing went false on its own); never on a shared link (`loadDefaultAudio(false)`);
   it ends on another source, on the music being heard, and on dispose.
3. Kept from the lane: the download message and MB counter, the badge, "first visit only", the cached wording,
   `pagehide`, `plugin.log` + console lines, `playButtonTitle`/`playNudge` with `stemHold`. Removed with the hold: the
   `playAfterHold` source-changed check (nothing waits now) and `VirusOnTheRockApp.create` no longer stays pending.
4. Specs: `features.md` (the boot row, the status row, Retry), `ui.md` (the play button title, the retry line).

**Probe** (headless Metal Chromium, port 1355, one browser at a time, server stopped after):
- The song starts at once: playing with `heardInMs` 24.6 s at t=3.5 and 24.9 at t=6.3, `stemHold` false.
- The retry in the real worker: the first load failed with "TypeError: Failed to fetch", the status read "retrying in 2 s
  (1 of 2)" and stayed `loading`, the second try downloaded all 22 files (126 MB, counting up), warming at t=17, running
  at t=21, **stemsSeparated true at t=31 with 14 s headroom while the music became audible (heardInMs 0 at t=31)**. So
  in this headless run the download did work (the earlier probe's all-fail was this same intermittent failure).
- The guard: Hugging Face requests held open by the browser context (a download that never finishes): the song played at
  once (24.6 s buffer), at t~27 the buffer reached 1.5 s and the song paused (`playing` false, `stemHold` true, log line
  said so); after 6 s the model was set Off (the stand-in for it arriving or failing): the song resumed with its buffer
  intact (heardInMs 1.0 s, 0.4 s, 0, then heard), the log said it resumed. The pause froze the delay line as designed.
- Not covered: the guard with a model that really arrives late (only Off stood in), the guard's toast (not looked at),
  Chrome headed, autoplay with a real user gesture. Observed, not caused by this change and not chased: in the retry run the
  separator's headroom fell 1:1 with the playback after t=31 (14 s at t=31, negative at t=46, `stemsSeparated` false): the
  headless GPU did not keep the model ahead of real time for more than ~15 s. Ludo's run kept 21 s at t=28; to be checked on his machine
  (the same separator code ran before this lane).

**Checks**: lint (0 errors), tsc, jest over src/mol-plugin-state and src/apps/virus-on-the-rock, the production build.

**Size**: the rework adds about 70 production lines in `startup-guard.ts` net (it replaces `startup-hold.ts`'s 86), +45 in
`stem-separator.ts`, about 30 in `app.tsx`.

**Review gate (new commits, reviewer then skeptic)**: reviewer 1 must-fix, 3 should-fix, 4 nits. Fixed, tests first:
- must-fix: the guard resumed at `warming`, but the worker started no run until more audio came and a paused song sends none,
  so the stems lagged the music by the first run plus a catch-up (about 5 s at 1.7x real time; the reviewer said 15-30 s).
  Now the worker starts a run at `ready` (core), and the guard resumes on `running` (15 s after `warming` at the latest, else
  at the cap), `error`/`off` at once with its own wording.
- should-fix: a hidden tab or a stalled frame sends no status, so the guard never fired: a timer set when the buffer starts to
  fill pauses it for the lead; one failure could use both retries (a worker that posts `error` then dies): the failed worker
  is let go when the retry is scheduled. Left as documented: a retry restarts the fill (the new worker's window is empty; the
  audio heard before it gets no stems; features.md and core-changes.md say so).
- nits: message wording on error fixed; stale features.md probe status fixed; dispose in the wait tested; the button flash is cosmetic.
- Not verified live: that a context suspended for a long pause keeps the tap's time continuous (no 0.25 s gap reset).

**Skeptic** (on the fixes): 0 must-fix; the backlog survives the paused context, the run starts at `ready`, `delay` cannot wipe it, no
double pause or stuck pause: refuted/held. One should-fix confirmed and LEFT OPEN for Ludo: a load retry (or a seek) while the guard
holds restarts the worker's window, the suspended context sends it no audio, so no run starts and the guard resumes only after
its 15 s warm timer, with no stems for the buffered line (the pause bought nothing, rare: a failure after ~23 s). A fix needs a
core status flag for "the fill was lost" so the guard resumes at once. Nits left: warm timer not cleared if the model changes while held;
late timer stale after a seek or buffering; a model reaching `warming` within ~3 s of the music is heard does not pause (by design).
