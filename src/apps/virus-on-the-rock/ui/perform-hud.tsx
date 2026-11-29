/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { useBehavior } from '../../../mol-plugin-ui/hooks/use-behavior';
import { AudioReactivePresetDefinitions, type AudioReactivePresetName } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { getAudioDelaySeconds } from '../../../mol-plugin-state/manager/audio-reactive-animation';
import { AudioScopeSlotCount, narrowedRouteCount } from '../../../mol-plugin-state/manager/audio-routing';
import type { VirusOnTheRockApp } from '../app';
import { AudioUrlPresets, DefaultAudioUrlPreset, DefaultPdbId, FeaturedPresetNames, IsLocalHost, MesoscaleExamples } from '../catalog';
import { RandomStructurePdbIds } from '../random-structures';
import { formatPresetLabel, type VirusOnTheRockState } from '../state';
import { AxisModeCard } from './cards/axis-mode';
import { EntriesCard } from './cards/entries';
import { SessionCard } from './cards/session';
import { AudioAnalysisWarning, AudioRoutingCard, AudioRoutingLibrary } from './cards/audio-routing';
import { ClipReactivityCard } from './cards/clip-reactivity';
import { LoadStructureCard } from './cards/load-structure';
import { MotionTargetsCard } from './cards/motion-targets';
import { ProminenceCard } from './cards/prominence';
import { StemMeters, StemSeparationCard } from './cards/stem-separation';
import { describeStemStatus, shortStemStatus } from './cards/stem-status';
import { useStateSlice } from './state-slice';
import './perform-hud.scss';

const selectPerform = (s: VirusOnTheRockState) => ({
    currentStructureLabel: s.currentStructureLabel,
    currentAudioLabel: s.currentAudioLabel,
    audioLoaded: s.audioLoaded,
    audioPlaying: s.audioPlaying,
    activePreset: s.activePreset,
    representationMode: s.representationMode,
    randomPerSong: s.randomPerSong,
    songChangeNote: s.songChangeNote,
    loadingModel: s.loadingModel,
    showHistogramBars: s.showHistogramBars,
    showWaveformLine: s.showWaveformLine,
    showRadialVisualizer: s.showRadialVisualizer,
    audioClipEnabled: s.audioClipEnabled,
});

/** Short names for the capsids Random picks from. The menu lists every one, not only the two example chips. */
const CapsidShort: Record<(typeof RandomStructurePdbIds)[number], string> = {
    '2tbv': 'Tomato bushy stunt',
    '2plv': 'Poliovirus',
    '4rhv': 'Rhinovirus 14',
    '1al2': 'Polio Mahoney',
    '1stm': 'Panicum mosaic',
    '1a34': 'Tobacco mosaic',
    '2buk': 'Tobacco necrosis',
    '2ms2': 'Phage MS2',
    '1cwp': 'Cowpea chlorotic',
    '1smv': 'Sesbania mosaic',
    '2bbv': 'Black beetle',
    '1f8v': 'Pariacoto',
    '1sva': 'SV40',
};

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

