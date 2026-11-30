/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { AudioReactivePresetDefinitions, type AudioReactivePresetName } from '../../../../mol-plugin-state/helpers/audio-reactive-presets';
import { draftsFromRoutes, parseAudioRouting, routesFromDrafts, type AudioRoute, type AudioRoutingPreset } from '../../../../mol-plugin-state/manager/audio-routing';
import { StemModels, StemNames } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import { MockVotrStage } from './mock-stage';
import {
    InspiredRoutings,
    MockAllMesoscale,
    MockAudioStreamPresets,
    MockCapsidCatalog,
    MockFeaturedPresets,
    MockMaxNarrowedSlots,
    countNarrowedRoutes,
    formatPresetTitle,
    mockHeardDelaySeconds,
    mockStemStatus,
    shortStemStatus,
    type MockVotrController,
} from './mock-state';
import { StemListenButton, StemMeterColors, UpgradedClipPanel, UpgradedProminencePanel, UpgradedRouteCard, UpgradedStemSeparationPanel } from './upgraded-cards';

function virusMenuValue(state: MockVotrController['state']): string {
    return state.mesoscaleId ? `meso:${state.mesoscaleId}` : `pdb:${state.pdbId}`;
}

function shortVirusLabel(state: MockVotrController['state']): string {
    if (state.structureFileLabel) {
        return state.structureFileLabel.length > 16 ? `${state.structureFileLabel.slice(0, 14)}…` : state.structureFileLabel;
    }
    if (state.mesoscaleId) {
        return MockAllMesoscale.find(item => item.id === state.mesoscaleId)?.label ?? state.mesoscaleId;
    }
    return state.pdbId.toUpperCase();
}

function onVirusMenu(controller: MockVotrController, value: string) {
    if (value.startsWith('meso:')) controller.loadMesoscale(value.slice(5));
    else if (value.startsWith('pdb:')) controller.loadPdb(value.slice(4));
}

/** Capsids Random can load, plus the mesoscale virions. A typed PDB id stays as its own row. */
function VirusMenu({ controller, className }: { controller: MockVotrController, className?: string }) {
    const { state } = controller;
    const value = virusMenuValue(state);
    const knownPdb = MockCapsidCatalog.some(c => c.id === state.pdbId);
    return <select
        className={className}
        aria-label='Loaded virus'
        title={state.currentStructureLabel}
        value={value}
        onChange={e => onVirusMenu(controller, e.target.value)}
    >
        <optgroup label='Capsid'>
            {MockCapsidCatalog.map(capsid => <option key={capsid.id} value={`pdb:${capsid.id}`}>
                {capsid.id.toUpperCase()} · {capsid.short}
            </option>)}
            {!state.mesoscaleId && !knownPdb && <option value={`pdb:${state.pdbId}`}>{state.pdbId.toUpperCase()}</option>}
        </optgroup>
        <optgroup label='Mesoscale'>
            {MockAllMesoscale.map(item => <option key={item.id} value={`meso:${item.id}`} title={item.description}>
                {item.label}{'localOnly' in item ? ' (local)' : ''}
            </option>)}
        </optgroup>
    </select>;
}

