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
