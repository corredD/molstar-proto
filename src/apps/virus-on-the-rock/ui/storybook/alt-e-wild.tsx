/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Three layouts that leave the Alt C capsules behind.
 * Cabinet is an arcade pit, Orbit is a ring of marks, Board is a split-flap wall.
 */

import * as React from 'react';
import type { AudioRouteTarget } from '../../../../mol-plugin-state/manager/audio-routing';
import type { StemName } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import { StemNames } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import { MockVotrStage } from './mock-stage';
import {
    MockAllMesoscale,
    MockAudioStreamPresets,
    MockCapsidCatalog,
    MockFeaturedPresets,
    formatPresetTitle,
    mockStemStatus,
    shortStemStatus,
    useMockVotrController,
    type MockVotrController,
} from './mock-state';
import './alt-e-wild.scss';

const livePerformance = {
    stemModel: 'htdemucs' as const,
    stemDelaySec: 0,
    stemProvider: 'webgpu' as const,
    lookahead: false,
    audioPlaying: true,
    activePreset: 'drums-bass-burst' as const,
};

const Motions: readonly { target: AudioRouteTarget, label: string }[] = [
    { target: 'symAxis', label: 'Axes' },
    { target: 'wiggle', label: 'Atoms' },
    { target: 'illumination', label: 'Light' },
    { target: 'instanceWave', label: 'Wave' },
];

const StemPads: readonly { stem: StemName, label: string }[] = [
    { stem: 'drums', label: 'Drums' },
    { stem: 'bass', label: 'Bass' },
    { stem: 'other', label: 'Other' },
    { stem: 'vocals', label: 'Vocals' },
];

const PresetShort: Record<string, string> = {
    'drums-bass-burst': 'Burst',
    'subtle-drift': 'Drift',
    'stem-drift': 'Stems',
    'bass-spectrum': 'Bass',
    'bass-groove-strong': 'Groove',
    'full-spectrum': 'Full',
    'ambient-pulse': 'Pulse',
};

const Artboard = { width: 800, height: 720 };

type Menu = 'virus' | 'audio';

function shortVirusLabel(state: MockVotrController['state']): string {
    if (state.mesoscaleId) {
        return MockAllMesoscale.find(item => item.id === state.mesoscaleId)?.label ?? state.mesoscaleId;
    }
    return state.pdbId.toUpperCase();
}

function shortAudioLabel(label: string): string {
    if (label.startsWith('Le Son')) return 'Le Son';
    if (label.startsWith('Angine')) return 'Angine';
    if (label.startsWith('Public')) return 'Maple';
    if (label.startsWith('FIP')) return 'FIP';
    if (label.startsWith('Plus')) return 'Plus FM';
    return label.length > 14 ? `${label.slice(0, 13)}…` : label;
}

function motionOn(state: MockVotrController['state'], target: AudioRouteTarget): boolean {
    const rows = state.routes.filter(route => route.target === target);
    return rows.length > 0 && rows.some(route => route.enabled);
}

function useWildSession(controller: MockVotrController) {
    const { state } = controller;
    const [menu, setMenu] = React.useState<Menu | null>(null);
    const [bare, setBare] = React.useState(false);
    const stemStatus = mockStemStatus(state);

    const toggleMenu = (next: Menu) => setMenu(current => current === next ? null : next);
    const close = () => setMenu(null);
    const showBare = () => {
        setMenu(null);
        setBare(true);
    };
    const cyclePreset = (dir: -1 | 1) => {
        const idx = MockFeaturedPresets.indexOf(state.activePreset);
        const next = MockFeaturedPresets[(idx + dir + MockFeaturedPresets.length) % MockFeaturedPresets.length];
        controller.applyPreset(next);
    };

    return { menu, toggleMenu, close, bare, setBare, showBare, stemStatus, cyclePreset };
}

