/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { DefaultAudioBandDefinitions, type DefaultAudioBandKey } from '../../../../mol-plugin-state/manager/audio-reactor';
import { AudioReactivePresetDefinitions, getPresetRoutes, type AudioReactivePresetName } from '../../../../mol-plugin-state/helpers/audio-reactive-presets';
import { InspiredRoutings } from '../../../../mol-plugin-state/helpers/audio-routing-inspired';
import {
    applyAudioRouteCurve,
    AudioRouteCurves,
    AudioRouteSources,
    AudioRouteTargets,
    type AudioAffect,
    type AudioRoute,
    type AudioRouteCurve,
    type AudioRouteSource,
    type AudioRouteTarget,
    createAudioRoute,
    defaultAudioAffect,
    getDefaultAudioRoutes,
    limitNarrowedRoutes,
    maxScopeLevel,
} from '../../../../mol-plugin-state/manager/audio-routing';
import type { StemSeparatorStatus } from '../../../../mol-plugin-state/manager/audio-stems/stem-separator';
import { StemModelIds, StemModels, type StemModelId, type StemName } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import { describeStemStatus } from '../cards/stem-status';
import { RandomStructurePdbIds } from '../../random-structures';

export const MockMaxNarrowedSlots = 8;

/** Same list and order as `AudioUrlPresets` in catalog.ts. Index 3 stays Le Son Parisien. */
export const MockAudioStreamPresets = [
    { label: 'Plus FM', url: 'https://radio-proxy.ludomolgraphlab.workers.dev/plusfm/' },
    { label: 'Public Domain - Maple Leaf Rag', url: 'https://archive.org/download/MapleLeafRag/MapleLeafRag.mp3' },
    { label: 'FIP Hi-Fi AAC', url: 'https://radio-proxy.ludomolgraphlab.workers.dev/fip/' },
    { label: 'Le Son Parisien FLAC', url: 'https://radio-proxy.ludomolgraphlab.workers.dev/lesonparisien/' },
    { label: 'Angine de Poitrine (example)', url: 'examples/angine.mp3' },
] as const;

export const MockPdbExamples = ['2tbv', '2plv'] as const;

/** Short names for the capsids `RandomStructurePdbIds` picks from. The menu shows every one, not only the two example chips. */
const CapsidNames: Record<(typeof RandomStructurePdbIds)[number], { short: string, name: string }> = {
    '2tbv': { short: 'Tomato bushy stunt', name: 'Tomato bushy stunt virus' },
    '2plv': { short: 'Poliovirus', name: 'Poliovirus' },
    '4rhv': { short: 'Rhinovirus 14', name: 'Human rhinovirus 14' },
    '1al2': { short: 'Polio Mahoney', name: 'Poliovirus P1/Mahoney' },
    '1stm': { short: 'Panicum mosaic', name: 'Satellite panicum mosaic virus' },
    '1a34': { short: 'Tobacco mosaic', name: 'Satellite tobacco mosaic virus with RNA' },
    '2buk': { short: 'Tobacco necrosis', name: 'Satellite tobacco necrosis virus' },
    '2ms2': { short: 'Phage MS2', name: 'Bacteriophage MS2' },
    '1cwp': { short: 'Cowpea chlorotic', name: 'Cowpea chlorotic mottle virus' },
    '1smv': { short: 'Sesbania mosaic', name: 'Sesbania mosaic virus' },
    '2bbv': { short: 'Black beetle', name: 'Black beetle virus' },
    '1f8v': { short: 'Pariacoto', name: 'Pariacoto virus' },
    '1sva': { short: 'SV40', name: 'Simian virus 40' },
};

export const MockCapsidCatalog = RandomStructurePdbIds.map(id => ({
    id,
    short: CapsidNames[id].short,
    name: CapsidNames[id].name,
}));

export const MockMesoscaleCatalog = [
    { id: 'petworld-sarscov2', label: 'SARS-CoV-2', description: 'Petworld SARS-CoV-2 virion, 2.5 MB, 13.5 M atoms' },
    { id: 'petworld-hiv', label: 'HIV', description: 'Petworld HIV virion with capsid core, 7.2 MB, 37.7 M atoms' },
    { id: 'cellpack-hiv1', label: 'HIV (cellPACK)', description: 'cellPACK HIV-1 mature virion, 4.2 MB, 21.8 M atoms' },
    { id: 'cellpack-exosome', label: 'Exosome', description: 'cellPACK exosome, 5 MB, 13.5 M atoms' },
    { id: 'machineryoflife', label: 'Machinery of Life', description: 'cellPACK Machinery of Life, 19 MB, 4.5 M atoms' },
] as const;

