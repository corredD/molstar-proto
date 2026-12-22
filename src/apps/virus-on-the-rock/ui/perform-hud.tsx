/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { distinctUntilChanged, map } from 'rxjs';
import { useBehavior } from '../../../mol-plugin-ui/hooks/use-behavior';
import { AudioReactivePresetDefinitions, type AudioReactivePresetName } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { getAudioDelaySeconds } from '../../../mol-plugin-state/manager/audio-reactive-animation';
import { AudioScopeSlotCount, narrowedRouteCount } from '../../../mol-plugin-state/manager/audio-routing';
import type { VirusOnTheRockApp } from '../app';
import { AudioUrlPresets, DefaultAudioUrlPreset, DefaultPdbId, FeaturedPresetNames, IsLocalHost, MesoscaleExamples } from '../catalog';
import { CapsidNames, RandomStructurePdbIds } from '../random-structures';
import { formatPresetLabel, playButtonTitle, playNudge, type VirusOnTheRockState } from '../state';
import { AxisModeCard } from './cards/axis-mode';
import { EntriesCard } from './cards/entries';
import { EntryCardSlot } from './cards/entry-card';
import { SessionCard } from './cards/session';
import { AudioAnalysisWarning, AudioRoutingCard, AudioRoutingLibrary } from './cards/audio-routing';
import { ClipReactivityCard } from './cards/clip-reactivity';
import { LoadStructureCard } from './cards/load-structure';
import { MotionTargetsCard } from './cards/motion-targets';
import { ProminenceCard } from './cards/prominence';
import { StemMeters, StemSeparationCard } from './cards/stem-separation';
import { describeStemStatus, shortStemStatus } from './cards/stem-status';
import { formatElapsed } from '../recorder';
import { VotrVersion } from '../version-label';
import { copyShareLink, galleryStorage, saveToGallery, type ShareResult } from './share-copy';
import { PresetModal } from './preset-modal';
import { SharePopover } from './share-link';
import { useStateSlice } from './state-slice';
import './perform-hud.scss';

const selectPerform = (s: VirusOnTheRockState) => ({
    currentStructureLabel: s.currentStructureLabel,
    currentAudioLabel: s.currentAudioLabel,
    audioLoaded: s.audioLoaded,
    audioPlaying: s.audioPlaying,
    playNudge: playNudge(s),
    playTitle: playButtonTitle(s),
    activePreset: s.activePreset,
    representationMode: s.representationMode,
    randomPerSong: s.randomPerSong,
    songTitle: s.songTitle,
    songChangeNote: s.songChangeNote,
    loadingModel: s.loadingModel,
    showHistogramBars: s.showHistogramBars,
    showWaveformLine: s.showWaveformLine,
    showRadialVisualizer: s.showRadialVisualizer,
    audioClipEnabled: s.audioClipEnabled,
});


const EntryCardKey = 'votr.entryCard.shown';

/** the card is shown on every visit (Ludo, 2026-12-03); the viewer's choice lasts while the tab is open */
function readEntryCardShown() {
    try {
        return sessionStorage.getItem(EntryCardKey) !== '0';
    } catch {
        return true;
    }
}

function writeEntryCardShown(shown: boolean) {
    try {
        sessionStorage.setItem(EntryCardKey, shown ? '1' : '0');
    } catch {
        // private window or blocked storage: the choice lasts until the page closes
    }
}

const BlobTitle = 'Blob Surface. A single coarse mesh per structure: much less to redraw each frame, but built once on the CPU and without level-of-detail.';
const SpacefillTitle = 'Spacefill. One impostor sphere per atom with level-of-detail strides.';

function labelHead(label: string | undefined): string {
    const head = (label ?? '').split('|')[0].trim();
    return head;
}

function shortStructure(label: string | undefined): string {
    const head = labelHead(label) || 'Virus';
    return head.length > 16 ? `${head.slice(0, 15)}…` : head;
}

/**
 * The bar until the music is heard: the manager knows the moment (`heardInMs`, from the delay line), so it runs at
 * boot, after a source change, and after a seek or a replay, and it waits for a stream to
 * buffer. It subscribes alone: the HUD is not drawn again at each status.
 */
