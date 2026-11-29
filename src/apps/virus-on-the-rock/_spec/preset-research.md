# Preset research: what the field does, and what it means for our presets

Lane `votr/presets`, 2026-11-28 (all pages "seen" that day, by web search or fetch; a claim from a search snippet is
marked *(snippet)*). It extends [audio-reactive-research.md](audio-reactive-research.md) (2026-11-25, which holds the
sources [1]-[23], cited here as R1-R23) and does not repeat it. Sources are summarised in our own words, at most a few
words quoted. Each entry ends in "→ for us:" with the preset or code idea. Radio clips used for measuring are local
only (`/tmp/votr-presets-clips`), never committed.

## A. VJ and visualizer practice

**A1. MilkDrop's three bands and their damped copies.** Geiss' preset guide gives `bass`, `mid`, `treb` as levels where
1 is normal, under about 0.7 quiet and over about 1.3 loud; `bass_att`, `mid_att`, `treb_att` are the same
quantities damped over time, so a raw value over its `_att` copy signals a sudden rise. Beat detection is not in the
engine: presets compute their own (see A2). The guide's example turns the average of the three into a gentle zoom with
`zoom + 0.1 * (volume - 1)`, i.e. the motion is centred on the *average*, small, and relative. Its warnings about a
screen washing out to white are the same failure as a pinned drive. Source: Ryan Geiss, MilkDrop preset authoring guide,
https://www.geisswerks.com/milkdrop/milkdrop_preset_authoring.html, seen 2026-11-28 (R7 has the same page).
→ for us: every preset's amplitude is *relative to the song* (`songLoudness`, 1.0 = average) and small; a fast copy
(onset or Hits) and a slow copy (level with a long release) of the same band drive different targets (transient versus
sway). The router has both shapes already.

**A2. A preset that finds its own beats.** Presets in the projectM / Butterchurn corpus detect a beat inside the
preset: a running maximum of `bass_att`, a beat flagged when the volume is high and the bass is near that maximum and a
minimum time has passed since the last beat; another keeps a smoothed mean of `bass_att` and a `beatrate`. Source: the
projectM preset text of "Fire and Brimstone" and "Krash - cardiac rhythm" (via a web search, *(snippet)*),
https://gfiber.googlesource.com/vendor/opensource/projectM/+/master/presets_milkdrop_200/ and
https://sources.debian.org/src/projectm/2.1.0+dfsg-1/presets_milkdrop/ , seen 2026-11-28. Butterchurn itself:
https://github.com/jberg/butterchurn (R16).
→ for us: that is exactly our onset mode (rise over a running peak, 3 s decay, `OnsetPeakDecayMs`) plus the refractory
time the beat detector already has. No new source needed; presets should use Hits with a threshold, never Level, for
anything meant to tick.

**A3. Synesthesia's audio model: level, hits, presence, time, BPM LFO.** Per band (bass, mid, mid-high, high and a
total): a *level* (smoothed loudness), *hits* (transients on percussive sounds), *presence* (whether the band's
activity trends up or down, not single sounds), *time* (a clock that runs faster when the band is loud). Beat:
`OnBeat` pulse, a toggle on alternate beats, a random value per beat, a beat clock. Tempo: BPM with a confidence, a
twitcher clock that eases to each beat, and sine and triangle waves at 1, 1/2, 1/4 and 1/8 speed. Large features:
`FadeInOut` and `Intensity`, which builds toward 1 over the song. Source: Synesthesia docs, audio uniforms,
https://app.synesthesia.live/docs/ssf/audio_uniforms.html, seen 2026-11-28 (R12).
→ for us: this is the checklist of what our routes can and cannot say. We have level (Level), hits (Hits), the beat; we
lack presence (slow trend), time (audio-driven clock), tempo LFOs and intensity. Proposals P2, P3, P5 in
[preset-proposals.md](preset-proposals.md). Presets today: level-for-sway, hits-for-accents, `songLoudness` for
"intensity", all with releases.