function VirusChoices({ controller, onDone, itemClass }: { controller: MockVotrController, onDone: () => void, itemClass: string }) {
    const { state } = controller;
    const session = useChoicesDraft(state.pdbId, state.audioUrl);
    return <>
        <div className='votr-e-kicker'>Capsid</div>
        {MockCapsidCatalog.map(capsid => {
            const on = !state.mesoscaleId && state.pdbId === capsid.id;
            return <button
                key={capsid.id}
                type='button'
                className={`${itemClass} ${on ? 'is-on' : ''}`}
                onClick={() => { controller.loadPdb(capsid.id); onDone(); }}
            >
                <b>{capsid.id.toUpperCase()}</b>
                <span>{capsid.short}</span>
            </button>;
        })}
        <div className='votr-e-kicker'>Mesoscale</div>
        {MockAllMesoscale.map(item => {
            const on = state.mesoscaleId === item.id;
            return <button
                key={item.id}
                type='button'
                className={`${itemClass} ${on ? 'is-on' : ''}`}
                title={item.description}
                onClick={() => { controller.loadMesoscale(item.id); onDone(); }}
            >
                <span>{item.label}{'localOnly' in item ? ' (local)' : ''}</span>
            </button>;
        })}
        <form
            className='votr-e-kicker votr-e-draft'
            onSubmit={event => {
                event.preventDefault();
                controller.loadPdb(session.pdbDraft);
                onDone();
            }}
        >
            <span>Other PDB</span>
            <input
                aria-label='PDB ID'
                value={session.pdbDraft}
                placeholder='2plv'
                onChange={event => session.setPdbDraft(event.target.value)}
            />
            <button type='submit'>Load</button>
        </form>
    </>;
}

function AudioChoices({ controller, onDone, itemClass }: { controller: MockVotrController, onDone: () => void, itemClass: string }) {
    const { state } = controller;
    const session = useChoicesDraft(state.pdbId, state.audioUrl);
    const current = MockAudioStreamPresets.find(preset => preset.url === state.audioUrl);
    return <>
        {MockAudioStreamPresets.map(preset => (
            <button
                key={preset.url}
                type='button'
                className={`${itemClass} ${current?.url === preset.url ? 'is-on' : ''}`}
                onClick={() => { controller.loadAudioUrl(preset.url); onDone(); }}
            >
                {preset.label}
            </button>
        ))}
        <label className={itemClass}>
            Audio file
            <input
                className='votr-e-file'
                type='file'
                accept='.mp3,audio/*'
                onChange={event => {
                    const file = event.target.files?.[0];
                    if (file) {
                        controller.loadAudioFile(file.name);
                        onDone();
                    }
                    event.target.value = '';
                }}
            />
        </label>
        <form
            className='votr-e-kicker votr-e-draft'
            onSubmit={event => {
                event.preventDefault();
                controller.loadAudioUrl(session.urlDraft);
                onDone();
            }}
        >
            <span>URL</span>
            <input
                aria-label='Audio URL'
                value={session.urlDraft}
                placeholder='https://example.org/audio.mp3'
                onChange={event => session.setUrlDraft(event.target.value)}
            />
            <button type='submit'>Load</button>
        </form>
    </>;
}

/** Drafts live with the open menu, so each machine does not keep a second copy. */
function useChoicesDraft(pdbId: string, audioUrl: string) {
    const [pdbDraft, setPdbDraft] = React.useState(pdbId);
    const [urlDraft, setUrlDraft] = React.useState(audioUrl);
    return { pdbDraft, setPdbDraft, urlDraft, setUrlDraft };
}