function HeardInBar({ app }: { app: VirusOnTheRockApp }) {
    const manager = app.viewer.plugin.managers.audioReactive;
    const params = useBehavior(manager.state.params);
    const [heardInMs, setHeardInMs] = React.useState(0);
    React.useEffect(() => {
        const sub = manager.state.status.pipe(map(status => status.heardInMs), distinctUntilChanged()).subscribe(setHeardInMs);
        return () => sub.unsubscribe();
    }, [manager]);
    const delayMs = params ? getAudioDelaySeconds(params) * 1000 : 0;
    if (heardInMs <= 0 || delayMs <= 0) return null;
    const seconds = Math.ceil(heardInMs / 1000);
    const filled = Math.min(1, Math.max(0, 1 - heardInMs / delayMs));
    return <div
        className='votr-c-load'
        role='progressbar'
        aria-label={`Music in ${seconds} seconds`}
        aria-valuemin={0}
        aria-valuemax={Math.round(delayMs / 1000)}
        aria-valuenow={Math.round(filled * delayMs / 1000)}
    >
        <div className='votr-c-load-row'>
            <span>Music in {seconds} s</span>
        </div>
        <div className='votr-c-load-track'>
            <i style={{ width: `${filled * 100}%` }} />
        </div>
    </div>;
}

function BeatDot({ app, playing }: { app: VirusOnTheRockApp, playing: boolean }) {
    const status = useBehavior(app.viewer.plugin.managers.audioReactive.state.status);
    const beat = status?.frame.beatIntensity ?? 0;
    return <span className='votr-beat-dot' style={{ opacity: playing ? 0.35 + beat * 0.65 : 0.2 }} />;
}

function StemStatusBadge({ app }: { app: VirusOnTheRockApp }) {
    const status = useBehavior(app.viewer.plugin.managers.audioReactive.state.status);
    if (!status) return null;
    const behind = !!status.stemStatus.lostMs && status.stemStatus.lostMs >= 50;
    // a failed load is a button: a click loads the model again (Ludo, 2026-12-01)
    if (status.stemStatus.state === 'error') {
        return <button type='button' className='votr-badge is-warn votr-badge-button'
            title={`${describeStemStatus(status.stemStatus, status.stemsSeparated)} Click to load the model again.`}
            onClick={() => { void app.viewer.plugin.managers.audioReactive.retryStemModel(); }}>
            {shortStemStatus(status.stemStatus)} · Retry
        </button>;
    }
    return <span className={`votr-badge ${behind ? 'is-warn' : 'is-ok'}`} title={describeStemStatus(status.stemStatus, status.stemsSeparated)}>
        {shortStemStatus(status.stemStatus)}
    </span>;
}

function HeardDelay({ app }: { app: VirusOnTheRockApp }) {
    const params = useBehavior(app.viewer.plugin.managers.audioReactive.state.params);
    if (!params) return null;
    const delay = getAudioDelaySeconds(params);
    const text = delay > 0 ? `Heard ${delay < 1 ? delay.toFixed(2) : delay.toFixed(0)} s late` : 'In time';
    return <span className='votr-badge is-ok'>{text}</span>;
}

function Fold({ title, open, onToggle, aside, children }: {
    title: string,
    open: boolean,
    onToggle: () => void,
    aside?: React.ReactNode,
    children: React.ReactNode,
}) {
    return <div className='votr-a-section'>
        <button type='button' className='votr-a-section-title votr-c-fold' aria-expanded={open} onClick={onToggle}>
            <span>{open ? '▾' : '▸'} {title}</span>
            {aside}
        </button>
        {open && children}
    </div>;
}

function RoutesSection({ app }: { app: VirusOnTheRockApp }) {
    const [open, setOpen] = React.useState(false);
    const routes = useBehavior(app.viewer.plugin.managers.audioReactive.state.routes);
    const count = routes?.length ?? 0;
    const narrowed = routes ? narrowedRouteCount(routes) : 0;
    return <>
        <div className='votr-a-section'>
            <button type='button' className='votr-a-section-title votr-c-fold' aria-expanded={open} onClick={() => setOpen(v => !v)}>
                <span>{open ? '▾' : '▸'} Routes ({count})</span>
                <span className={`votr-badge ${narrowed >= AudioScopeSlotCount ? 'is-warn' : 'is-accent'}`}>{narrowed} / {AudioScopeSlotCount} Who</span>
            </button>
            <AudioRoutingLibrary app={app} />
        </div>
        {open && <div className='votr-a-section'>
            <AudioRoutingCard app={app} rowsOnly />
        </div>}
    </>;
}