function FoldSection({ title, open, onToggle, aside, children }: {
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

const InspiredPrefix = 'inspired:';

function onStructureFiles(controller: MockVotrController, list: FileList | null) {
    const names = Array.from(list ?? []).map(file => file.name).filter(Boolean);
    if (names.length > 0) controller.loadStructureFiles(names);
}

/** Save, Defaults, inspired sets, and a JSON file. Kept for this story only, not in the app's browser storage. */
function RoutingLibrary({ controller }: { controller: MockVotrController }) {
    const { state } = controller;
    const [presets, setPresets] = React.useState<AudioRoutingPreset[]>([]);
    const [name, setName] = React.useState('My routing');
    const [picked, setPicked] = React.useState('');
    const fileRef = React.useRef<HTMLInputElement>(null);

    const loadNamed = (presetName: string) => {
        if (presetName === 'defaults') {
            controller.resetDefaultRoutes();
            setPicked('');
            return;
        }
        const inspired = presetName.startsWith(InspiredPrefix)
            ? InspiredRoutings.find(item => item.name === presetName.slice(InspiredPrefix.length))
            : undefined;
        const saved = inspired ? undefined : presets.find(item => item.name === presetName);
        const preset = inspired ?? saved;
        if (!preset) return;
        setPicked(presetName);
        setName(inspired ? preset.name : presetName);
        controller.replaceRoutes(routesFromDrafts(preset.routes));
    };

    const save = () => {
        const trimmed = name.trim() || 'Routing';
        const preset: AudioRoutingPreset = {
            version: 1,
            name: trimmed,
            routes: draftsFromRoutes(state.routes as readonly AudioRoute[]),
        };
        setPresets(current => [preset, ...current.filter(item => item.name !== trimmed)]);
        setPicked(trimmed);
        setName(trimmed);
    };

    const download = () => {
        const text = JSON.stringify({
            version: 1,
            name: name.trim() || 'Routing',
            routes: draftsFromRoutes(state.routes as readonly AudioRoute[]),
        }, null, 2);
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `${(name.trim() || 'audio-routing').replace(/[^\w.-]+/g, '_')}.json`;
        link.click();
        URL.revokeObjectURL(url);
    };

    return <div className='vor-routing-save'>
        <input className='votr-compact-input' value={name} aria-label='Routing preset name' onChange={e => setName(e.target.value)} />
        <button type='button' className='votr-alt-btn' title='Keep these routes and who they affect in this browser' onClick={save}>Save</button>
        <select className='votr-compact-select' aria-label='Saved routing presets' value={picked} onChange={e => loadNamed(e.target.value)}>
            <option value=''>Saved…</option>
            <option value='defaults'>Defaults</option>
            {presets.length > 0 && <optgroup label='Saved in this browser'>
                {presets.map(preset => <option key={preset.name} value={preset.name}>{preset.name}</option>)}
            </optgroup>}
            <optgroup label='Inspired by acclaimed audio-visual works'>
                {InspiredRoutings.map(preset => <option key={preset.name} value={`${InspiredPrefix}${preset.name}`} title={preset.description}>{preset.name}</option>)}
            </optgroup>
        </select>
        <button
            type='button'
            className='votr-alt-btn'
            title='Remove the selected saved routing'
            disabled={!picked || picked === 'defaults' || picked.startsWith(InspiredPrefix)}
            onClick={() => {
                setPresets(current => current.filter(item => item.name !== picked));
                setPicked('');
            }}
        >Delete</button>
        <button type='button' className='votr-alt-btn' title='Download this routing as JSON' onClick={download}>Export</button>
        <button type='button' className='votr-alt-btn' title='Load a routing JSON file' onClick={() => fileRef.current?.click()}>Import</button>
        <input
            ref={fileRef}
            className='vor-file'
            type='file'
            accept='application/json,.json'
            hidden
            onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                    const parsed = typeof reader.result === 'string' ? parseAudioRouting(reader.result) : undefined;
                    if (!parsed) return;
                    setPresets(current => {
                        const byName = new Map(current.map(item => [item.name, item]));
                        for (const preset of parsed) byName.set(preset.name, preset);
                        return [...byName.values()];
                    });
                    const first = parsed[0];
                    if (!first) return;
                    setName(first.name);
                    setPicked(first.name);
                    controller.replaceRoutes(routesFromDrafts(first.routes));
                };
                reader.readAsText(file);
            }}
        />
    </div>;
}