/** Nipah is `localOnly` in the app: the dev server has the file, a public build does not. */
export const MockLocalMesoscale = [
    { id: 'cellpack-nipah', label: 'Nipah', description: 'cellPACK Nipah virion, local file, not on mesoscope yet', localOnly: true },
] as const;

export const MockAllMesoscale = [...MockMesoscaleCatalog, ...MockLocalMesoscale];

export const MockFeaturedPresets: readonly AudioReactivePresetName[] = [
    'drums-bass-burst',
    'subtle-drift',
    'stem-drift',
    'bass-spectrum',
    'bass-groove-strong',
    'full-spectrum',
    'ambient-pulse',
];

export const MockExtendedSources: readonly [string, string][] = [
    ...AudioRouteSources,
    ['prom:subBass', 'Prominence: Sub-bass'],
    ['prom:bass', 'Prominence: Bass'],
    ['prom:lowMids', 'Prominence: Low-mids'],
    ['prom:mids', 'Prominence: Mids'],
    ['prom:highMids', 'Prominence: High-mids'],
    ['prom:treble', 'Prominence: Treble'],
];

export type MockRoute = Omit<AudioRoute, 'source'> & {
    source: AudioRouteSource | `prom:${DefaultAudioBandKey}`,
};

export type MockEntry = {
    ref: string,
    label: string,
    hidden: boolean,
    group?: { ref: string, label: string },
};

export type MockStemProvider = 'webgpu' | 'wasm';
export type MockClipKind = 'sphere' | 'plane';

export type MockVotrState = {
    pdbId: string,
    /** Set while a mesoscale virion is showing. Empty when `pdbId` is the loaded structure. */
    mesoscaleId: string,
    /** Set while a browser file is what the pill names. A PDB or mesoscale load clears it. */
    structureFileLabel: string,
    currentStructureLabel: string,
    representationMode: 'blob-surface' | 'spacefill',
    randomPerSong: boolean,
    songChangeNote?: string,
    loadingModel?: string,
    entries: MockEntry[],

    audioUrl: string,
    currentAudioLabel: string,
    audioLoaded: boolean,
    audioPlaying: boolean,
    analysisBlocked: boolean,
    recording: boolean,
    recordingSeconds: number,

    stemModel: 'off' | StemModelId,
    stemProvider: MockStemProvider,
    /** 0 uses the model's default, as the app's Audio Delay slider does */
    stemDelaySec: number,
    /** which separated stems are heard instead of the mix; all off at startup, not saved */
    stemListen: Record<StemName, boolean>,
    lookahead: boolean,
    lookaheadTrimMs: number,

    activePreset: AudioReactivePresetName,
    routes: MockRoute[],

    onsetWeight: number,
    prominenceTemperature: number,

    atomWiggleEnabled: boolean,
    instanceTumbleEnabled: boolean,
    objectTransformEnabled: boolean,
    objectTransformMode: 'uniform' | 'spectral',
    lodScaleEnabled: boolean,
    beatThreshold: number,
    wiggleEffectScale: number,
    tumbleEffectScale: number,
    objectTransformEffectScale: number,
    assemblyAxisAmplitudeScale: number,

    audioClipEnabled: boolean,
    audioClipScale: number,
    clipObjects: MockClipKind[],

    axisModeEnabled: boolean,
    axisSource: 'local' | 'global' | 'assembly',
    localAxis: 'x' | 'y' | 'z',
    hasAssemblyAxes: boolean,
    axisCycleEnabled: boolean,
    selectedAxisOrder: string,
    cycleTargets: string[],
    axisCycleEvery: number,
    activeCycleTarget: string,

    showHistogramBars: boolean,
    showWaveformLine: boolean,
    showRadialVisualizer: boolean,
    showSidebar: boolean,
    showSessionInfo: boolean,
};