function CabinetMockup({ controller }: { controller: MockVotrController }) {
    const { state, telemetry } = controller;
    const ui = useWildSession(controller);
    const separated = state.stemModel !== 'off';

    return <div className={`votr-sb-viewport votr-e votr-e-cabinet ${ui.bare ? 'is-bare' : ''}`}>
        {!ui.bare && <header className='votr-e-marquee'>
            <div className='votr-e-bulbs' aria-hidden='true' />
            <button type='button' onClick={() => ui.toggleMenu('virus')} title={state.currentStructureLabel}>
                {shortVirusLabel(state)}
            </button>
            <p>{state.currentStructureLabel}</p>
        </header>}
        <div className='votr-e-crt'>
            <MockVotrStage state={state} telemetry={telemetry} />
            {ui.menu === 'virus' && <div className='votr-e-select' role='menu' aria-label='Loaded virus'>
                <VirusChoices controller={controller} onDone={ui.close} itemClass='votr-e-game-row' />
            </div>}
            {ui.menu === 'audio' && <div className='votr-e-select' role='menu' aria-label='Audio source'>
                <AudioChoices controller={controller} onDone={ui.close} itemClass='votr-e-game-row' />
            </div>}
        </div>
        {ui.bare ? (
            <button type='button' className='votr-e-start votr-e-back' onClick={() => ui.setBare(false)}>Pit</button>
        ) : (
            <div className='votr-e-deck'>
                <div className='votr-e-deck-main'>
                    <button
                        type='button'
                        className={`votr-e-start ${state.audioPlaying ? 'is-on' : ''}`}
                        onClick={() => controller.patch({ audioPlaying: !state.audioPlaying })}
                    >
                        {state.audioPlaying ? 'Stop' : 'Start'}
                    </button>
                    <button type='button' className='votr-e-lcd' onClick={() => ui.toggleMenu('audio')} title={state.currentAudioLabel}>
                        <b>{state.currentAudioLabel}</b>
                        <span>{formatPresetTitle(state.activePreset)} · {shortStemStatus(ui.stemStatus)}</span>
                    </button>
                    <button type='button' className='votr-e-step' onClick={() => ui.cyclePreset(-1)} aria-label='Previous preset'>‹</button>
                    <button type='button' className='votr-e-step' onClick={() => ui.cyclePreset(1)} aria-label='Next preset'>›</button>
                    <button
                        type='button'
                        className={`votr-e-pad votr-e-rec ${state.recording ? 'is-on' : ''}`}
                        onClick={() => controller.toggleRecording()}
                    >
                        {state.recording ? `${state.recordingSeconds.toFixed(0)}s` : 'Rec'}
                    </button>
                </div>
                <div className='votr-e-deck-keys'>
                    {StemPads.map(pad => (
                        <button
                            key={pad.stem}
                            type='button'
                            className={`votr-e-pad votr-e-pad-${pad.stem} ${state.stemListen[pad.stem] ? 'is-on' : ''}`}
                            disabled={!separated}
                            aria-pressed={state.stemListen[pad.stem]}
                            onClick={() => controller.setStemListen(pad.stem, !state.stemListen[pad.stem])}
                        >
                            {pad.label}
                        </button>
                    ))}
                    {Motions.map(motion => (
                        <button
                            key={motion.target}
                            type='button'
                            className={`votr-e-switch ${motionOn(state, motion.target) ? 'is-on' : ''}`}
                            aria-pressed={motionOn(state, motion.target)}
                            onClick={() => controller.toggleTarget(motion.target)}
                        >
                            {motion.label}
                        </button>
                    ))}
                    <button
                        type='button'
                        className={`votr-e-switch ${state.representationMode === 'blob-surface' ? 'is-on' : ''}`}
                        onClick={() => controller.patch({ representationMode: state.representationMode === 'blob-surface' ? 'spacefill' : 'blob-surface' })}
                    >
                        {state.representationMode === 'blob-surface' ? 'Blob' : 'Fill'}
                    </button>
                    <button
                        type='button'
                        className={`votr-e-switch ${state.randomPerSong ? 'is-on' : ''}`}
                        onClick={() => controller.patch({ randomPerSong: !state.randomPerSong })}
                    >
                        Random
                    </button>
                    <button type='button' className={`votr-e-switch ${state.showHistogramBars ? 'is-on' : ''}`} onClick={() => controller.patch({ showHistogramBars: !state.showHistogramBars })}>Bars</button>
                    <button type='button' className={`votr-e-switch ${state.showWaveformLine ? 'is-on' : ''}`} onClick={() => controller.patch({ showWaveformLine: !state.showWaveformLine })}>Waves</button>
                    <button type='button' className={`votr-e-switch ${state.showRadialVisualizer ? 'is-on' : ''}`} onClick={() => controller.patch({ showRadialVisualizer: !state.showRadialVisualizer })}>Ring</button>
                    <button type='button' className='votr-e-switch' onClick={ui.showBare}>Attract</button>
                </div>
                <div className='votr-e-leds' aria-hidden='true'>
                    <span style={{ opacity: 0.28 + telemetry.events.kick * 0.72 }}>Kick</span>
                    <span style={{ opacity: 0.28 + telemetry.events.bassNote * 0.72 }}>Note</span>
                    <span style={{ opacity: 0.28 + telemetry.events.snare * 0.72 }}>Snare</span>
                </div>
            </div>
        )}
    </div>;
}