function MotionControls({ controller }: { controller: MockVotrController }) {
    const { state } = controller;
    return <>
        <div className='vor-chip-row'>
            <button type='button' className={`votr-alt-btn ${state.atomWiggleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ atomWiggleEnabled: !state.atomWiggleEnabled })}>Atom Wiggle</button>
            <button type='button' className={`votr-alt-btn ${state.instanceTumbleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ instanceTumbleEnabled: !state.instanceTumbleEnabled })}>Instance Beats</button>
            <button type='button' className={`votr-alt-btn ${state.objectTransformEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ objectTransformEnabled: !state.objectTransformEnabled })}>Whole Object</button>
        </div>
        {state.objectTransformEnabled && <div className='vor-chip-row'>
            <button
                type='button'
                className={`votr-alt-btn ${state.objectTransformMode !== 'spectral' ? 'is-active' : ''}`}
                title='All axes move with equal amplitude driven by a single audio source.'
                onClick={() => controller.patch({ objectTransformMode: 'uniform' })}
            >Uniform</button>
            <button
                type='button'
                className={`votr-alt-btn ${state.objectTransformMode === 'spectral' ? 'is-active' : ''}`}
                title='X/Y/Z axes respond independently to bass / mids / treble.'
                onClick={() => controller.patch({ objectTransformMode: 'spectral' })}
            >Spectral</button>
        </div>}
        <details className='vor-disclosure'>
            <summary>Effect Sensitivity</summary>
            <div className='vor-chip-row'>
                <button type='button' className={`votr-alt-btn ${!state.lodScaleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ lodScaleEnabled: false })}>LOD Scale Off</button>
                <button type='button' className={`votr-alt-btn ${state.lodScaleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ lodScaleEnabled: true })}>LOD Scale On</button>
            </div>
            <p className='vor-help'>When on, all motion amplitudes scale with camera distance so animation stays visible when zoomed out. The farther you zoom, the larger the motion in world space.</p>
            <label className='votr-mini-field'>
                <span>Beat Threshold {state.beatThreshold.toFixed(2)}</span>
                <input type='range' min='0' max='2' step='0.01' value={state.beatThreshold} onChange={e => controller.patch({ beatThreshold: parseFloat(e.target.value) })} />
            </label>
            <label className='votr-mini-field'>
                <span>Atom Wiggle Sensitivity {state.wiggleEffectScale.toFixed(2)}</span>
                <input type='range' min='0' max='16' step='0.05' value={state.wiggleEffectScale} onChange={e => controller.patch({ wiggleEffectScale: parseFloat(e.target.value) })} />
            </label>
            <label className='votr-mini-field'>
                <span>Instance Beat Sensitivity {state.tumbleEffectScale.toFixed(2)}</span>
                <input type='range' min='0' max='200' step='0.05' value={state.tumbleEffectScale} onChange={e => controller.patch({ tumbleEffectScale: parseFloat(e.target.value) })} />
            </label>
            <label className='votr-mini-field'>
                <span>Whole Object Sensitivity {state.objectTransformEffectScale.toFixed(2)}</span>
                <input type='range' min='0' max='32' step='0.05' value={state.objectTransformEffectScale} onChange={e => controller.patch({ objectTransformEffectScale: parseFloat(e.target.value) })} />
            </label>
            <label className='votr-mini-field'>
                <span>Axis Amplitude Sensitivity {state.assemblyAxisAmplitudeScale.toFixed(2)}</span>
                <input type='range' min='0' max='200' step='0.05' value={state.assemblyAxisAmplitudeScale} onChange={e => controller.patch({ assemblyAxisAmplitudeScale: parseFloat(e.target.value) })} />
            </label>
        </details>
    </>;
}

/**
 * The chips on the app's Audio Presets card (`FeaturedPresetNames` in catalog.ts).
 * Listed here so this mock does not import the app catalog.
 */
const HudPresetNames: readonly AudioReactivePresetName[] = [
    'drums-bass-burst',
    'heartbeat',
    'club-pump',
    'phrase-tour',
    'soft-focus',
    'spectral-garden',
    'full-spectrum',
];

/** Finishes for the same HUD. Glass is the unmarked default. */
export type AltCLook = 'console' | 'folio' | 'optic' | 'clip' | 'tool' | 'soft';

const PlayWords: Record<AltCLook, readonly [string, string]> = {
    console: ['Hold', 'Run'],
    folio: ['Pause', 'Play'],
    optic: ['Stop', 'Run'],
    clip: ['Stop', 'Play'],
    tool: ['Pause', 'Play'],
    soft: ['Pause', 'Play'],
};

/** A new song, playlist, or URL is silent while the delay line fills. 25 s is the audio-delay ceiling. */
const LoadDelaySeconds = 25;

function isPlaylistUrl(url: string): boolean {
    const path = url.split('?')[0].toLowerCase();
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
            <i style={{ width: `${(elapsed / seconds) * 100}%` }} />
        </div>
    </div>;
}

/**
 * Alternative C: Minimal VJ HUD
 * Maximizes open 3D canvas (~94% unobstructed) with corner capsules, Zen mode, and an on-demand drawer.
 * `library` is story 04d: the audio preset is a pulldown, the routing library matches the app,
 * and Routes, Motions, Stems, Clip, and Prominence collapse.
 */
export function AltCMinimalVjMockup({ controller, look, library = false }: { controller: MockVotrController, look?: AltCLook, library?: boolean }) {
    const { state, telemetry } = controller;
    const [zenMode, setZenMode] = React.useState(false);
    const [drawerOpen, setDrawerOpen] = React.useState(library);
    const [fold, setFold] = React.useState({ routes: false, motions: false, stems: false, clip: false, prominence: false });
    const [virusOpen, setVirusOpen] = React.useState(false);
    const [audioOpen, setAudioOpen] = React.useState(false);
    const [pdbDraft, setPdbDraft] = React.useState(state.pdbId);
    const [urlDraft, setUrlDraft] = React.useState(state.audioUrl);
    const [loadDelay, setLoadDelay] = React.useState<{ id: number, label: string } | null>(null);
    const loadDelayId = React.useRef(0);
    const startLoadDelay = (label: string) => {
        loadDelayId.current += 1;
        setLoadDelay({ id: loadDelayId.current, label });
    };
    const audioPreset = MockAudioStreamPresets.find(preset => preset.url === state.audioUrl);
    const narrowedCount = countNarrowedRoutes(state.routes);
    const stemStatus = mockStemStatus(state);
    const heardLate = mockHeardDelaySeconds(state);

    const cyclePreset = (dir: -1 | 1) => {
        const idx = MockFeaturedPresets.indexOf(state.activePreset);
        const next = MockFeaturedPresets[(idx + dir + MockFeaturedPresets.length) % MockFeaturedPresets.length];
        controller.applyPreset(next);
    };

    const playWord = look ? PlayWords[look][state.audioPlaying ? 0 : 1] : (state.audioPlaying ? '⏸' : '▶');

    return <div className='votr-sb-viewport' data-look={look}>
        <MockVotrStage state={state} telemetry={telemetry} />
        {loadDelay && <LoadDelayBar
            key={loadDelay.id}
            label={loadDelay.label}
            seconds={LoadDelaySeconds}
            onDone={() => setLoadDelay(null)}
        />}

        {zenMode ? (
            <div className='votr-c-bottom-right'>
                <div className='votr-alt-pill'>
                    <button type='button' className='votr-alt-btn' title='Show the HUD' onClick={() => setZenMode(false)}>Zen</button>
                </div>
            </div>
        ) : <>
            {/* Top-Left Structure Capsule */}
            <div className='votr-c-top-left'>
                <div className='votr-alt-pill'>
                    <button
                        type='button'
                        className={`votr-alt-btn ${virusOpen ? 'is-active' : ''}`}
                        title={state.currentStructureLabel}
                        aria-expanded={virusOpen}
                        onClick={() => setVirusOpen(v => !v)}
                    >
                        <strong>{shortVirusLabel(state)}</strong>
                        <span className='votr-c-caret'>▾</span>
                    </button>
                    <button
                        type='button'
                        className='votr-alt-btn'
                        title={state.representationMode === 'spacefill'
                            ? 'Spacefill. One impostor sphere per atom with level-of-detail strides.'
                            : 'Blob Surface. A single coarse mesh per structure: much less to redraw each frame, but built once on the CPU and without level-of-detail.'}
                        onClick={() => controller.chooseRepresentation(state.representationMode === 'blob-surface' ? 'spacefill' : 'blob-surface')}
                    >
                        {state.representationMode === 'blob-surface' ? 'Blob' : 'Spacefill'}
                    </button>
                    <button
                        type='button'
                        className={`votr-alt-btn ${state.randomPerSong ? 'is-active' : ''}`}
                        title={state.randomPerSong
                            ? 'On: a random virus at each new song. Click to keep the current one.'
                            : 'A random virus now, and a new one at each new song (a PDB capsid or a mesoscale virion).'}
                        onClick={() => controller.setRandomPerSong(!state.randomPerSong)}
                    >
                        Random
                    </button>
                </div>
                {virusOpen && <div className='votr-c-pop votr-c-virus-pop' role='menu' aria-label='Loaded virus'>
                    <div>
                        <div className='votr-c-group'>Capsid</div>
                        {MockCapsidCatalog.map(capsid => {
                            const on = !state.mesoscaleId && !state.structureFileLabel && state.pdbId === capsid.id;
                            return <button
                                key={capsid.id}
                                type='button'
                                role='menuitem'
                                className={`votr-c-choice ${on ? 'is-on' : ''}`}
                                onClick={() => { controller.loadPdb(capsid.id); setVirusOpen(false); }}
                            >
                                <b>{capsid.id.toUpperCase()}</b>
                                <span>{capsid.short}</span>
                            </button>;
                        })}
                    </div>
                    <div>
                        <div className='votr-c-group'>Mesoscale</div>
                        {MockAllMesoscale.map(item => {
                            const on = state.mesoscaleId === item.id;
                            return <button
                                key={item.id}
                                type='button'
                                role='menuitem'
                                title={item.description}
                                className={`votr-c-choice ${on ? 'is-on' : ''}`}
                                onClick={() => { controller.loadMesoscale(item.id); setVirusOpen(false); }}
                            >
                                <span>{item.label}{'localOnly' in item ? ' (local)' : ''}</span>
                            </button>;
                        })}
                    </div>
                    <div className='votr-c-pdb'>
                        <div className='votr-c-group'>Other PDB</div>
                        <div className='vor-row'>
                            <input
                                id='votr-c-pdb'
                                className='votr-compact-input'
                                style={{ flex: 1 }}
                                aria-label='PDB ID'
                                value={pdbDraft}
                                placeholder='2plv'
                                onChange={e => setPdbDraft(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') { controller.loadPdb(pdbDraft); setVirusOpen(false); } }}
                            />
                            <button type='button' className='votr-alt-btn is-primary' onClick={() => { controller.loadPdb(pdbDraft); setVirusOpen(false); }}>Load</button>
                        </div>
                        <label className='vor-label' htmlFor='votr-c-structure-file'>Browser File</label>
                        <input id='votr-c-structure-file' className='vor-file' type='file' multiple onChange={e => { onStructureFiles(controller, e.target.files); e.target.value = ''; setVirusOpen(false); }} />
                        {state.songChangeNote && <p className='vor-help'>{state.songChangeNote}</p>}
                    </div>
                </div>}
            </div>

            {/* Top-Center Floating Performance Capsule */}
            <div className='votr-c-top-center'>
                <div className='votr-alt-pill'>
                    <button
                        type='button'
                        className='votr-alt-btn is-primary'
                        disabled={!state.audioLoaded}
                        title={state.audioPlaying ? 'Pause Current' : 'Play Current'}
                        onClick={() => controller.patch({ audioPlaying: !state.audioPlaying })}
                    >
                        {playWord}
                    </button>
                    <span
                        className='votr-beat-dot'
                        style={{ opacity: state.audioPlaying ? 0.35 + telemetry.beatIntensity * 0.65 : 0.2 }}
                    />
                    <button
                        type='button'
                        className={`votr-alt-btn ${audioOpen ? 'is-active' : ''}`}
                        aria-label='Change the audio input'
                        title={state.currentAudioLabel}
                        aria-expanded={audioOpen}
                        onClick={() => setAudioOpen(v => !v)}
                    >
                        <span className='votr-c-audio-name'>{state.currentAudioLabel}</span>
                        <span className='votr-c-caret'>▾</span>
                    </button>
                    {library ? (
                        <select
                            className='votr-compact-select votr-c-preset'
                            aria-label='Audio preset'
                            title={AudioReactivePresetDefinitions.find(preset => preset.name === state.activePreset)?.description}
                            value={HudPresetNames.includes(state.activePreset) ? state.activePreset : HudPresetNames[0]}
                            onChange={e => controller.applyPreset(e.target.value as AudioReactivePresetName)}
                        >
                            {HudPresetNames.map(name => (
                                <option key={name} value={name} title={AudioReactivePresetDefinitions.find(preset => preset.name === name)?.description}>
                                    {formatPresetTitle(name)}
                                </option>
                            ))}
                        </select>
                    ) : <>
                        <button type='button' className='votr-alt-btn' onClick={() => cyclePreset(-1)} title='Previous preset'>‹</button>
                        <span className='votr-badge is-accent'>{formatPresetTitle(state.activePreset)}</span>
                        <button type='button' className='votr-alt-btn' onClick={() => cyclePreset(1)} title='Next preset'>›</button>
                    </>}
                    <span className={`votr-badge ${stemStatus.lostMs && stemStatus.lostMs >= 50 ? 'is-warn' : 'is-ok'}`} title='How far separation is ahead of what is heard'>
                        {shortStemStatus(stemStatus)}
                    </span>
                    <button
                        type='button'
                        className={`votr-alt-btn ${state.recording ? 'is-recording' : ''}`}
                        onClick={() => controller.toggleRecording()}
                    >
                        <span className='votr-rec-dot' />
                        {state.recording ? `${state.recordingSeconds.toFixed(0)}s` : 'Rec'}
                    </button>
                    <button
                        type='button'
                        className={`votr-alt-btn ${drawerOpen ? 'is-active' : ''}`}
                        onClick={() => setDrawerOpen(v => !v)}
                    >
                        {drawerOpen ? 'Close Patch' : 'Edit Patch'}
                    </button>
                </div>
                {audioOpen && <div className='votr-c-pop' role='menu' aria-label='Audio source'>
                    {MockAudioStreamPresets.map(preset => (
                        <button
                            key={preset.url}
                            type='button'
                            role='menuitem'
                            className={`votr-c-choice ${audioPreset?.url === preset.url ? 'is-on' : ''}`}
                            onClick={() => {
                                setUrlDraft(preset.url);
                                controller.loadAudioUrl(preset.url);
                                startLoadDelay(preset.label);
                                setAudioOpen(false);
                            }}
                        >
                            {preset.label}
                        </button>
                    ))}
                    <div className='votr-c-group'>File or URL</div>
                    <label className='votr-alt-btn' style={{ position: 'relative', alignSelf: 'flex-start' }}>
                        Audio file
                        <input
                            className='votr-c-file'
                            type='file'
                            accept='.mp3,audio/*'
                            onChange={e => {
                                const file = e.target.files?.[0];
                                if (file) {
                                    controller.loadAudioFile(file.name);
                                    startLoadDelay(file.name);
                                    setAudioOpen(false);
                                }
                                e.target.value = '';
                            }}
                        />
                    </label>
                    <div className='vor-row'>
                        <input
                            id='votr-c-audio-url'
                            className='votr-compact-input'
                            style={{ flex: 1 }}
                            aria-label='Audio URL'
                            value={urlDraft}
                            placeholder='https://example.org/audio.mp3'
                            onChange={e => setUrlDraft(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') { controller.loadAudioUrl(urlDraft); startLoadDelay(isPlaylistUrl(urlDraft) ? 'Playlist' : 'URL'); setAudioOpen(false); } }}
                        />
                        <button type='button' className='votr-alt-btn is-primary' onClick={() => { controller.loadAudioUrl(urlDraft); startLoadDelay(isPlaylistUrl(urlDraft) ? 'Playlist' : 'URL'); setAudioOpen(false); }}>Load URL</button>
                    </div>
                    {state.analysisBlocked && <p className='vor-analysis-warning'>
                        Audio is playing but analysis is silent. Remote streams may be CORS-blocked locally — try a local audio file instead, or run the app over HTTPS.
                    </p>}
                </div>}
            </div>

            {/* Bottom-left: the live stem path (listen, events, how far ahead) */}
            <div className='votr-c-bottom-left'>
                <div className='votr-a-section-title' style={{ marginBottom: '6px' }}>
                    <span>Stems</span>
                    <span className='votr-badge is-ok'>{heardLate > 0 ? `Heard ${heardLate.toFixed(heardLate < 1 ? 2 : 0)} s late` : 'In time'}</span>
                </div>
                <div className='vor-stem-meters'>
                    {StemNames.map(stem => (
                        <div key={stem} className='vor-stem-meter'>
                            <span>{stem}</span>
                            <div>
                                <i style={{
                                    width: `${Math.round(telemetry.stems[stem] * 100)}%`,
                                    background: StemMeterColors[stem],
                                    opacity: state.stemModel === 'off' ? 0.45 : 1,
                                }} />
                            </div>
                            <StemListenButton
                                stem={stem}
                                on={state.stemListen[stem]}
                                disabled={state.stemModel === 'off'}
                                onClick={() => controller.setStemListen(stem, !state.stemListen[stem])}
                            />
                        </div>
                    ))}
                </div>
                <div className='votr-c-lamps' title='Stem events hit while the model keeps up. Drums and bass levels stand in only when they stop.'>
                    <span className='votr-c-lamp' style={{ opacity: 0.35 + telemetry.events.kick * 0.65 }}>Kick</span>
                    <span className='votr-c-lamp' style={{ opacity: 0.35 + telemetry.events.bassNote * 0.65 }}>Bass note</span>
                    <span className='votr-c-lamp' style={{ opacity: 0.35 + telemetry.events.snare * 0.65 }}>Snare</span>
                    {!telemetry.events.live && <span className='votr-badge'>Stand-in</span>}
                </div>
            </div>

            {/* Bottom-Right Stage & Zen Controls */}
            <div className='votr-c-bottom-right'>
                <div className='votr-alt-pill'>
                    <button type='button' className={`votr-alt-btn ${state.showHistogramBars ? 'is-active' : ''}`} onClick={() => controller.patch({ showHistogramBars: !state.showHistogramBars })}>Bars</button>
                    <button type='button' className={`votr-alt-btn ${state.showWaveformLine ? 'is-active' : ''}`} onClick={() => controller.patch({ showWaveformLine: !state.showWaveformLine })}>Waves</button>
                    <button type='button' className={`votr-alt-btn ${state.showRadialVisualizer ? 'is-active' : ''}`} onClick={() => controller.patch({ showRadialVisualizer: !state.showRadialVisualizer })}>Ring</button>
                    <button type='button' className={`votr-alt-btn ${state.audioClipEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ audioClipEnabled: !state.audioClipEnabled })}>Clip</button>
                    <button type='button' className='votr-alt-btn' onClick={() => { setDrawerOpen(false); setZenMode(true); }}>Zen</button>
                </div>
            </div>

            {/* On-Demand Studio Drawer */}
            {drawerOpen && (
                <aside className='votr-c-drawer'>
                    <div className='votr-a-drawer-head'>
                        <h2>Quick Patch &amp; Load</h2>
                        <button type='button' className='votr-alt-btn' onClick={() => setDrawerOpen(false)}>✕</button>
                    </div>

                    <div className='votr-a-section'>
                        <div className='votr-a-section-title'><span>Virus</span></div>
                        <VirusMenu controller={controller} className='votr-compact-select' />
                        <div className='vor-row'>
                            <input
                                className='votr-compact-input'
                                style={{ flex: 1 }}
                                aria-label='PDB ID'
                                value={pdbDraft}
                                placeholder='2plv'
                                onChange={e => setPdbDraft(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') controller.loadPdb(pdbDraft); }}
                            />
                            <button type='button' className='votr-alt-btn is-primary' onClick={() => controller.loadPdb(pdbDraft)}>Load</button>
                        </div>
                        <label className='vor-label' htmlFor='votr-c-drawer-structure-file'>Browser File</label>
                        <input id='votr-c-drawer-structure-file' className='vor-file' type='file' multiple onChange={e => { onStructureFiles(controller, e.target.files); e.target.value = ''; }} />
                    </div>

                    {library ? <>
                        <div className='votr-a-section'>
                            <button
                                type='button'
                                className='votr-a-section-title votr-c-fold'
                                aria-expanded={fold.routes}
                                onClick={() => setFold(current => ({ ...current, routes: !current.routes }))}
                            >
                                <span>{fold.routes ? '▾' : '▸'} Routes ({state.routes.length})</span>
                                <span className={`votr-badge ${narrowedCount >= MockMaxNarrowedSlots ? 'is-warn' : 'is-accent'}`}>{narrowedCount} / {MockMaxNarrowedSlots} Who</span>
                            </button>
                            <RoutingLibrary controller={controller} />
                        </div>
                        {fold.routes && <div className='votr-a-section'>
                            {narrowedCount >= MockMaxNarrowedSlots && <p className='vor-help'>8 routes are narrowed (on or off): widen one to All first</p>}
                            {state.routes.map(route => (
                                <UpgradedRouteCard key={route.id} controller={controller} route={route} narrowedCount={narrowedCount} asApp />
                            ))}
                            <div className='vor-chip-row'>
                                <button type='button' className='votr-alt-btn' title='Kicks and bass notes (stem events) to the symmetry axes, the drums and bass levels standing in without them; other to the atoms, vocals to the illumination' onClick={() => controller.resetDefaultRoutes()}>Defaults</button>
                                <button type='button' className='votr-alt-btn' onClick={() => controller.addRoute('default')}>+ Add route</button>
                                <button type='button' className='votr-alt-btn' title='A traveling wave on instance positions. Its height is this route’s source — pick the stem on the new row. It moves even when Instance Beats is off.' onClick={() => controller.addRoute('wave')}>+ Instance wave</button>
                            </div>
                        </div>}
                        <FoldSection
                            title='Motions'
                            open={fold.motions}
                            onToggle={() => setFold(current => ({ ...current, motions: !current.motions }))}
                        >
                            <MotionControls controller={controller} />
                        </FoldSection>
                        <FoldSection
                            title='Stems'
                            open={fold.stems}
                            onToggle={() => setFold(current => ({ ...current, stems: !current.stems }))}
                            aside={<span className='votr-badge is-ok'>{state.stemModel === 'off' ? 'Off' : StemModels[state.stemModel].label} · {shortStemStatus(stemStatus)}</span>}
                        >
                            <UpgradedStemSeparationPanel controller={controller} />
                        </FoldSection>
                        <FoldSection
                            title='Clip Reactivity'
                            open={fold.clip}
                            onToggle={() => setFold(current => ({ ...current, clip: !current.clip }))}
                        >
                            <UpgradedClipPanel controller={controller} asApp />
                        </FoldSection>
                        <FoldSection
                            title='Prominence'
                            open={fold.prominence}
                            onToggle={() => setFold(current => ({ ...current, prominence: !current.prominence }))}
                        >
                            <UpgradedProminencePanel controller={controller} asApp />
                        </FoldSection>
                    </> : <>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'>
                                <span>Routes ({state.routes.length})</span>
                                <span className={`votr-badge ${narrowedCount >= MockMaxNarrowedSlots ? 'is-warn' : 'is-accent'}`}>
                                    {narrowedCount} / {MockMaxNarrowedSlots} Who
                                </span>
                            </div>
                            {state.routes.map(route => (
                                <UpgradedRouteCard key={route.id} controller={controller} route={route} narrowedCount={narrowedCount} />
                            ))}
                            <div className='vor-chip-row'>
                                <button type='button' className='votr-alt-btn' onClick={() => controller.addRoute('default')}>+ Route</button>
                                <button type='button' className='votr-alt-btn' onClick={() => controller.addRoute('wave')}>+ Wave</button>
                            </div>
                        </div>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Stems, sync &amp; clip</span></div>
                            <UpgradedStemSeparationPanel controller={controller} />
                            <UpgradedClipPanel controller={controller} />
                        </div>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Prominence</span></div>
                            <UpgradedProminencePanel controller={controller} />
                        </div>
                    </>}
                </aside>
            )}
        </>}
    </div>;
}