export type MockAudioTelemetry = {
    timeSec: number,
    stems: Record<StemName, number>,
    bands: Record<DefaultAudioBandKey, number>,
    onsets: Record<DefaultAudioBandKey, number>,
    prominence: Record<DefaultAudioBandKey, number>,
    beatIntensity: number,
    amplitude: number,
    /** stem events this frame; live is false with no model, so the stand-in routes play */
    events: { kick: number, snare: number, bassNote: number, live: boolean },
    spectrum: number[],
    routeValues: Map<number, number>,
    routeHistory: Map<number, number[]>,
};

export function formatPresetTitle(name: AudioReactivePresetName): string {
    return AudioReactivePresetDefinitions.find(p => p.name === name)?.label ?? name;
}

export function getRouteSourceTitle(source: string): string {
    return MockExtendedSources.find(([k]) => k === source)?.[1] ?? source;
}

export function getRouteTargetTitle(target: AudioRouteTarget): string {
    return AudioRouteTargets.find(([k]) => k === target)?.[1] ?? target;
}

const ShortSources: Record<string, string> = {
    stemDrums: 'Drums', stemBass: 'Bass', stemOther: 'Other', stemVocals: 'Vocals',
    stemKick: 'Kick', stemSnare: 'Snare', stemBassNote: 'Bass note',
    beat: 'Beat', amplitude: 'Loudness', songLoudness: 'Vs. song',
    subBass: 'Sub', bass: 'Bass band', lowMids: 'Low-mids', mids: 'Mids', highMids: 'High-mids', treble: 'Treble',
};
const ShortTargets: Partial<Record<AudioRouteTarget, string>> = {
    symAxis: 'Axes', wiggle: 'Atoms', illumination: 'Light', instanceWave: 'Wave',
    instanceRandom: 'Instances', instanceAxis: 'Axis', instanceNormal: 'Normal', object: 'Object',
    colorSpectrum: 'Hue', colorTheme: 'Theme', cameraZoom: 'Zoom', cameraSpin: 'Spin', cameraRock: 'Rock',
};

export function shortSourceLabel(source: string): string {
    return ShortSources[source] ?? getRouteSourceTitle(source);
}

export function shortTargetLabel(target: AudioRouteTarget): string {
    return ShortTargets[target] ?? getRouteTargetTitle(target);
}

/** The app's Audio Delay: 0 on the slider means the model's default (else 0.25 s with lookahead). */
export function mockHeardDelaySeconds(state: Pick<MockVotrState, 'stemModel' | 'stemDelaySec' | 'lookahead'>): number {
    if (state.stemModel !== 'off') return state.stemDelaySec > 0 ? state.stemDelaySec : StemModels[state.stemModel].delaySeconds;
    if (state.lookahead) return state.stemDelaySec > 0 ? state.stemDelaySec : 0.25;
    return 0;
}

/** A steady "keeping up" status, the shape describeStemStatus already prints in the app. */
export function mockStemStatus(state: Pick<MockVotrState, 'stemModel' | 'stemDelaySec' | 'lookahead'>): StemSeparatorStatus {
    if (state.stemModel === 'off') return { state: 'off' };
    const delay = mockHeardDelaySeconds(state);
    return {
        model: state.stemModel,
        state: 'running',
        executionProvider: 'webgpu',
        loadFactor: 0.98,
        headroom: Math.min(9, Math.max(1.5, delay * 0.64)),
        lostMs: 0,
    };
}

export function shortStemStatus(status: StemSeparatorStatus): string {
    if (status.state === 'off') return 'Bands';
    if (status.state === 'loading') return 'Loading';
    if (status.state === 'warming') return 'Warming';
    if (status.state === 'error') return 'Failed';
    if (status.lostMs && status.lostMs >= 50) return 'Behind';
    if (status.headroom !== undefined) return `${status.headroom.toFixed(1)} s ahead`;
    return 'Separating';
}

export { describeStemStatus };

export function countNarrowedRoutes(routes: readonly MockRoute[]): number {
    return routes.filter(r => maxScopeLevel(r.target) !== 'all' && r.affect.level !== 'all').length;
}

export const MockAffectChoices: readonly { id: string, label: string, affect: AudioAffect }[] = [
    { id: 'model:2tbv', label: 'Model · 2TBV', affect: { level: 'model', entryId: '2TBV' } },
    { id: 'entity:coat', label: 'Entity · Capsid protein', affect: { level: 'entity', entryId: '2TBV', entityId: '1' } },
    { id: 'chain:A', label: 'Chain · A (asym)', affect: { level: 'chain', entryId: '2TBV', entityId: '1', asymId: 'A' } },
    { id: 'chain:B', label: 'Chain · B (asym)', affect: { level: 'chain', entryId: '2TBV', entityId: '1', asymId: 'B' } },
    { id: 'model:mem', label: 'Part · Membrane', affect: { level: 'model', entryId: 'mesoscale:membrane' } },
    { id: 'model:surf', label: 'Part · Surface spikes', affect: { level: 'model', entryId: 'mesoscale:surface' } },
];