function OrbitMockup({ controller }: { controller: MockVotrController }) {
    const { state, telemetry } = controller;
    const ui = useWildSession(controller);
    const separated = state.stemModel !== 'off';
    const quiet = React.useRef(false);
    React.useEffect(() => {
        if (quiet.current) return;
        quiet.current = true;
        // The ring is the picture. Bars, waves, and the radial spokes stay on the other two machines.
        controller.patch({ showRadialVisualizer: false, showHistogramBars: false, showWaveformLine: false });
    }, [controller]);
    const stations: { key: string, label: string, on: boolean, hot?: boolean, disabled?: boolean, act: () => void, level?: number }[] = [
        { key: 'virus', label: shortVirusLabel(state), on: ui.menu === 'virus', act: () => ui.toggleMenu('virus') },
        {
            key: 'picture',
            label: state.representationMode === 'blob-surface' ? 'Blob' : 'Fill',
            on: state.representationMode === 'spacefill',
            act: () => controller.patch({ representationMode: state.representationMode === 'blob-surface' ? 'spacefill' : 'blob-surface' }),
        },
        { key: 'random', label: 'Random', on: state.randomPerSong, act: () => controller.patch({ randomPerSong: !state.randomPerSong }) },
        {
            key: 'play',
            label: state.audioPlaying ? 'Stop' : 'Play',
            on: state.audioPlaying,
            hot: state.audioPlaying,
            act: () => controller.patch({ audioPlaying: !state.audioPlaying }),
        },
        { key: 'audio', label: shortAudioLabel(state.currentAudioLabel), on: ui.menu === 'audio', act: () => ui.toggleMenu('audio') },
        { key: 'song', label: PresetShort[state.activePreset] ?? 'Song', on: false, act: () => ui.cyclePreset(1) },
        {
            key: 'rec',
            label: state.recording ? `${state.recordingSeconds.toFixed(0)}s` : 'Rec',
            on: state.recording,
            hot: state.recording,
            act: () => controller.toggleRecording(),
        },
        ...StemPads.map(pad => ({
            key: pad.stem,
            label: pad.label,
            on: state.stemListen[pad.stem],
            hot: state.stemListen[pad.stem],
            disabled: !separated,
            level: telemetry.stems[pad.stem],
            act: () => controller.setStemListen(pad.stem, !state.stemListen[pad.stem]),
        })),
        ...Motions.map(motion => ({
            key: motion.target,
            label: motion.label,
            on: motionOn(state, motion.target),
            act: () => controller.toggleTarget(motion.target),
        })),
        { key: 'open', label: 'Open', on: false, act: ui.showBare },
    ];

    return <div className={`votr-sb-viewport votr-e votr-e-orbit ${ui.bare ? 'is-bare' : ''}`}>
        <MockVotrStage state={state} telemetry={telemetry} />
        {ui.bare ? (
            <button type='button' className='votr-e-station votr-e-back' onClick={() => ui.setBare(false)}>
                <i />
                <span>Turret</span>
            </button>
        ) : (
            <div className='votr-e-dial'>
                <div className='votr-e-ring' aria-hidden='true' />
                {stations.map((station, index) => {
                    const angle = (index / stations.length) * Math.PI * 2 - Math.PI / 2;
                    const x = 50 + Math.cos(angle) * 46;
                    const y = 50 + Math.sin(angle) * 46;
                    return <button
                        key={station.key}
                        type='button'
                        className={`votr-e-station ${station.on ? 'is-on' : ''} ${station.hot ? 'is-hot' : ''}`}
                        style={{ left: `${x}%`, top: `${y}%` }}
                        title={station.label}
                        disabled={station.disabled}
                        aria-pressed={station.on}
                        onClick={station.act}
                    >
                        <i style={station.level === undefined ? undefined : { height: `${8 + station.level * 18}px` }} />
                        <span>{station.label}</span>
                    </button>;
                })}
                <div className='votr-e-core'>{shortStemStatus(ui.stemStatus)}</div>
            </div>
        )}
        {ui.menu && <div className='votr-e-spoke' role='menu' aria-label={ui.menu === 'virus' ? 'Loaded virus' : 'Audio source'}>
            {ui.menu === 'virus'
                ? <VirusChoices controller={controller} onDone={ui.close} itemClass='votr-e-spoke-row' />
                : <AudioChoices controller={controller} onDone={ui.close} itemClass='votr-e-spoke-row' />}
        </div>}
    </div>;
}