/** Rec: red with m:ss while it records; the second click downloads the file (D17) */
function RecButton({ app }: { app: VirusOnTheRockApp }) {
    const rec = useBehavior(app.recorder.state);
    const hasSound = !!useBehavior(app.viewer.plugin.managers.audioReactive.state.audioPlayer)?.src;
    const title = !rec.supported
        ? 'This browser cannot record a canvas (no MediaRecorder).'
        : rec.recording ? 'Stop and save the file' : hasSound
            ? 'Record the Mol* canvas and the sound that is heard to one file'
            : 'Record the Mol* canvas (no sound is loaded, so the file has no sound)';
    return <button
        type='button'
        className={`votr-alt-btn ${rec.recording ? 'is-active votr-rec-on' : ''}`}
        disabled={!rec.supported}
        title={title}
        onClick={() => { try { rec.recording ? app.recorder.stop() : app.recorder.start(); } catch (e) { app.viewer.plugin.log.warn(`Recording failed: ${e}`); } }}
    >
        <span className='votr-rec-dot' />
        {rec.recording ? `Rec ${formatElapsed(rec.elapsedMs)}` : 'Rec'}
    </button>;
}

/**
 * The glass performance HUD (04d), the only layout. The drawer holds the live cards, Axis Mode, Entries and Session
 * too. Rec records the canvas and the sound that is heard (D17).
 */