**A4. TouchDesigner: smooth, with an asymmetric envelope.** Tutorials and the audio-analysis palette: raw FFT values
are too jumpy, so they go through a Lag or Envelope operator; the audio-analysis component offers low / mid / high
levels and kick and snare detection; an Audio Analysis 2.0 community asset (derivative.ca) describes a fast attack for
impact and a smooth decay for flow, and a tutorial suggests a lag of about 0.05 s for organic, 0.1-0.2 s to slow
motion down. Kick and snare triggers are called good for hard on/off switching. Sources:
https://derivative.ca/UserGuide/Palette:audioAnalysis ,
https://derivative.ca/community-post/asset/audio-analysis-20-extended-audio-reactive-components/73946 ,
https://yuazi.github.io/_y_usagewiki/touchdesigner/05_Connectivity_and_Shaders/Audio-Reactivity (all *(snippet)*, seen
2026-11-28; the numbers are a community wiki's, not a spec).
→ for us: our rise is immediate and the fall has `releaseMs`; the equivalent "attack" is the analysis' `bandAttackMs`
and the stem separator's attack. Release times by role: hits 80-250 ms, sway 350-1500 ms, section 2-3 s.

**A5. Resolume: FFT per parameter, with bleed.** Resolume's FFT reads a frequency range per parameter (a big kick
spikes roughly 10-200 Hz), and users complain the bass bleeds into the rest so everything goes mushy; the fix on the
forum is an EQ before the FFT or a gain per effect. Source: https://resolume.com/support/de/wire-fft and the
forum threads https://www.resolume.com/forum/viewtopic.php?p=58586 , *(snippet)*, seen 2026-11-28.
→ for us: the same bleed is why "other" and "vocals" stand-ins are weak and why presets should prefer the stems or the
events when they exist; with no stems a mid-range route needs a Log curve and a gain. Preset rule 3 below.

**A6. kynd.** Already ported (prominence, `audio-prominence.ts`); kynd's "tracks" are stems, not bands (memory note,
R10, R11, R19).
→ for us: Watercolour (existing route set) stays the kynd reading.

## B. Reacting to any genre (music information retrieval)

**B1. Onset strength is spectral flux, and SuperFlux makes it robust.** An onset strength curve is the frame-to-frame
rise of a (mel) spectrogram. Böck and Widmer's SuperFlux (DAFx 2013) tracks each frequency bin's trajectory with a
maximum filter, which cuts false positives on vibrato and tremolo by up to about 60 % on such material without more
misses, and is causal, so usable live. Sources: https://dafx.de/paper-archive/details/0oee-99Z88WL7pSo749gcA ,
https://github.com/CPJKU/SuperFlux , seen 2026-11-28 (via a search; the librosa onset page returned 404, so no claim
about its defaults).
→ for us: our band onsets are a per-band rise over a running peak; a sustained vocal with vibrato or a string section
fires them falsely. The Hit threshold (0-0.95) is our cheap guard; a maximum-filter flux is proposal P6 (new source
"Onset strength (flux)").

**B2. Harmonic / percussive split by median filtering.** FitzGerald (DAFx 2010): filter the spectrogram across time to
keep harmonic parts and across frequency to keep percussive ones, mask, resynthesise. Fast and simple. Source:
https://dafx.de/paper-archive/details/DsmIVcydPX66AuaqEmKyTQ , seen 2026-11-28.
→ for us: the stand-ins are bands, so a pad and a hat both read as "treble". Proposal P6 notes the median-filter split
as the cheap way to a drums-like and a harmonic-like level without a model, useful on the Plus FM / ambient case.

**B3. Beat and downbeat tracking.** Böck, Krebs and Widmer (ISMIR 2016) track beats and downbeats jointly: a
bidirectional recurrent network on spectrograms, then a dynamic Bayesian network over bars; implemented in madmom.
Source: https://archives.ismir.net/ismir2016/paper/000186.pdf and the madmom docs,
https://madmom.readthedocs.io/en/v0.16/modules/features/downbeats.html , seen 2026-11-28. "Beat This!" (Foscarin,
Schlüter, Widmer, ISMIR 2024) reaches state-of-the-art F1 with no DBN stage, but loses on continuity measures; weights
and a pip package are public. Source: https://arxiv.org/pdf/2407.21658 , seen 2026-11-28. Essentia's
RhythmExtractor2013 (multifeature, degara) is documented as relying on whole-track statistics, so not for real time.
Source: https://essentia.upf.edu/tutorial_rhythm_beatdetection.html , seen 2026-11-28.
→ for us: tempo-locked and downbeat-locked motion needs a causal tempo estimate; either a small causal one (P3, from
the onset series by autocorrelation, tens of lines) or a model in the worker as HTDemucs is (Beat This is a model of
the same class, much larger lift; recorded, not proposed first). Until then `Beat cycle` (app) is the only bar clock.