function BoardMockup({ controller }: { controller: MockVotrController }) {
    const { state, telemetry } = controller;
    const ui = useWildSession(controller);
    const separated = state.stemModel !== 'off';

    if (ui.bare) {
        return <div className='votr-sb-viewport votr-e votr-e-board is-bare'>
            <MockVotrStage state={state} telemetry={telemetry} />
            <button type='button' className='votr-e-flap is-lit votr-e-back' onClick={() => ui.setBare(false)}>
                <small>Board</small>
                <strong>Back</strong>
            </button>
        </div>;
    }

    return <div className='votr-sb-viewport votr-e votr-e-board'>
        <button type='button' className='votr-e-flap is-lit votr-e-now' onClick={() => ui.toggleMenu('virus')} title={state.currentStructureLabel}>
            <small>Now showing</small>
            <strong>{shortVirusLabel(state)}</strong>
            <em>{state.currentStructureLabel}</em>
        </button>
        <div className='votr-e-side votr-e-left'>
            <button type='button' className={`votr-e-flap ${state.audioPlaying ? 'is-lit' : ''}`} onClick={() => controller.patch({ audioPlaying: !state.audioPlaying })}>
                <small>Transport</small>
                <strong>{state.audioPlaying ? 'Stop' : 'Play'}</strong>
            </button>
            <button type='button' className={`votr-e-flap ${state.recording ? 'is-lit' : ''}`} onClick={() => controller.toggleRecording()}>
                <small>Tape</small>
                <strong>{state.recording ? `${state.recordingSeconds.toFixed(0)}s` : 'Rec'}</strong>
            </button>
            <button
                type='button'
                className={`votr-e-flap ${state.representationMode === 'spacefill' ? 'is-lit' : ''}`}
                onClick={() => controller.patch({ representationMode: state.representationMode === 'blob-surface' ? 'spacefill' : 'blob-surface' })}
            >
                <small>Picture</small>
                <strong>{state.representationMode === 'blob-surface' ? 'Blob' : 'Fill'}</strong>
            </button>
            <button type='button' className={`votr-e-flap ${state.randomPerSong ? 'is-lit' : ''}`} onClick={() => controller.patch({ randomPerSong: !state.randomPerSong })}>
                <small>Song</small>
                <strong>Random</strong>
            </button>
        </div>
        <div className='votr-e-window'>
            <MockVotrStage state={state} telemetry={telemetry} />
            {ui.menu && <div className='votr-e-curtain' role='menu' aria-label={ui.menu === 'virus' ? 'Loaded virus' : 'Audio source'}>
                {ui.menu === 'virus'
                    ? <VirusChoices controller={controller} onDone={ui.close} itemClass='votr-e-flap' />
                    : <AudioChoices controller={controller} onDone={ui.close} itemClass='votr-e-flap' />}
            </div>}
        </div>
        <div className='votr-e-side votr-e-right'>
            <div className='votr-e-flap is-lit'>
                <small>Separation</small>
                <strong>{shortStemStatus(ui.stemStatus)}</strong>
            </div>
            <button type='button' className='votr-e-flap is-lit' onClick={() => ui.cyclePreset(1)}>
                <small>Preset</small>
                <strong>{PresetShort[state.activePreset] ?? 'Song'}</strong>
            </button>
            <button type='button' className={`votr-e-flap ${state.showHistogramBars ? 'is-lit' : ''}`} onClick={() => controller.patch({ showHistogramBars: !state.showHistogramBars })}>
                <strong>Bars</strong>
            </button>
            <button type='button' className={`votr-e-flap ${state.showWaveformLine ? 'is-lit' : ''}`} onClick={() => controller.patch({ showWaveformLine: !state.showWaveformLine })}>
                <strong>Waves</strong>
            </button>
            <button type='button' className={`votr-e-flap ${state.showRadialVisualizer ? 'is-lit' : ''}`} onClick={() => controller.patch({ showRadialVisualizer: !state.showRadialVisualizer })}>
                <strong>Ring</strong>
            </button>
            <button type='button' className='votr-e-flap' onClick={ui.showBare}>
                <strong>Blank</strong>
            </button>
        </div>
        <button type='button' className='votr-e-flap is-lit votr-e-track' onClick={() => ui.toggleMenu('audio')} title={state.currentAudioLabel}>
            <small>Audio</small>
            <strong>{state.currentAudioLabel}</strong>
        </button>
        <div className='votr-e-row4 votr-e-stems'>
            {StemPads.map(pad => (
                <button
                    key={pad.stem}
                    type='button'
                    className={`votr-e-flap votr-e-stem ${state.stemListen[pad.stem] ? 'is-lit' : ''}`}
                    disabled={!separated}
                    aria-pressed={state.stemListen[pad.stem]}
                    onClick={() => controller.setStemListen(pad.stem, !state.stemListen[pad.stem])}
                >
                    <small>{pad.label}</small>
                    <strong>{state.stemListen[pad.stem] ? 'Hear' : 'Mix'}</strong>
                    <i style={{ width: `${Math.round(telemetry.stems[pad.stem] * 100)}%` }} />
                </button>
            ))}
        </div>
        <div className='votr-e-row4 votr-e-motions'>
            {Motions.map(motion => (
                <button
                    key={motion.target}
                    type='button'
                    className={`votr-e-flap ${motionOn(state, motion.target) ? 'is-lit' : ''}`}
                    aria-pressed={motionOn(state, motion.target)}
                    onClick={() => controller.toggleTarget(motion.target)}
                >
                    <small>Motion</small>
                    <strong>{motion.label}</strong>
                </button>
            ))}
        </div>
    </div>;
}