export function createInitialMockState(overrides?: Partial<MockVotrState>): MockVotrState {
    return {
        pdbId: '2tbv',
        mesoscaleId: '',
        structureFileLabel: '',
        currentStructureLabel: '2TBV | Tomato bushy stunt virus',
        representationMode: 'blob-surface',
        randomPerSong: false,
        entries: [
            { ref: 'entry-2tbv', label: '2TBV · Tomato bushy stunt virus', hidden: false },
        ],
        audioUrl: MockAudioStreamPresets[3].url,
        currentAudioLabel: 'Le Son Parisien FLAC',
        audioLoaded: true,
        audioPlaying: true,
        analysisBlocked: false,
        recording: false,
        recordingSeconds: 0,

        stemModel: 'scnet',
        stemProvider: 'webgpu',
        stemDelaySec: 11,
        stemListen: { drums: false, bass: false, other: false, vocals: false },
        lookahead: false,
        lookaheadTrimMs: 0,

        activePreset: 'drums-bass-burst',
        routes: getDefaultAudioRoutes(),

        onsetWeight: 0.65,
        prominenceTemperature: 4.0,

        atomWiggleEnabled: true,
        instanceTumbleEnabled: true,
        objectTransformEnabled: true,
        objectTransformMode: 'uniform',
        lodScaleEnabled: false,
        beatThreshold: 1.1,
        wiggleEffectScale: 1,
        tumbleEffectScale: 1,
        objectTransformEffectScale: 1,
        assemblyAxisAmplitudeScale: 15,

        audioClipEnabled: false,
        audioClipScale: 1,
        clipObjects: [],

        axisModeEnabled: true,
        axisSource: 'assembly',
        localAxis: 'z',
        hasAssemblyAxes: true,
        axisCycleEnabled: true,
        selectedAxisOrder: 'highest',
        cycleTargets: ['assembly:5', 'assembly:3', 'assembly:2'],
        axisCycleEvery: 1,
        activeCycleTarget: 'assembly:5',

        showHistogramBars: true,
        showWaveformLine: true,
        showRadialVisualizer: true,
        showSidebar: true,
        showSessionInfo: true,
        ...overrides,
    };
}

function emptyBandRecord(): Record<DefaultAudioBandKey, number> {
    return { subBass: 0, bass: 0, lowMids: 0, mids: 0, highMids: 0, treble: 0 };
}

function evaluateRouteSource(source: MockRoute['source'], t: MockAudioTelemetry): number {
    if (source === 'stemDrums') return t.stems.drums;
    if (source === 'stemBass') return t.stems.bass;
    if (source === 'stemOther') return t.stems.other;
    if (source === 'stemVocals') return t.stems.vocals;
    if (source === 'stemKick') return t.events.kick;
    if (source === 'stemSnare') return t.events.snare;
    if (source === 'stemBassNote') return t.events.bassNote;
    if (source === 'beat') return t.beatIntensity;
    if (source === 'amplitude' || source === 'songLoudness') return t.amplitude;
    if (source === 'midsTreble') return (t.bands.mids + t.bands.highMids + t.bands.treble) / 3;
    if (source.startsWith('prom:')) {
        const key = source.slice(5) as DefaultAudioBandKey;
        return t.prominence[key] ?? 0;
    }
    return t.bands[source as DefaultAudioBandKey] ?? 0;
}