function isPlaylistUrl(url: string): boolean {
    const path = url.toLowerCase().split(/[?#]/, 1)[0];
    return path.endsWith('.pls') || path.endsWith('.m3u') || path.endsWith('.m3u8');
}

function LoadDelayBar({ label, seconds, onDone }: { label: string, seconds: number, onDone: () => void }) {
    const [elapsed, setElapsed] = React.useState(0);
    const done = React.useRef(onDone);
    done.current = onDone;

    React.useEffect(() => {
        const started = performance.now();
        const timer = window.setInterval(() => {
            const next = (performance.now() - started) / 1000;
            if (next >= seconds) {
                window.clearInterval(timer);
                done.current();
                return;
            }
            setElapsed(next);
        }, 100);
        return () => window.clearInterval(timer);
    }, [label, seconds]);

    const remaining = Math.max(0, seconds - elapsed);
    return <div
        className='votr-c-load'
        role='progressbar'
        aria-label={`Heard in ${Math.ceil(remaining)} seconds`}
        aria-valuemin={0}
        aria-valuemax={seconds}
        aria-valuenow={Math.min(seconds, elapsed)}
    >
        <div className='votr-c-load-row'>
            <span>{label}</span>
            <span>{Math.ceil(remaining)} s</span>
        </div>
        <div className='votr-c-load-track'>
            <i style={{ width: `${Math.min(100, (elapsed / seconds) * 100)}%` }} />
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

/**
 * The glass performance HUD (04d), the only layout. The drawer holds the live cards, Axis Mode, Entries and Session
 * too. Rec is the D17 placeholder: the file is not written yet.
 */
export function PerformHud({ app }: { app: VirusOnTheRockApp }) {
    const state = useStateSlice(app, selectPerform);
    const [zen, setZen] = React.useState(false);
    const [drawerOpen, setDrawerOpen] = React.useState(false);
    const [fold, setFold] = React.useState({ motions: false, stems: false, clip: false, prominence: false, axis: false, entries: false, session: false });
    const [virusOpen, setVirusOpen] = React.useState(false);
    const [audioOpen, setAudioOpen] = React.useState(false);
    const [pdbDraft, setPdbDraft] = React.useState(DefaultPdbId);
    const [urlDraft, setUrlDraft] = React.useState<string>(DefaultAudioUrlPreset.url);

    const [loadDelay, setLoadDelay] = React.useState<{ id: number, label: string, seconds: number } | null>(null);
    const loadDelayId = React.useRef(0);

    const startLoadDelay = (label: string) => {
        const params = app.viewer.plugin.managers.audioReactive.state.params.value;
        const seconds = params ? getAudioDelaySeconds(params) : 0;
        if (seconds <= 0) {
            setLoadDelay(null);
            return;
        }
        loadDelayId.current += 1;
        setLoadDelay({ id: loadDelayId.current, label, seconds });
    };

    const presetNames = FeaturedPresetNames.includes(state.activePreset)
        ? FeaturedPresetNames
        : [...FeaturedPresetNames, state.activePreset];
    const presetDescription = AudioReactivePresetDefinitions.find(preset => preset.name === state.activePreset)?.description;
    const head = labelHead(state.currentStructureLabel).toLowerCase();
    const representationTitle = state.representationMode === 'spacefill' ? SpacefillTitle : BlobTitle;

    const zenButton = <button type='button' className='votr-alt-btn' title={zen ? 'Show the HUD' : 'Hide the HUD'} onClick={() => { setDrawerOpen(false); setZen(v => !v); }}>Zen</button>;

    return <div className='vor-perform'>
        {loadDelay && <LoadDelayBar key={loadDelay.id} label={loadDelay.label} seconds={loadDelay.seconds} onDone={() => setLoadDelay(null)} />}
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
                                <span>{CapsidShort[id]}</span>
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

            <div className='votr-c-top-center'>
                <div className='votr-alt-pill'>
                    <button
                        type='button'
                        className='votr-alt-btn is-primary'
                        disabled={!state.audioLoaded}
                        title={state.audioPlaying ? 'Pause Current' : 'Play Current'}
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
                    <StemStatusBadge app={app} />
                    <button
                        type='button'
                        className='votr-alt-btn'
                        disabled
                        title='Record the Mol* canvas and the sound that is heard to one WebM. Not built yet.'
                    >
                        <span className='votr-rec-dot' />
                        Rec
                    </button>
                    <button
                        type='button'
                        className={`votr-alt-btn ${drawerOpen ? 'is-active' : ''}`}
                        onClick={() => { setDrawerOpen(v => !v); setVirusOpen(false); setAudioOpen(false); }}
                    >
                        {drawerOpen ? 'Close Patch' : 'Edit Patch'}
                    </button>
                </div>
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
                                startLoadDelay(preset.label);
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
                                    startLoadDelay(file.name);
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
                            startLoadDelay(isPlaylistUrl(urlDraft) ? 'Playlist' : 'URL');
                                startLoadDelay(isPlaylistUrl(urlDraft) ? 'Playlist' : 'URL');
                                setAudioOpen(false);
                            }}
                        />
                        <button type='button' className='votr-alt-btn is-primary' onClick={() => {
                            void app.loadAudioUrl(urlDraft);
                            startLoadDelay(isPlaylistUrl(urlDraft) ? 'Playlist' : 'URL');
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
                    <button type='button' className={`votr-alt-btn ${state.audioClipEnabled ? 'is-active' : ''}`} title='Clip objects in the scene react to audio' onClick={() => app.setAudioClipEnabled(!state.audioClipEnabled)}>Clip</button>
                    {zenButton}
                </div>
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
                <Fold title='Clip Reactivity' open={fold.clip} onToggle={() => setFold(current => ({ ...current, clip: !current.clip }))}>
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