const Machines = [
    {
        id: 'cabinet',
        name: 'Cabinet',
        line: 'An arcade pit. The virus is the CRT. The song is played from the deck under the glass.',
        View: CabinetMockup,
    },
    {
        id: 'orbit',
        name: 'Orbit',
        line: 'A turret. Sixteen marks on one ring. The middle of the ring is only the virus.',
        View: OrbitMockup,
    },
    {
        id: 'board',
        name: 'Board',
        line: 'A departure board. Every control is a flap that turns over. The virus is the gate window.',
        View: BoardMockup,
    },
] as const;

function MachinePane({ machine, solo, hidden, onSolo }: {
    machine: typeof Machines[number],
    solo: boolean,
    hidden: boolean,
    onSolo: () => void,
}) {
    const controller = useMockVotrController(livePerformance);
    const frameRef = React.useRef<HTMLDivElement>(null);
    const [scale, setScale] = React.useState(0.55);

    React.useEffect(() => {
        const el = frameRef.current;
        if (!el || solo) return;
        const apply = () => setScale(el.clientWidth / Artboard.width);
        apply();
        const observer = new ResizeObserver(apply);
        observer.observe(el);
        return () => observer.disconnect();
    }, [solo]);

    const View = machine.View;
    return <section className={`votr-e-pane ${hidden ? 'is-out' : ''}`} data-machine={machine.id}>
        <header>
            <button type='button' onClick={onSolo}>{machine.name}</button>
            <p>{machine.line}</p>
        </header>
        <div ref={frameRef} className={`votr-e-frame ${solo ? 'is-solo' : ''}`}>
            <div
                className='votr-e-scale'
                style={solo ? undefined : { width: Artboard.width, height: Artboard.height, transform: `scale(${scale})` }}
            >
                <View controller={controller} />
            </div>
        </div>
    </section>;
}

/** Same performance, three rooms. Click a name for the full screen. */
export function AltEWildCompare() {
    const [solo, setSolo] = React.useState<typeof Machines[number]['id'] | null>(null);

    return <div className='votr-e-compare'>
        <div className='votr-e-bar'>
            <span>Alt E. Three machines. The virus stays. The room changes.</span>
            <span>{solo ? 'Click the name to return to the row.' : 'Click a name for the full screen.'}</span>
        </div>
        <div className={`votr-e-grid ${solo ? 'is-solo' : ''}`}>
            {Machines.map(machine => (
                <MachinePane
                    key={machine.id}
                    machine={machine}
                    solo={solo === machine.id}
                    hidden={solo !== null && solo !== machine.id}
                    onSolo={() => setSolo(current => current === machine.id ? null : machine.id)}
                />
            ))}
        </div>
    </div>;
}