export function useMockVotrController(initial?: Partial<MockVotrState>) {
    const [state, setState] = React.useState<MockVotrState>(() => createInitialMockState(initial));
    const [telemetry, setTelemetry] = React.useState<MockAudioTelemetry>(() => ({
        timeSec: 0,
        stems: { drums: 0.72, bass: 0.56, other: 0.42, vocals: 0.34 },
        bands: { subBass: 0.65, bass: 0.78, lowMids: 0.44, mids: 0.52, highMids: 0.38, treble: 0.29 },
        onsets: { subBass: 0.4, bass: 0.75, lowMids: 0.2, mids: 0.3, highMids: 0.25, treble: 0.15 },
        prominence: { subBass: 0.22, bass: 0.34, lowMids: 0.12, mids: 0.16, highMids: 0.1, treble: 0.06 },
        beatIntensity: 0.82,
        amplitude: 0.64,
        events: { kick: 0.8, snare: 0, bassNote: 0, live: true },
        spectrum: Array.from({ length: 40 }, (_, i) => Math.max(0.08, Math.sin(i * 0.25) * 0.35 + 0.45)),
        routeValues: new Map(),
        routeHistory: new Map(),
    }));

    const stateRef = React.useRef(state);
    stateRef.current = state;
    /** The representation before the first mesoscale load, given back at the next PDB or file. An explicit pick clears it. */
    const modeBeforeMesoscale = React.useRef<MockVotrState['representationMode'] | undefined>(undefined);
    const historyRef = React.useRef(new Map<number, number[]>());

    React.useEffect(() => {
        const id = window.setInterval(() => {
            const cur = stateRef.current;
            setTelemetry(prev => {
                const t = prev.timeSec + 0.05;
                if (!cur.audioPlaying) {
                    const decayed = new Map<number, number>();
                    for (const route of cur.routes) {
                        decayed.set(route.id, (prev.routeValues.get(route.id) ?? 0) * 0.78);
                    }
                    return {
                        ...prev,
                        timeSec: t,
                        stems: {
                            drums: prev.stems.drums * 0.75,
                            bass: prev.stems.bass * 0.75,
                            other: prev.stems.other * 0.75,
                            vocals: prev.stems.vocals * 0.75,
                        },
                        bands: {
                            subBass: prev.bands.subBass * 0.75,
                            bass: prev.bands.bass * 0.75,
                            lowMids: prev.bands.lowMids * 0.75,
                            mids: prev.bands.mids * 0.75,
                            highMids: prev.bands.highMids * 0.75,
                            treble: prev.bands.treble * 0.75,
                        },
                        onsets: emptyBandRecord(),
                        prominence: emptyBandRecord(),
                        beatIntensity: prev.beatIntensity * 0.7,
                        amplitude: prev.amplitude * 0.75,
                        events: { kick: 0, snare: 0, bassNote: 0, live: false },
                        spectrum: prev.spectrum.map(v => v * 0.8),
                        routeValues: decayed,
                    };
                }

                // Simulated 120 BPM groove (2 beats / sec)
                const beatPhase = (t * 2) % 1;
                const kick = Math.pow(Math.max(0, 1 - beatPhase * 2.6), 2);
                const snare = Math.pow(Math.max(0, 1 - (((t * 2 + 0.5) % 1) * 3.2)), 2);
                const drums = Math.min(1, kick * 0.92 + snare * 0.55 + 0.08);
                const bass = Math.min(1, 0.35 + 0.52 * Math.pow(Math.sin(t * 3.1) * 0.5 + 0.5, 1.4) + kick * 0.25);
                const other = Math.min(1, 0.25 + 0.45 * (Math.sin(t * 2.2 + 1.1) * 0.5 + 0.5));
                const vocals = Math.min(1, 0.18 + 0.55 * Math.pow(Math.sin(t * 1.3 + 2.4) * 0.5 + 0.5, 2));

                const bands: Record<DefaultAudioBandKey, number> = {
                    subBass: Math.min(1, kick * 0.85 + 0.14),
                    bass,
                    lowMids: Math.min(1, other * 0.7 + snare * 0.25),
                    mids: vocals,
                    highMids: Math.min(1, snare * 0.65 + other * 0.45),
                    treble: Math.min(1, 0.16 + 0.4 * Math.abs(Math.sin(t * 7.4)) + snare * 0.2),
                };

                const onsets: Record<DefaultAudioBandKey, number> = {
                    subBass: kick * 0.8,
                    bass: kick * 0.9,
                    lowMids: snare * 0.5,
                    mids: Math.max(0, Math.sin(t * 4.1)) * 0.45,
                    highMids: snare * 0.85,
                    treble: Math.max(0, Math.sin(t * 9.3)) * 0.4,
                };

                // Softmax-style prominence using cur.onsetWeight & cur.prominenceTemperature
                const rawScores = DefaultAudioBandDefinitions.map(b =>
                    Math.exp((bands[b.key] + cur.onsetWeight * onsets[b.key]) * Math.max(0.5, cur.prominenceTemperature * 0.6))
                );
                const sumScore = rawScores.reduce((acc, v) => acc + v, 0) || 1;
                const prominence = emptyBandRecord();
                DefaultAudioBandDefinitions.forEach((b, idx) => {
                    prominence[b.key] = rawScores[idx] / sumScore;
                });

                const eventsLive = cur.stemModel !== 'off';
                const bassNote = Math.pow(Math.max(0, 1 - (((t * 1) % 1) * 3.4)), 2);
                const events = {
                    kick: eventsLive ? kick : 0,
                    snare: eventsLive ? snare * 0.75 : 0,
                    bassNote: eventsLive ? bassNote : 0,
                    live: eventsLive,
                };

                const spectrum = Array.from({ length: 40 }, (_, i) => {
                    const norm = i / 39;
                    const lowBoost = (1 - norm) * bass * 0.75;
                    const midWave = Math.exp(-Math.pow((norm - 0.45) * 3.4, 2)) * vocals * 0.7;
                    const highSpark = norm * bands.treble * 0.8;
                    const ripple = 0.12 * Math.sin(t * 6.5 + i * 0.45);
                    return Math.max(0.05, Math.min(1, lowBoost + midWave + highSpark + ripple + kick * 0.18));
                });

                const next: MockAudioTelemetry = {
                    timeSec: t,
                    stems: { drums, bass, other, vocals },
                    bands,
                    onsets,
                    prominence,
                    beatIntensity: kick,
                    amplitude: (drums + bass + other + vocals) * 0.25,
                    events,
                    spectrum,
                    routeValues: new Map(),
                    routeHistory: historyRef.current,
                };

                for (const route of cur.routes) {
                    let src = route.enabled ? evaluateRouteSource(route.source, next) : 0;
                    const standInRests = route.standIn && events.live;
                    if (standInRests) src = 0;
                    if (route.threshold > 0) src = src <= route.threshold ? 0 : (src - route.threshold) / (1 - route.threshold);
                    src = applyAudioRouteCurve(route.curve, src);
                    const rawVal = route.enabled && !standInRests ? Math.min(40, route.floor + route.gain * src) : 0;
                    const prevVal = prev.routeValues.get(route.id) ?? 0;
                    const decay = Math.exp(-50 / Math.max(40, route.releaseMs));
                    const val = rawVal >= prevVal ? rawVal : prevVal * decay;
                    next.routeValues.set(route.id, val);
                    const arr = historyRef.current.get(route.id) ?? [];
                    const updated = arr.length >= 64 ? [...arr.slice(1), val] : [...arr, val];
                    historyRef.current.set(route.id, updated);
                }

                return next;
            });

            if (cur.recording) {
                setState(s => s.recording ? { ...s, recordingSeconds: +(s.recordingSeconds + 0.05).toFixed(2) } : s);
            }
        }, 50);
        return () => window.clearInterval(id);
    }, []);

    const patch = React.useCallback((partial: Partial<MockVotrState>) => {
        setState(s => ({ ...s, ...partial }));
    }, []);

    const loadPdb = React.useCallback((id: string) => {
        const raw = id.trim().toLowerCase();
        if (!raw) return;
        const restored = modeBeforeMesoscale.current;
        modeBeforeMesoscale.current = undefined;
        const known = MockCapsidCatalog.find(c => c.id === raw);
        const upper = raw.toUpperCase();
        const name = known?.name ?? 'Viral assembly';
        setState(s => ({
            ...s,
            pdbId: raw,
            mesoscaleId: '',
            structureFileLabel: '',
            representationMode: restored ?? s.representationMode,
            currentStructureLabel: `${upper} | ${name}`,
            entries: [
                ...s.entries.filter(e => e.ref !== `entry-${raw}`),
                { ref: `entry-${raw}`, label: `${upper} · ${name}`, hidden: false },
            ],
        }));
    }, []);

    const loadMesoscale = React.useCallback((id: string) => {
        const item = MockAllMesoscale.find(m => m.id === id);
        if (!item) return;
        setState(s => {
            if (modeBeforeMesoscale.current === undefined) modeBeforeMesoscale.current = s.representationMode;
            return {
                ...s,
                mesoscaleId: item.id,
                structureFileLabel: '',
                representationMode: 'spacefill',
                currentStructureLabel: `${item.label} | Mesoscale virion`,
                entries: [
                    { ref: `${item.id}-mem`, label: 'Membrane envelope', hidden: false, group: { ref: item.id, label: item.label } },
                    { ref: `${item.id}-surf`, label: 'Surface glycoproteins', hidden: false, group: { ref: item.id, label: item.label } },
                    { ref: `${item.id}-int`, label: 'Capsid & genome core', hidden: false, group: { ref: item.id, label: item.label } },
                ],
            };
        });
    }, []);

    const loadStructureFiles = React.useCallback((names: readonly string[]) => {
        const files = names.map(name => name.trim()).filter(Boolean);
        if (files.length === 0) return;
        const restored = modeBeforeMesoscale.current;
        modeBeforeMesoscale.current = undefined;
        setState(s => ({
            ...s,
            mesoscaleId: '',
            structureFileLabel: files.length === 1 ? files[0] : `${files.length} files`,
            representationMode: restored ?? s.representationMode,
            currentStructureLabel: files.join(', '),
            entries: [
                ...s.entries,
                ...files.map(name => ({ ref: `file-${name}`, label: name, hidden: false })),
            ],
        }));
    }, []);

    /** The user's pick: it stays over the next loads, including the one a mesoscale example would have given back. */
    const chooseRepresentation = React.useCallback((mode: MockVotrState['representationMode']) => {
        modeBeforeMesoscale.current = undefined;
        setState(s => ({ ...s, representationMode: mode }));
    }, []);

    const lastRandomId = React.useRef<string | undefined>(undefined);
    const loadRandomModel = React.useCallback((): string => {
        const ids = [...MockCapsidCatalog.map(capsid => capsid.id), 'petworld-sarscov2', 'petworld-hiv'];
        const candidates = ids.length > 1 && lastRandomId.current ? ids.filter(id => id !== lastRandomId.current) : ids;
        const id = candidates[Math.floor(Math.random() * candidates.length)];
        lastRandomId.current = id;
        const meso = MockAllMesoscale.find(item => item.id === id);
        if (meso) {
            loadMesoscale(id);
            return meso.label;
        }
        loadPdb(id);
        return id.toUpperCase();
    }, [loadMesoscale, loadPdb]);

    const setRandomPerSong = React.useCallback((on: boolean) => {
        if (!on) {
            setState(s => ({ ...s, randomPerSong: false, songChangeNote: undefined }));
            return;
        }
        setState(s => ({ ...s, randomPerSong: true, songChangeNote: 'Next model at the next song.' }));
        loadRandomModel();
    }, [loadRandomModel]);

    const applyPreset = React.useCallback((preset: AudioReactivePresetName) => {
        const def = AudioReactivePresetDefinitions.find(p => p.name === preset);
        if (!def) return;
        const routes = limitNarrowedRoutes(getPresetRoutes(def));
        const animation = def.animation;
        setState(s => ({
            ...s,
            activePreset: preset,
            routes: routes as MockRoute[],
            ...(animation.atomWiggleEnabled !== undefined ? { atomWiggleEnabled: animation.atomWiggleEnabled } : {}),
            ...(animation.instanceTumbleEnabled !== undefined ? { instanceTumbleEnabled: animation.instanceTumbleEnabled } : {}),
            ...(animation.objectTransformEnabled !== undefined ? { objectTransformEnabled: animation.objectTransformEnabled } : {}),
            ...(animation.objectTransformMode === 'uniform' || animation.objectTransformMode === 'spectral'
                ? { objectTransformMode: animation.objectTransformMode }
                : {}),
        }));
    }, []);

    const replaceRoutes = React.useCallback((routes: readonly AudioRoute[]) => {
        setState(s => ({ ...s, routes: limitNarrowedRoutes(routes) as MockRoute[] }));
    }, []);

    const applyInspired = React.useCallback((name: string) => {
        const preset = InspiredRoutings.find(p => p.name === name);
        if (!preset) return;
        const routes = limitNarrowedRoutes(preset.routes.map(draft => createAudioRoute(draft)));
        setState(s => ({ ...s, routes: routes as MockRoute[] }));
    }, []);

    const updateRoute = React.useCallback((routeId: number, changes: Partial<MockRoute>) => {
        setState(s => ({
            ...s,
            routes: s.routes.map(r => r.id === routeId ? { ...r, ...changes } : r),
        }));
    }, []);

    const removeRoute = React.useCallback((routeId: number) => {
        setState(s => ({
            ...s,
            routes: s.routes.filter(r => r.id !== routeId),
        }));
    }, []);

    const addRoute = React.useCallback((kind: 'default' | 'wave') => {
        setState(s => ({
            ...s,
            routes: [
                ...s.routes,
                kind === 'wave'
                    ? createAudioRoute({ enabled: true, source: 'stemDrums', mode: 'level', target: 'instanceWave', gain: 6, floor: 0, releaseMs: 280 })
                    : createAudioRoute({ enabled: true, source: 'stemDrums', mode: 'onset', target: 'symAxis', gain: 1, floor: 0, releaseMs: 250 }),
            ],
        }));
    }, []);

    const resetDefaultRoutes = React.useCallback(() => {
        setState(s => ({ ...s, routes: getDefaultAudioRoutes() }));
    }, []);

    const toggleClipObject = React.useCallback((kind: MockClipKind) => {
        setState(s => {
            const exists = s.clipObjects.includes(kind);
            const nextClips = exists ? s.clipObjects.filter(k => k !== kind) : [...s.clipObjects, kind];
            return {
                ...s,
                clipObjects: nextClips,
                audioClipEnabled: nextClips.length > 0 ? true : s.audioClipEnabled,
            };
        });
    }, []);

    const toggleCycleTarget = React.useCallback((target: string) => {
        setState(s => {
            const exists = s.cycleTargets.includes(target);
            if (exists && s.cycleTargets.length <= 2) return s;
            const next = exists ? s.cycleTargets.filter(t => t !== target) : [...s.cycleTargets, target];
            return { ...s, cycleTargets: next, activeCycleTarget: next[0] ?? s.activeCycleTarget };
        });
    }, []);

    const setStemListen = React.useCallback((stem: StemName, on: boolean) => {
        setState(s => ({ ...s, stemListen: { ...s.stemListen, [stem]: on } }));
    }, []);

    const toggleTarget = React.useCallback((target: AudioRouteTarget) => {
        setState(s => {
            const rows = s.routes.filter(r => r.target === target);
            const anyOn = rows.some(r => r.enabled);
            return { ...s, routes: s.routes.map(r => r.target === target ? { ...r, enabled: !anyOn } : r) };
        });
    }, []);

    const loadAudioUrl = React.useCallback((url: string, label?: string) => {
        const preset = MockAudioStreamPresets.find(p => p.url === url);
        const name = label || preset?.label || (url.trim() ? 'Custom URL' : 'No audio');
        setState(s => ({ ...s, audioUrl: url.trim(), currentAudioLabel: name, audioLoaded: !!(url.trim() || label) }));
        if (stateRef.current.randomPerSong) {
            const loaded = loadRandomModel();
            setState(s => ({ ...s, songChangeNote: `${loaded}, on new audio source.` }));
        }
    }, [loadRandomModel]);

    const loadAudioFile = React.useCallback((fileName: string) => {
        setState(s => ({ ...s, audioUrl: '', currentAudioLabel: fileName, audioLoaded: true }));
        if (stateRef.current.randomPerSong) {
            const loaded = loadRandomModel();
            setState(s => ({ ...s, songChangeNote: `${loaded}, on new audio source.` }));
        }
    }, [loadRandomModel]);

    const toggleRecording = React.useCallback(() => {
        setState(s => ({
            ...s,
            recording: !s.recording,
            recordingSeconds: s.recording ? 0 : 0,
        }));
    }, []);

    return {
        state,
        telemetry,
        patch,
        loadPdb,
        loadMesoscale,
        loadStructureFiles,
        chooseRepresentation,
        setRandomPerSong,
        loadAudioUrl,
        loadAudioFile,
        applyPreset,
        applyInspired,
        replaceRoutes,
        updateRoute,
        removeRoute,
        addRoute,
        resetDefaultRoutes,
        toggleClipObject,
        toggleCycleTarget,
        setStemListen,
        toggleTarget,
        toggleRecording,
    };
}

export type MockVotrController = ReturnType<typeof useMockVotrController>;

export {
    AudioRouteCurves,
    AudioRouteTargets,
    DefaultAudioBandDefinitions,
    InspiredRoutings,
    StemModelIds,
    StemModels,
    type AudioRouteCurve,
    type AudioRouteTarget,
};