export function PerformHud({ app }: { app: VirusOnTheRockApp }) {
    const state = useStateSlice(app, selectPerform);
    const [zen, setZen] = React.useState(false);
    const [drawerOpen, setDrawerOpen] = React.useState(false);
    const [fold, setFold] = React.useState({ motions: false, stems: false, clip: false, prominence: false, axis: false, entries: false, session: false });
    const [virusOpen, setVirusOpen] = React.useState(false);
    const [cardShown, setCardShown] = React.useState(readEntryCardShown);
    const showCard = (shown: boolean) => { writeEntryCardShown(shown); setCardShown(shown); };
    const [audioOpen, setAudioOpen] = React.useState(false);
    const [shared, setShared] = React.useState<ShareResult>();
    const [presetsOpen, setPresetsOpen] = React.useState(false);
    const presetsChip = React.useRef<HTMLButtonElement>(null);
    const [pdbDraft, setPdbDraft] = React.useState(DefaultPdbId);
    const [urlDraft, setUrlDraft] = React.useState<string>(DefaultAudioUrlPreset.url);

    const presetNames = FeaturedPresetNames.includes(state.activePreset)
        ? FeaturedPresetNames
        : [...FeaturedPresetNames, state.activePreset];
    const presetDescription = AudioReactivePresetDefinitions.find(preset => preset.name === state.activePreset)?.description;
    const head = labelHead(state.currentStructureLabel).toLowerCase();
    const representationTitle = state.representationMode === 'spacefill' ? SpacefillTitle : BlobTitle;

    const zenButton = <button type='button' className='votr-alt-btn' title={zen ? 'Show the HUD' : 'Hide the HUD'} onClick={() => { setDrawerOpen(false); setZen(v => !v); }}>Zen</button>;

    return <div className={`vor-perform ${zen ? 'is-zen' : ''}`}>
        <HeardInBar app={app} />
        {zen ? <div className='votr-c-bottom-right'>
            <div className='votr-alt-pill'>{zenButton}</div>
        </div> : <>
            <div className='votr-c-top-left'>
                <div className='votr-alt-pill'>
                    <button
                        type='button'
                        className={`votr-alt-btn ${virusOpen ? 'is-active' : ''}`}
                        title={state.currentStructureLabel || 'Loaded virus'}
                        aria-expanded={virusOpen}
                        onClick={() => { setVirusOpen(v => !v); setAudioOpen(false); }}
                    >
                        <strong>{shortStructure(state.currentStructureLabel)}</strong>
                        <span className='votr-c-caret'>▾</span>
                    </button>
                    <button
                        type='button'
                        className='votr-alt-btn'
                        title={representationTitle}
                        onClick={() => void app.chooseRepresentationMode(state.representationMode === 'blob-surface' ? 'spacefill' : 'blob-surface')}
                    >
                        {state.representationMode === 'blob-surface' ? 'Blob' : 'Spacefill'}
                    </button>
                    <button
                        type='button'
                        className={`votr-alt-btn ${state.randomPerSong ? 'is-active' : ''}`}
                        title={state.randomPerSong
                            ? 'On: a random virus at each new song. Click to keep the current one.'
                            : 'A random virus now, and a new one at each new song (a PDB capsid or a mesoscale virion).'}
                        onClick={() => void app.setRandomPerSong(!state.randomPerSong)}
                    >
                        Random
                    </button>
                    <button
                        type='button'
                        className='votr-alt-btn'
                        disabled={!!state.loadingModel}
                        title='Remove every loaded structure. The music, the routes and the preset stay.'
                        onClick={() => { setVirusOpen(false); void app.clearScene(); }}
                    >
                        Clear scene
                    </button>
                    <button
                        type='button'
                        className={`votr-alt-btn votr-c-info ${cardShown ? 'is-active' : ''}`}
                        aria-label='Entry card'
                        aria-pressed={cardShown}
                        title={cardShown ? 'Hide the card of the loaded entry (summary and provenance)' : 'Show the card of the loaded entry (summary and provenance)'}
                        onClick={() => showCard(!cardShown)}
                    >
                        i
                    </button>
                </div>
                {virusOpen && <div className='votr-c-pop votr-c-virus-pop' role='menu' aria-label='Loaded virus'>
                    <div>
                        <div className='votr-c-group'>Capsid</div>
                        {RandomStructurePdbIds.map(id => {
                            const on = head === id;
                            return <button
                                key={id}
                                type='button'
                                role='menuitem'
                                className={`votr-c-choice ${on ? 'is-on' : ''}`}
                                disabled={!!state.loadingModel}
                                onClick={() => { void app.loadPdb(id); setPdbDraft(id); setVirusOpen(false); }}
                            >
                                <b>{id.toUpperCase()}</b>
                                <span>{CapsidNames[id]}</span>
                            </button>;
                        })}
                    </div>
                    <div>
                        <div className='votr-c-group'>Mesoscale</div>
                        {MesoscaleExamples.filter(example => !example.localOnly || IsLocalHost).map(example => {
                            const on = head === example.label.toLowerCase();
                            return <button
                                key={example.id}
                                type='button'
                                role='menuitem'
                                title={example.description}
                                className={`votr-c-choice ${on ? 'is-on' : ''}`}
                                disabled={!!state.loadingModel}
                                onClick={() => { void app.loadMesoscaleExample(example); setVirusOpen(false); }}
                            >
                                <span>{example.label}{example.localOnly ? ' (local)' : ''}</span>
                            </button>;
                        })}
                    </div>
                    <div className='votr-c-pdb'>
                        <div className='votr-c-group'>Other PDB</div>
                        <div className='vor-row'>
                            <input
                                id='vor-hud-pdb'
                                className='votr-compact-input'
                                style={{ flex: 1 }}
                                aria-label='PDB ID'
                                value={pdbDraft}
                                placeholder='2plv'
                                onChange={e => setPdbDraft(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') { void app.loadPdb(pdbDraft); setVirusOpen(false); } }}
                            />
                            <button type='button' className='votr-alt-btn is-primary' onClick={() => { void app.loadPdb(pdbDraft); setVirusOpen(false); }}>Load</button>
                        </div>
                        <label className='vor-label' htmlFor='vor-hud-structure-file'>Browser File</label>
                        <input id='vor-hud-structure-file' className='vor-file' type='file' multiple onChange={e => {
                            const files = Array.from(e.target.files || []);
                            if (files.length > 0) void app.loadStructureFiles(files);
                            e.target.value = '';
                            setVirusOpen(false);
                        }} />
                        {(state.loadingModel || state.songChangeNote) && <p className='vor-help'>
                            {state.loadingModel ? `Loading ${state.loadingModel}…` : state.songChangeNote}
                        </p>}
                    </div>
                </div>}
            </div>

            {cardShown && <div className='votr-c-top-right'>
                <EntryCardSlot app={app} onClose={() => showCard(false)} />
            </div>}

            <div className='votr-c-top-center'>
                <div className='votr-alt-pill'>
                    <button
                        type='button'
                        className={`votr-alt-btn is-primary ${state.playNudge ? 'votr-play-nudge' : ''}`}
                        disabled={!state.audioLoaded}
                        title={state.playTitle}
                        onClick={() => state.audioPlaying ? app.pauseAudio() : void app.playAudio()}
                    >
                        {state.audioPlaying ? '⏸' : '▶'}
                    </button>
                    <BeatDot app={app} playing={state.audioPlaying} />
                    <button
                        type='button'
                        className={`votr-alt-btn ${audioOpen ? 'is-active' : ''}`}
                        aria-label='Change the audio input'
                        title={state.currentAudioLabel || 'Audio source'}
                        aria-expanded={audioOpen}
                        onClick={() => { setAudioOpen(v => !v); setVirusOpen(false); }}
                    >
                        <span className='votr-c-audio-name'>{state.currentAudioLabel || 'No audio'}</span>
                        <span className='votr-c-caret'>▾</span>
                    </button>
                    <select
                        className='votr-compact-select votr-c-preset'
                        aria-label='Audio preset'
                        title={presetDescription}
                        value={state.activePreset}
                        onChange={e => void app.applyAudioPreset(e.target.value as AudioReactivePresetName, 'replace')}
                    >
                        {presetNames.map(name => (
                            <option key={name} value={name} title={AudioReactivePresetDefinitions.find(preset => preset.name === name)?.description}>
                                {formatPresetLabel(name)}
                            </option>
                        ))}
                    </select>
                    <button ref={presetsChip} type='button' className='votr-alt-btn' aria-haspopup='dialog' aria-expanded={presetsOpen} title='Every preset with a few seconds of its motion; click one to apply it here' onClick={() => { setDrawerOpen(false); setAudioOpen(false); setVirusOpen(false); setPresetsOpen(true); }}>Presets</button>
                    <StemStatusBadge app={app} />
                    <RecButton app={app} />
                    <button
                        type='button'
                        className={`votr-alt-btn ${drawerOpen ? 'is-active' : ''}`}
                        onClick={() => { setDrawerOpen(v => !v); setVirusOpen(false); setAudioOpen(false); }}
                    >
                        {drawerOpen ? 'Close Patch' : 'Edit Patch'}
                    </button>
                    <button type='button' className='votr-alt-btn' title='Copy a link to this preset, model and audio' onClick={() => { setShared(undefined); void copyShareLink(app).then(setShared); }}>
                        Share
                    </button>
                </div>
                {state.songTitle && <div className='votr-c-song' title={`Now playing: ${state.songTitle}`}>♪ {state.songTitle}</div>}
                {presetsOpen && <PresetModal onPick={card => app.applyPresetInPlace(card.fragment, card.label)} onClose={() => { setPresetsOpen(false); presetsChip.current?.focus(); }} />}
                {shared && <SharePopover result={shared} onClose={() => setShared(undefined)} defaultName={formatPresetLabel(state.activePreset)} onSave={name => saveToGallery(galleryStorage(), shared.url, name, state.activePreset)} />}
                {audioOpen && <div className='votr-c-pop' role='menu' aria-label='Audio source'>
                    {AudioUrlPresets.map(preset => (
                        <button
                            key={preset.url}
                            type='button'
                            role='menuitem'
                            className={`votr-c-choice ${urlDraft === preset.url ? 'is-on' : ''}`}
                            onClick={() => {
                                setUrlDraft(preset.url);
                                void app.loadAudioUrl(preset.url, preset.label);
                                setAudioOpen(false);
                            }}
                        >
                            {preset.label}
                        </button>
                    ))}
                    <div className='votr-c-group'>File or URL</div>
                    <label className='votr-alt-btn' htmlFor='vor-hud-audio-file' style={{ alignSelf: 'flex-start' }}>
                        Audio file
                        <input
                            id='vor-hud-audio-file'
                            className='votr-c-file'
                            type='file'
                            accept='.mp3,audio/*'
                            onChange={e => {
                                const file = e.target.files?.[0];
                                if (file) {
                                    void app.loadAudioFile(file);
                                    setAudioOpen(false);
                                }
                                e.target.value = '';
                            }}
                        />
                    </label>
                    <div className='vor-row'>
                        <input
                            id='vor-hud-audio-url'
                            className='votr-compact-input'
                            style={{ flex: 1 }}
                            aria-label='Audio URL'
                            value={urlDraft}
                            placeholder='https://example.org/audio.mp3'
                            onChange={e => setUrlDraft(e.target.value)}
                            onKeyDown={e => {
                                if (e.key !== 'Enter') return;
                                void app.loadAudioUrl(urlDraft);
                                setAudioOpen(false);
                            }}
                        />
                        <button type='button' className='votr-alt-btn is-primary' onClick={() => {
                            void app.loadAudioUrl(urlDraft);
                            setAudioOpen(false);
                        }}>Load URL</button>
                    </div>
                    <AudioAnalysisWarning app={app} />
                </div>}
            </div>

            <div className='votr-c-bottom-left'>
                <div className='votr-a-section-title' style={{ marginBottom: 6 }}>
                    <span>Stems</span>
                    <HeardDelay app={app} />
                </div>
                <StemMeters app={app} />
            </div>

            <div className='votr-c-bottom-right'>
                <div className='votr-alt-pill'>
                    <button type='button' className={`votr-alt-btn ${state.showHistogramBars ? 'is-active' : ''}`} onClick={() => app.setHistogramBarsVisible(!state.showHistogramBars)}>Bars</button>
                    <button type='button' className={`votr-alt-btn ${state.showWaveformLine ? 'is-active' : ''}`} onClick={() => app.setWaveformLineVisible(!state.showWaveformLine)}>Waves</button>
                    <button type='button' className={`votr-alt-btn ${state.showRadialVisualizer ? 'is-active' : ''}`} onClick={() => app.setRadialVisualizerVisible(!state.showRadialVisualizer)}>Ring</button>
                    <button type='button' className={`votr-alt-btn ${state.audioClipEnabled ? 'is-active' : ''}`} title='Open the virus: a cutting plane that shuts on the bass hits (the Clipping card in Edit Patch sets it)' onClick={() => app.setAudioClipEnabled(!state.audioClipEnabled)}>Clip</button>
                    {zenButton}
                </div>
                <span className='votr-c-version' title={VotrVersion.title}>{VotrVersion.text}</span>
            </div>

            {drawerOpen && <aside className='votr-c-drawer' aria-label='Quick patch'>
                <div className='votr-a-drawer-head'>
                    <h2>Quick Patch &amp; Load</h2>
                    <button type='button' className='votr-alt-btn' onClick={() => setDrawerOpen(false)}>✕</button>
                </div>
                <div className='votr-a-section'>
                    <div className='votr-a-section-title'><span>Virus</span></div>
                    <LoadStructureCard app={app} pdbId={pdbDraft} setPdbId={setPdbDraft} />
                </div>
                <RoutesSection app={app} />
                <Fold title='Motions' open={fold.motions} onToggle={() => setFold(current => ({ ...current, motions: !current.motions }))}>
                    <MotionTargetsCard app={app} />
                </Fold>
                <Fold
                    title='Stems'
                    open={fold.stems}
                    onToggle={() => setFold(current => ({ ...current, stems: !current.stems }))}
                    aside={<StemStatusBadge app={app} />}
                >
                    <StemSeparationCard app={app} />
                </Fold>
                <Fold title='Clipping' open={fold.clip} onToggle={() => setFold(current => ({ ...current, clip: !current.clip }))}>
                    <ClipReactivityCard app={app} />
                </Fold>
                <Fold title='Prominence' open={fold.prominence} onToggle={() => setFold(current => ({ ...current, prominence: !current.prominence }))}>
                    <ProminenceCard app={app} />
                </Fold>
                <Fold title='Axis Mode' open={fold.axis} onToggle={() => setFold(current => ({ ...current, axis: !current.axis }))}>
                    <AxisModeCard app={app} />
                </Fold>
                <Fold title='Entries' open={fold.entries} onToggle={() => setFold(current => ({ ...current, entries: !current.entries }))}>
                    <EntriesCard app={app} />
                </Fold>
                <Fold title='Session' open={fold.session} onToggle={() => setFold(current => ({ ...current, session: !current.session }))}>
                    <SessionCard app={app} />
                </Fold>
            </aside>}
        </>}
    </div>;
}