**B4. Sections by novelty.** Foote's method: a checkerboard kernel slid along the diagonal of a self-similarity matrix
gives a novelty curve whose peaks are boundaries; the result depends strongly on the kernel size. Sources:
https://audiolabs-erlangen.de/resources/MIR/FMP/C4/C4S4_NoveltySegmentation.html , Foote, ICME 2000 (cited there), seen
2026-11-28 (via search).
→ for us: a drop or a breakdown is a *jump in loudness over a few seconds against the last bars*; a causal version
(the average of the last 2 s against the average of the last 16 s) needs no matrix and is what the `Camera step
(phrases)` target wants. Proposal P1.

**B5. Adaptive normalization.** MilkDrop reads against the average (A1); Synesthesia has `Intensity`; our
`songLoudness` has an 8 s running average that reads 0.5 at the average and 1 at twice it. It is the only source that
does not depend on how loud the file was mastered or whether the stand-ins are weak.
→ for us: every continuous (Level) route in a new preset sits on `songLoudness`, a stem (dB under its own peak) or an
event, never on a raw band, unless a Log curve and the numbers (below) say it reaches 0.3-0.7. The scorer measures it.

## C. Mapping design

**C1. Fast for hits, slow for energy, light and colour for voice, sections for the camera.** R-table (R12, R13, R17, R18
snippets) and the entries above agree: transients drive short, hard motion; sustained energy drives slow motion
and size; the hit's tail should be about half a beat to feel like a pump (sidechain compression, Pack 2020, R20); the
camera and big state changes move on phrase boundaries (R22 snippet). Restraint: 3-5 mappings, spread over the bands;
all-to-bass is "the most common mistake" (R13, R14, weak sources).
→ for us: each new preset has 5-7 routes, at most two per target, every source used once per timescale. The hit route
sets a Hit threshold so a busy track does not run it at 100 % of the time (the scorer's saturation test).

**C2. Latency.** Visuals may trail audio by up to about 125 ms before it shows and lead by at most about 45 ms
(ITU-R BT.1359-1, R21). Already handled by the heard-frame path; presets keep releases >= 60 ms so a hit is seen.

**C3. Genre failure cases.** From the entries above plus what the scorer shows on our clips (see the Testing table in
the PR): ambient and classical have no onsets, so a Hits route is dead (needs a Level fallback on `songLoudness`);
ragtime piano has dense, equal onsets across all bands (every band onset fires, a Hits route saturates: needs a
threshold); techno has a constant kick (Level on bass saturates; use Hits and the duck); rock has loud transients on
every band (same); speech has syllable-rate modulation of the mids and no bass (a bass route is dead; mids and
loudness must carry it). The Plus FM / FIP clips cover pop and eclectic.
→ for us: each preset pairs one Hits route (fast, thresholded) with one Level-on-`songLoudness` route (never dead), and
the camera/colour routes read `songLoudness` through a long release.

## D. Molecular and scientific audio-reactive work

**D1. Sonification, the other direction.** Illinois' Gruebele and composer Taylor turn hydrogen-bond data into sound
(PNAS, reported 2024); Scaletti's sonified lattice-model folding animations for teaching; the Narupa framework drives
audio from a live molecular-dynamics simulation (UWE paper); Buehler maps protein vibrational spectra into the audible
range. Sources: https://chemistry.illinois.edu/news/2024-05-21/listening-scientists-learn-how-protein-folds ,
https://uwe-repository.worktribe.com/OutputFile/6667206 , https://pmc.ncbi.nlm.nih.gov/articles/PMC7437953 , seen
2026-11-28 (snippets). The search found no music-driven molecular visualizer to borrow routes from; the existing set
(Hollow, Drew Berry; HIV, Iwasa; R8, R9) is authored animation, not audio-driven.
→ for us: nothing to copy; our scene is novel. The only transferable idea is the Illinois claim that sound shows
patterns a rendering hides: the presets should make the capsid's own symmetry the visible structure (symmetry axes
as the hit target, instance waves along the symmetry for sustained energy).

## E. Ideas the routes cannot express yet (feeds preset-proposals.md)

| # | Idea | From |
|---|---|---|
| P1 | A section / drop detector (short average against long) as a source | B4, A3 `Intensity`, R22 |
| P2 | A tempo-locked LFO source (sine, triangle at 1, 1/2, 1/4 of the beat) | A3 BPM waves |
| P3 | A causal tempo estimate (confidence) behind P2 | B3 |
| P4 | An audio-driven clock target ("time"): spin speed that runs faster when loud | A3 `Time` |
| P5 | A presence / trend source (slow rise and fall of a band) | A3 `Presence` |
| P6 | Flux-based onset strength (max-filtered) and a median-filter percussive / harmonic level | B1, B2 |
| P7 | Envelope follower with attack on the route (a route field) | A4 |
