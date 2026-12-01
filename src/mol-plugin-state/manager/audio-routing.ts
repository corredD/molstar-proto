/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Audio routing: each route takes one audio source (a stem, a band, the beat) to one visual channel, with its own gain,
 * floor and release. A channel's drive is the sum of the routes that apply to everyone. A route that names one model,
 * entity, instance, or chain is handed to the shader on its own, so that chain can follow it alone.
 */

import type { AudioReactiveFrame, DefaultAudioBandKey } from './audio-reactor';
import type { StemName } from './audio-stems/stem-models';
import type { StemLevels } from './audio-stems/stem-separator';
import { NoTempo, TempoValues } from './audio-tempo';

/**
 * The stem events heard this frame: each kind's strength (0-1, the strongest that fired; 0 on a frame with none), and
 * whether events are arriving (a model that keeps up; stand-in routes rest while they do)
 */
export type StemEventValues = { kick: number, snare: number, bassNote: number, live: boolean };
export const NoStemEvents: Readonly<StemEventValues> = { kick: 0, snare: 0, bassNote: 0, live: false };

export const AudioRouteSources = [
    ['stemDrums', 'Drums (stem)'],
    ['stemBass', 'Bass (stem)'],
    ['stemOther', 'Other (stem)'],
    ['stemVocals', 'Vocals (stem)'],
    ['stemKick', 'Kick (stem events)'],
    ['stemSnare', 'Snare/hats (stem events)'],
    ['stemBassNote', 'Bass notes (stem events)'],
    ['beat', 'Beat'],
    ['amplitude', 'Loudness'],
    ['songLoudness', 'Loudness (vs. the song)'],
    ['subBass', 'Sub-bass'],
    ['bass', 'Bass band'],
    ['lowMids', 'Low-mids'],
    ['mids', 'Mids'],
    ['highMids', 'High-mids'],
    ['treble', 'Treble'],
    ['midsTreble', 'Mids/Treble'],
    ['beatLfo1', 'Beat LFO (1/1)'],
    ['beatLfo2', 'Beat LFO (1/2)'],
    ['beatLfo4', 'Beat LFO (1/4)'],
    ['barPhase', 'Bar phase (4 beats)'],
    ['dominantFrequency', 'Pitch (dominant frequency)'],
    ['songLoudnessSoft', 'Loudness (vs. the song, soft)'],
    ['sectionRise', 'Section (rise)'],
    ['sectionFall', 'Section (fall)'],
    ['onsetFlux', 'Onset (flux)'],
    ['percussive', 'Percussive level'],
    ['harmonic', 'Harmonic level'],
] as const;
export type AudioRouteSource = typeof AudioRouteSources[number][0];

export const AudioRouteTargets = [
    ['symAxis', 'Symmetry axes (beat cycle)'],
    ['instanceRandom', 'Instances: random'],
    ['instanceAxis', 'Instances: along an axis'],
    ['instanceNormal', 'Instances: along the normal'],
    ['instanceWave', 'Instances: position wave'],
    ['wiggle', 'Atoms: wiggle'],
    ['object', 'Whole object'],
    ['motionLoop', 'Motion loop'],
    ['illumination', 'Illumination'],
    ['cameraZoom', 'Camera zoom'],
    ['cameraSpin', 'Camera spin'],
    ['cameraRock', 'Camera rock'],
    ['colorSpectrum', 'Colors: spectrum'],
    ['opacity', 'Opacity (fade)'],
    ['clipPosition', 'Clip object: position'],
    ['clipSize', 'Clip object: size'],
    ['background', 'Background flash'],
    ['cameraStep', 'Camera step (phrases)'],
    ['duck', 'Duck the other routes'],
    ['cameraStepEach', 'Camera step (every rise)'],
    ['colorTheme', 'Colors: theme (on events)'],
] as const;
export type AudioRouteTarget = typeof AudioRouteTargets[number][0];
export type AudioRouteDrives = Record<AudioRouteTarget, number>;

export const AudioRouteCurves = [
    ['linear', 'Linear'],
    ['log', 'Log'],
    ['exp', 'Exp'],
] as const;
export type AudioRouteCurve = typeof AudioRouteCurves[number][0];
const AudioRouteCurveSet = new Set<string>(AudioRouteCurves.map(c => c[0]));

/** how strongly log and exp bend: 0.1 reads 0.29 under log, 0.03 under exp; 0 and 1 stay put */
const CurveBase = 10;
const LogCurveNorm = 1 / Math.log(CurveBase);

/** bends a source value in [0, 1] (and past it, for the bands that exceed 1) */
export function applyAudioRouteCurve(curve: AudioRouteCurve, x: number) {
    if (x <= 0) return 0;
    switch (curve) {
        case 'linear': return x;
        case 'log': return Math.log1p((CurveBase - 1) * x) * LogCurveNorm;
        case 'exp': return (Math.pow(CurveBase, x) - 1) / (CurveBase - 1);
    }
}

export type AudioRoute = {
    id: number,
    enabled: boolean,
    source: AudioRouteSource,
    /** the source's level, or its onsets (how much it just rose, normalized by its running peak) */
    mode: 'level' | 'onset',
    /** how the source is bent before the gain: log lifts the quiet parts, exp keeps only the peaks */
    curve: AudioRouteCurve,
    target: AudioRouteTarget,
    /** the route's value is floor + gain x source, before the release */
    gain: number,
    floor: number,
    /** how long a peak takes to fall back, ms */
    releaseMs: number,
    /** how long the rise takes, ms: the value closes 63 % of the way to its target in this long. 0: immediate (a hit stays instant) */
    attackMs: number,
    /**
     * the Hit threshold, 0-0.95: the source (after Level or Hits, before the curve) at or under it reads 0, above it
     * rescaled to 0-1, (x - t) / (1 - t). 0: no threshold
     */
    threshold: number,
    /** a stand-in: the route acts only while no stem events arrive (no model, or one falling behind) */
    standIn: boolean,
    /**
     * the source this route reads instead of its own while no stem model runs (separation off, or the model not ready);
     * a running model, with or without live events, keeps its own. Absent: its own always
     */
    noStemsSource?: AudioRouteSource,
    /** who this route moves. Only structure-motion targets use it; anything else stays All. */
    affect: AudioAffect,
};

export function getAudioRouteSourceLabel(source: AudioRouteSource) {
    return AudioRouteSources.find(s => s[0] === source)?.[1] ?? source;
}

export function getAudioRouteTargetLabel(target: AudioRouteTarget) {
    return AudioRouteTargets.find(t => t[0] === target)?.[1] ?? target;
}

export function createZeroDrives(): AudioRouteDrives {
    return {
        symAxis: 0, instanceRandom: 0, instanceAxis: 0, instanceNormal: 0, instanceWave: 0, wiggle: 0, object: 0, motionLoop: 0,
        illumination: 0, cameraZoom: 0, cameraSpin: 0, cameraRock: 0, colorSpectrum: 0, opacity: 0, clipPosition: 0, clipSize: 0,
        background: 0, cameraStep: 0, duck: 0, cameraStepEach: 0, colorTheme: 0,
    };
}

/** a Hit threshold held to [0, 0.95] (0 if not a number): at 1, (x - 1) / 0 would make a source over 1 infinite */
export function clampAudioRouteThreshold(t: number) {
    return Number.isFinite(t) ? Math.min(0.95, Math.max(0, t)) : 0;
}

let nextRouteId = 1;
export function createAudioRoute(route: Omit<AudioRoute, 'id' | 'affect' | 'curve' | 'threshold' | 'standIn' | 'attackMs' | 'noStemsSource'> & { noStemsSource?: AudioRouteSource, affect?: AudioAffect, curve?: AudioRouteCurve, threshold?: number, standIn?: boolean, attackMs?: number }): AudioRoute {
    const { affect, curve, threshold, standIn, attackMs, noStemsSource, ...rest } = route;
    const created: AudioRoute = {
        id: nextRouteId++, ...rest, curve: curve ?? 'linear', threshold: clampAudioRouteThreshold(threshold ?? 0), standIn: standIn ?? false, attackMs: attackMs !== undefined && Number.isFinite(attackMs) ? Math.max(0, attackMs) : 0,
        affect: affect ? canonicalAudioAffect(affect) : defaultAudioAffect(),
    };
    if (noStemsSource !== undefined) created.noStemsSource = noStemsSource;
    return created;
}

/**
 * The starting routes: drums and bass explode the capsid along its symmetry axes, the rest of the band wiggles the
 * atoms, the voice lights it. With stem events (a model that keeps up) the kicks and bass notes hit the axes and the
 * drums and bass levels stand in only without them (lane stem-events: on angine.mp3 the axes rest between kicks, 0.25 of
 * the peak against 0.73). With no stem model the drums route reads the flux onset (noStemsSource)
 */
export function getDefaultAudioRoutes(): AudioRoute[] {
    return [
        // the symmetry axes at 6.5 (Ludo's pick, 2026-11-25)
        createAudioRoute({ enabled: true, source: 'stemDrums', mode: 'onset', target: 'symAxis', gain: 6.5, floor: 0, releaseMs: 260, standIn: true, noStemsSource: 'onsetFlux' }),
        createAudioRoute({ enabled: true, source: 'stemBass', mode: 'level', target: 'symAxis', gain: 6.5, floor: 0, releaseMs: 220, standIn: true }),
        createAudioRoute({ enabled: true, source: 'stemOther', mode: 'level', target: 'wiggle', gain: 2, floor: 0.2, releaseMs: 350 }),
        createAudioRoute({ enabled: true, source: 'stemVocals', mode: 'level', target: 'illumination', gain: 0.6, floor: 0, releaseMs: 400 }),
        // the bass notes at 3: at 6.5 they double the hits that miss a kick (9.3 % against 4.4 %, stem-events design)
        createAudioRoute({ enabled: true, source: 'stemKick', mode: 'level', target: 'symAxis', gain: 6.5, floor: 0, releaseMs: 120 }),
        createAudioRoute({ enabled: true, source: 'stemBassNote', mode: 'level', target: 'symAxis', gain: 3, floor: 0, releaseMs: 120 }),
    ];
}

/** the most a channel's drive reaches, whatever the sum of its routes */
const MaxDrive = 40;
/**
 * The duck channel, like a sidechain compressor keyed by the kick: every route not fed by a duck route's own source is
 * scaled by 1 - duck, down to DuckFloor, so a drum hit leaves room for itself (Pack, Sonarworks 2020, sidechain compression: attack under 10 ms,
 * release 20-75 ms or a beat; the duck routes give their own release)
 */
const DuckFloor = 0.1;
/** onsets: the running peak they are normalized by falls back over this long */
const OnsetPeakDecayMs = 3000;
const OnsetPeakFloor = 0.02;
/**
 * 'songLoudness': the loudness read against its running average, as MilkDrop reads its bands (Geiss, preset authoring
 * guide: 1.0 is the average, above 1.3 loud). The raw loudness sits near 0.05 on most tracks, too little for a level
 * route to show; here the average reads 0.5 and twice the average or more reads 1.
 */
const SongAverageMs = 8000;
const SongAverageFloor = 0.005;
/**
 * 'songLoudnessSoft': the same average, read as r / (1 + r) with r the loudness over it: 0.5 at the average, 0.67 at twice
 * it, 0.8 at four times, never clamped (songLoudness clamps at twice the average and sits there 10-82 % of the music)
 *
 * 'sectionRise', 'sectionFall': the loudness over the last SectionShortMs against the last SectionLongMs, (short / long - 1) / SectionSpan:
 * 1 when the music is SectionSpan louder than it has been for a while (a drop), the same for a fall (a breakdown), 0 between
 */
const SectionShortMs = 1500;
const SectionLongMs = 12000;
const SectionSpan = 0.5;
/** the first seconds heard read 0: the long average has no history yet, so the start of the music would read as a drop */
const SectionWarmupMs = 4000;
/**
 * 'dominantFrequency': the loudest FFT bin's frequency on a log scale, PitchMinHz up PitchOctaves octaves (A2 to A7) as 0 to 1.
 * Read linearly it would sit at 0.03-0.07 on a piano line (it is the share of the Nyquist frequency), too little for a hue
 */
const PitchMinHz = 110;
const PitchOctaves = 5;

/** the sources that are events (a hit's strength on its frame, 0 elsewhere): Hits reads them as Level does */
export function isStemEventSource(source: AudioRouteSource) {
    return source === 'stemKick' || source === 'stemSnare' || source === 'stemBassNote';
}

const SourceStems: Partial<Record<AudioRouteSource, StemName>> = {
    stemDrums: 'drums', stemKick: 'drums', stemSnare: 'drums',
    stemBass: 'bass', stemBassNote: 'bass',
    stemOther: 'other',
    stemVocals: 'vocals',
};

/** the stem a route's source belongs to (undefined: a mix source, a band or the beat) */
export function routeSourceStem(source: AudioRouteSource): StemName | undefined {
    return SourceStems[source];
}

/**
 * whether a route's source is heard: with no stem listened to, every route is (the mix is heard); with any, only the routes of
 * the stems on (the mix is muted: its bands, the beat and the loudness are not heard)
 */
export function isRouteHeard(source: AudioRouteSource, listen: Readonly<Record<StemName, boolean>>) {
    if (!listen.drums && !listen.bass && !listen.other && !listen.vocals) return true;
    const stem = SourceStems[source];
    return stem !== undefined && listen[stem];
}

export function getAudioRouteSourceValue(source: AudioRouteSource, frame: AudioReactiveFrame<DefaultAudioBandKey>, stems: StemLevels, events: Readonly<StemEventValues> = NoStemEvents, tempo: Readonly<TempoValues> = NoTempo) {
    const b = frame.frequencyBands;
    switch (source) {
        case 'stemDrums': return stems.drums;
        case 'stemBass': return stems.bass;
        case 'stemOther': return stems.other;
        case 'stemVocals': return stems.vocals;
        case 'stemKick': return events.kick;
        case 'stemSnare': return events.snare;
        case 'stemBassNote': return events.bassNote;
        case 'beat': return frame.beatIntensity;
        case 'amplitude': case 'songLoudness': return frame.amplitude;
        case 'subBass': return b.subBass;
        case 'bass': return b.bass;
        case 'lowMids': return b.lowMids;
        case 'mids': return b.mids;
        case 'highMids': return b.highMids;
        case 'treble': return b.treble;
        case 'midsTreble': return Math.min(2, frame.mix * 0.25 + b.mids * 0.45 + b.highMids * 0.35 + b.treble * 0.25);
        // the tempo's sources read 0 under its confidence gate (audio-tempo.ts)
        case 'beatLfo1': return tempo.lfo1;
        case 'beatLfo2': return tempo.lfo2;
        case 'beatLfo4': return tempo.lfo4;
        case 'barPhase': return tempo.bar;
        case 'dominantFrequency': return frame.dominantFrequency > PitchMinHz ? Math.min(1, Math.log2(frame.dominantFrequency / PitchMinHz) / PitchOctaves) : 0;
        case 'songLoudnessSoft': case 'sectionRise': case 'sectionFall': return frame.amplitude;
        case 'onsetFlux': return frame.onsetFlux;
        case 'percussive': return frame.percussive;
        case 'harmonic': return frame.harmonic;
    }
}

type RouteState = { previous: number, peak: number, songAverage: number, value: number, sectionShort: number, sectionLong: number, sectionHeardMs: number, /** the source read last frame (the route's own, or its noStemsSource) */ source?: AudioRouteSource };

/**
 * Once nothing is heard, a route's value released below this is 0 (Ludo to confirm, TODO 13): a quarter of one 8-bit
 * colour step for illumination and hue, ~0.005 Å of motion. Only then: while sound plays a value is never snapped
 */
export const AudioRestCutoff = 1e-3;

/** Evaluates the routes each frame: each route's value (for its meter) and each channel's drive */
export class AudioRouter {
    private states = new Map<number, RouteState>();
    readonly drives = createZeroDrives();
    /** each route's current value, by id */
    readonly values = new Map<number, number>();
    /** routes narrowed to one part of the structure. Length matches scopeCount; kind and drive are the shader slots. */
    readonly scopes: AudioScopeSlot[] = [];
    readonly scopeKind = new Array<number>(AudioScopeSlotCount).fill(0);
    readonly scopeDrive = new Array<number>(AudioScopeSlotCount).fill(0);
    scopeCount = 0;

    /**
     * One frame of every route. `heard`: whether sound is heard (playing, or the delay line still draining); when not,
     * each route releases to 0 (no floor) with its own release and rests at exactly 0 below AudioRestCutoff. `events`:
     * the stem events heard this frame; while they are live, the stand-in routes release to 0 as if not heard. `listen`: the
     * stems heard on their own while the mix is muted (undefined: the mix is heard); a route whose source is not heard then
     * (a stem off, a band, the beat, the loudness, the tempo's sources) acts on nothing, as when nothing is heard. `tempo`: the
     * tempo tracker's values for the beat LFOs and the bar phase. `stemModel`: a stem model runs (not off, loaded); when not, a route
     * with a noStemsSource reads it (not while stems are listened to: the model runs then)
     */
    update(routes: readonly AudioRoute[], frame: AudioReactiveFrame<DefaultAudioBandKey>, stems: StemLevels, dtMs: number, heard = true, events: Readonly<StemEventValues> = NoStemEvents,
        listen?: Readonly<Record<StemName, boolean>>, tempo: Readonly<TempoValues> = NoTempo, stemModel = true) {
        // a non-finite dt counts as 0: the value follows its target at once, the song average does not step
        if (!Number.isFinite(dtMs)) dtMs = 0;
        for (const t of Object.keys(this.drives) as AudioRouteTarget[]) this.drives[t] = 0;
        this.scopes.length = 0;
        // first every route's value, then the duck they add up to, then each route's share of its channel
        let duckDrive = 0;
        const duckSources = new Set<AudioRouteSource>();
        for (const route of routes) {
            let state = this.states.get(route.id);
            if (!state) this.states.set(route.id, state = { previous: 0, peak: OnsetPeakFloor, songAverage: 0, value: 0, sectionShort: 0, sectionLong: 0, sectionHeardMs: 0 });
            // a non-finite source reads as 0: one NaN frame must not stay in the route's state for good
            const source = !stemModel && listen === undefined && route.noStemsSource !== undefined ? route.noStemsSource : route.source;
            const read = getAudioRouteSourceValue(source, frame, stems, events, tempo);
            const raw = Number.isFinite(read) ? read : 0;
            let input = raw;
            // the source changed (a model came or went): its first value is no rise from the other's last
            if (state.source !== source) {
                if (state.source !== undefined) { state.previous = raw; state.peak = OnsetPeakFloor; state.songAverage = 0; }
                state.source = source;
            }
            if ((source === 'songLoudness' || source === 'songLoudnessSoft') && route.mode === 'level') {
                // the first frame starts the average; after that it follows over SongAverageMs
                state.songAverage = state.songAverage <= 0 ? raw : state.songAverage + (raw - state.songAverage) * (1 - Math.exp(-dtMs / SongAverageMs));
                if (source === 'songLoudness') input = Math.min(1, raw / (2 * Math.max(SongAverageFloor, state.songAverage)));
                else {
                    const r = raw / Math.max(SongAverageFloor, state.songAverage);
                    input = r / (1 + r);
                }
            } else if (source === 'sectionRise' || source === 'sectionFall') {
                // Level or Hits alike. The averages move only while sound is heard: a pause must not read as a drop on resume
                // (only once sound has started and while time passes: a silent lead-in is no history, silence in the song is, and a dt of 0 would divide 0 by 0)
                if (heard && dtMs > 0 && (raw > SongAverageFloor || state.sectionLong > 0)) {
                    state.sectionHeardMs += dtMs;
                    if (state.sectionLong <= 0) state.sectionShort = state.sectionLong = raw;
                    else {
                        // until a window has passed, its average is the mean so far: a first quiet frame must not weigh for 12 s
                        state.sectionShort += (raw - state.sectionShort) * (1 - Math.exp(-dtMs / Math.max(dtMs, Math.min(SectionShortMs, state.sectionHeardMs))));
                        state.sectionLong += (raw - state.sectionLong) * (1 - Math.exp(-dtMs / Math.max(dtMs, Math.min(SectionLongMs, state.sectionHeardMs))));
                    }
                }
                const change = Math.max(-1, Math.min(1, (state.sectionShort / Math.max(SongAverageFloor, state.sectionLong) - 1) / SectionSpan));
                input = state.sectionHeardMs < SectionWarmupMs ? 0 : Math.max(0, source === 'sectionRise' ? change : -change);
            } else if (route.mode === 'onset' && !isStemEventSource(source)) {
                // an event is a hit already: normalizing it by a running peak would erase its strength
                const rise = Math.max(0, raw - state.previous);
                state.peak = Math.max(rise, OnsetPeakFloor, state.peak * Math.exp(-dtMs / OnsetPeakDecayMs));
                input = Math.min(1, rise / state.peak);
            }
            state.previous = raw;
            // a route not on a section source keeps no section history: switching back to one starts again
            if (source !== 'sectionRise' && source !== 'sectionFall') state.sectionShort = state.sectionLong = state.sectionHeardMs = 0;
            const t = route.threshold;
            if (t > 0) input = input <= t ? 0 : (input - t) / (1 - t);
            input = applyAudioRouteCurve(route.curve, input);
            // the floor holds only while sound is heard; a stand-in rests while stem events arrive
            const active = route.enabled && heard && !(route.standIn && events.live) && (listen === undefined || isRouteHeard(source, listen));
            const target = active ? Math.max(0, route.floor + route.gain * input) : 0;
            // exponential rise over attackMs (0, or no time passed: immediate), exponential release
            if (target >= state.value) state.value = route.attackMs > 0 && dtMs > 0 ? state.value + (target - state.value) * (1 - Math.exp(-dtMs / route.attackMs)) : target;
            else state.value = route.releaseMs <= 0 || dtMs <= 0 ? target : state.value + (target - state.value) * (1 - Math.exp(-dtMs / route.releaseMs));
            // a route that acts on nothing (not heard, muted, a stand-in while events are live, a source not listened to) rests at exactly 0
            if (!active && state.value < AudioRestCutoff) state.value = 0;
            this.values.set(route.id, state.value);
            if (route.enabled && route.target === 'duck') {
                duckDrive += state.value;
                duckSources.add(source);
            }
        }
        const duck = Math.max(DuckFloor, 1 - Math.min(1, duckDrive));
        for (const route of routes) {
            if (!route.enabled) continue;
            const value = this.values.get(route.id) ?? 0;
            // the key itself is never ducked: a kick ducking the rest still hits at full strength; nor the event targets, whose edge a ducked drive could miss
            const scaled = route.target === 'duck' || route.target === 'motionLoop' || route.target === 'cameraStep' || route.target === 'cameraStepEach' || route.target === 'colorTheme' || duckSources.has(this.states.get(route.id)?.source ?? route.source) ? value : value * duck;
            if (route.affect && route.affect.level !== 'all' && routeHasScope(route.target)) {
                // a narrowed route never falls into the global drive: with the slots full it adds nothing (D3)
                if (this.scopes.length < AudioScopeSlotCount) {
                    this.scopes.push({ kind: AudioScopeKinds[route.target], drive: Math.min(MaxDrive, scaled), affect: route.affect });
                }
            } else {
                this.drives[route.target] += scaled;
            }
        }
        for (const t of Object.keys(this.drives) as AudioRouteTarget[]) this.drives[t] = Math.min(MaxDrive, this.drives[t]);
        this.scopeCount = this.scopes.length;
        for (let i = 0; i < AudioScopeSlotCount; i++) {
            const slot = this.scopes[i];
            this.scopeKind[i] = slot ? slot.kind : 0;
            this.scopeDrive[i] = slot ? slot.drive : 0;
        }
        // forget removed routes
        if (this.states.size > routes.length) {
            const ids = new Set(routes.map(r => r.id));
            for (const id of this.states.keys()) {
                if (!ids.has(id)) {
                    this.states.delete(id);
                    this.values.delete(id);
                }
            }
        }
        return this.drives;
    }

    /**
     * The section sources start again (their averages are of what came before: a new song, a seek, a stop): the next 4 s
     * heard read 0, so a loud start after a quiet end is not a drop
     */
    restartSections() {
        for (const state of this.states.values()) state.sectionShort = state.sectionLong = state.sectionHeardMs = 0;
    }

    reset() {
        this.states.clear();
        this.values.clear();
        this.scopes.length = 0;
        this.scopeCount = 0;
        this.scopeKind.fill(0);
        this.scopeDrive.fill(0);
        for (const t of Object.keys(this.drives) as AudioRouteTarget[]) this.drives[t] = 0;
    }
}

/** shader slot ids for a route that can be limited to one part of the structure */
export const AudioScopeSlotCount = 8;
export const AudioScopeKinds = {
    symAxis: 1,
    instanceRandom: 2,
    instanceAxis: 3,
    instanceNormal: 4,
    instanceWave: 5,
    wiggle: 6,
    object: 7,
    illumination: 8,
    colorSpectrum: 9,
} as const;
export type AudioScopeTarget = keyof typeof AudioScopeKinds;
export type AudioScopeSlot = { kind: number, drive: number, affect: AudioAffect };

/** How many routes are narrowed (enabled or not): the shader slots taken */
export function narrowedRouteCount(routes: readonly AudioRoute[]): number {
    let n = 0;
    for (const r of routes) if (routeHasScope(r.target) && r.affect.level !== 'all') n++;
    return n;
}

/** Whether a route may take a shader slot: it is narrowed already, or fewer than AudioScopeSlotCount routes are (D3) */
export function canNarrowRoute(routes: readonly AudioRoute[], routeId: number): boolean {
    let narrowed = 0;
    for (const r of routes) {
        if (!routeHasScope(r.target)) {
            // a channel with no Who is never refused
            if (r.id === routeId) return true;
            continue;
        }
        if (r.affect.level === 'all') continue;
        if (r.id === routeId) return true;
        narrowed++;
    }
    return narrowed < AudioScopeSlotCount;
}

/**
 * The routes with at most AudioScopeSlotCount narrowed (enabled or not, as canNarrowRoute counts): the narrowed routes
 * past the 8th in array order are widened to All. The same array if none is
 */
export function limitNarrowedRoutes(routes: readonly AudioRoute[]): readonly AudioRoute[] {
    let narrowed = 0, changed = false;
    const out = routes.map(r => {
        if (!routeHasScope(r.target) || r.affect.level === 'all' || ++narrowed <= AudioScopeSlotCount) return r;
        changed = true;
        return { ...r, affect: defaultAudioAffect() };
    });
    return changed ? out : routes;
}

export function routeHasScope(target: AudioRouteTarget): target is AudioScopeTarget {
    return Object.prototype.hasOwnProperty.call(AudioScopeKinds, target);
}

/** How far the route's menu goes. Atom wiggle can name one atom; the other structure channels stop at a chain. */
export function maxScopeLevel(target: AudioRouteTarget): AudioAffectLevel {
    // per vertex, so down to one atom: the wiggle, the glow, the hue
    if (target === 'wiggle' || target === 'illumination' || target === 'colorSpectrum') return 'atom';
    if (routeHasScope(target)) return 'chain';
    return 'all';
}

/** Who the structure motion follows, coarse to fine. Camera, clipping, colour and light stay on the whole view. */
export const AudioAffectLevels = [
    ['all', 'All models'],
    ['model', 'One model'],
    ['entity', 'One entity'],
    ['instance', 'One instance'],
    ['chain', 'One chain'],
    ['residue', 'One residue'],
    ['atom', 'One atom'],
] as const;
export type AudioAffectLevel = typeof AudioAffectLevels[number][0];

export type AudioAffect = {
    level: AudioAffectLevel,
    /** hierarchy model ref, filled when the model is in the scene */
    modelRef?: string,
    entryId?: string,
    modelNum?: number,
    entityId?: string,
    /** assembly operator name; which copy */
    operatorName?: string,
    asymId?: string,
    /** auth seq id */
    seqId?: number,
    insCode?: string,
    atomId?: string,
    altId?: string,
};

export function defaultAudioAffect(): AudioAffect {
    return { level: 'all' };
}

/** a route as stored: no runtime id */
export type AudioRouteDraft = Omit<AudioRoute, 'id'>;

export type AudioRoutingPreset = {
    version: 1,
    name: string,
    /** each with its own affect */
    routes: AudioRouteDraft[],
    /** files from before the per-route affect: the one affect every route took; read, not written */
    affect?: AudioAffect,
};

const AudioRoutingStorageKey = 'vor.audioRouting.v1';
const MaxStoredAudioRoutingPresets = 50;

const AudioRouteSourceSet = new Set<string>(AudioRouteSources.map(s => s[0]));
const AudioRouteTargetSet = new Set<string>(AudioRouteTargets.map(t => t[0]));
const AudioAffectLevelSet = new Set<string>(AudioAffectLevels.map(l => l[0]));

export function canonicalAudioAffect(affect: AudioAffect): AudioAffect {
    const out: AudioAffect = { level: affect.level };
    if (affect.modelRef) out.modelRef = affect.modelRef;
    if (affect.entryId) out.entryId = affect.entryId;
    if (affect.modelNum !== undefined) out.modelNum = affect.modelNum;
    if (affect.entityId) out.entityId = affect.entityId;
    if (affect.operatorName) out.operatorName = affect.operatorName;
    if (affect.asymId) out.asymId = affect.asymId;
    if (affect.seqId !== undefined) out.seqId = affect.seqId;
    if (affect.insCode) out.insCode = affect.insCode;
    if (affect.atomId) out.atomId = affect.atomId;
    if (affect.altId) out.altId = affect.altId;
    return out;
}

export function sameAudioAffect(a: AudioAffect, b: AudioAffect) {
    const x = canonicalAudioAffect(a);
    const y = canonicalAudioAffect(b);
    return (Object.keys(x) as (keyof AudioAffect)[]).length === (Object.keys(y) as (keyof AudioAffect)[]).length
        && (Object.keys(x) as (keyof AudioAffect)[]).every(k => x[k] === y[k]);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number) {
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function draftFromUnknown(value: unknown, fallback?: AudioAffect): AudioRouteDraft | undefined {
    if (!value || typeof value !== 'object') return;
    const v = value as Partial<AudioRouteDraft>;
    if (typeof v.source !== 'string' || !AudioRouteSourceSet.has(v.source)) return;
    // `order` was this target's name before the motion loop (PR #91): saved files keep loading
    const target = (v.target as string) === 'order' ? 'motionLoop' : v.target;
    if (typeof target !== 'string' || !AudioRouteTargetSet.has(target)) return;
    if (v.mode !== 'level' && v.mode !== 'onset') return;
    const own = (v as { affect?: unknown }).affect;
    let affect = own !== undefined ? affectFromUnknown(own) : (fallback ?? defaultAudioAffect());
    if (!routeHasScope(target)) affect = defaultAudioAffect();
    return {
        enabled: v.enabled !== false,
        source: v.source,
        mode: v.mode,
        curve: typeof v.curve === 'string' && AudioRouteCurveSet.has(v.curve) ? v.curve as AudioRouteCurve : 'linear',
        target,
        gain: clampNumber(v.gain, 0, 40, 1),
        floor: clampNumber(v.floor, 0, 40, 0),
        releaseMs: clampNumber(v.releaseMs, 0, 10000, 250),
        attackMs: clampNumber(v.attackMs, 0, 10000, 0),
        threshold: clampNumber(v.threshold, 0, 0.95, 0),
        standIn: v.standIn === true,
        affect,
        ...(typeof v.noStemsSource === 'string' && AudioRouteSourceSet.has(v.noStemsSource) ? { noStemsSource: v.noStemsSource } : {}),
    };
}

function affectFromUnknown(value: unknown): AudioAffect {
    if (!value || typeof value !== 'object') return defaultAudioAffect();
    const v = value as Partial<AudioAffect>;
    if (typeof v.level !== 'string' || !AudioAffectLevelSet.has(v.level)) return defaultAudioAffect();
    const affect: AudioAffect = { level: v.level as AudioAffectLevel };
    if (typeof v.modelRef === 'string' && v.modelRef) affect.modelRef = v.modelRef;
    if (typeof v.entryId === 'string' && v.entryId) affect.entryId = v.entryId;
    if (typeof v.modelNum === 'number' && Number.isFinite(v.modelNum)) affect.modelNum = v.modelNum;
    if (typeof v.entityId === 'string' && v.entityId) affect.entityId = v.entityId;
    if (typeof v.operatorName === 'string' && v.operatorName) affect.operatorName = v.operatorName;
    if (typeof v.asymId === 'string' && v.asymId) affect.asymId = v.asymId;
    if (typeof v.seqId === 'number' && Number.isFinite(v.seqId)) affect.seqId = v.seqId;
    if (typeof v.insCode === 'string' && v.insCode) affect.insCode = v.insCode;
    if (typeof v.atomId === 'string' && v.atomId) affect.atomId = v.atomId;
    if (typeof v.altId === 'string' && v.altId) affect.altId = v.altId;
    return affect;
}

/** One preset, or a library file `{ presets: [...] }` / a bare array. Unknown routes are dropped. */
export function parseAudioRouting(text: string): AudioRoutingPreset[] | undefined {
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        return;
    }
    const list = Array.isArray(data) ? data
        : data && typeof data === 'object' && Array.isArray((data as { presets?: unknown }).presets) ? (data as { presets: unknown[] }).presets
            : [data];
    const presets: AudioRoutingPreset[] = [];
    for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const record = item as Partial<AudioRoutingPreset> & { routes?: unknown };
        const fallback = affectFromUnknown(record.affect);
        const routes = Array.isArray(record.routes) ? record.routes.map(item => draftFromUnknown(item, fallback)).filter((d): d is AudioRouteDraft => !!d) : [];
        if (!routes.length) continue;
        const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim().slice(0, 80) : 'Routing';
        presets.push({ version: 1, name, routes });
    }
    return presets.length ? presets : undefined;
}

export function serializeAudioRouting(presets: readonly AudioRoutingPreset[]) {
    return JSON.stringify({ version: 1, presets }, null, 2);
}

export function routesFromDrafts(routes: readonly AudioRouteDraft[]) {
    return routes.map(route => createAudioRoute(route));
}

/** Drop the runtime id. Loading assigns a fresh one. */
export function draftsFromRoutes(routes: readonly AudioRoute[]): AudioRouteDraft[] {
    return routes.map(({ enabled, source, mode, curve, target, gain, floor, releaseMs, attackMs, threshold, standIn, noStemsSource, affect }) => ({
        enabled, source, mode, curve, target, gain, floor, releaseMs, attackMs, threshold, standIn, affect: canonicalAudioAffect(affect),
        ...(noStemsSource !== undefined ? { noStemsSource } : {}),
    }));
}

function storage(): Storage | undefined {
    try {
        return typeof localStorage === 'undefined' ? undefined : localStorage;
    } catch {
        return undefined;
    }
}

export function loadStoredAudioRouting(): AudioRoutingPreset[] {
    const raw = storage()?.getItem(AudioRoutingStorageKey);
    if (!raw) return [];
    return parseAudioRouting(raw) ?? [];
}

export function storeAudioRouting(presets: readonly AudioRoutingPreset[]) {
    const kept = presets.slice(0, MaxStoredAudioRoutingPresets);
    try {
        // private mode and a full store throw; the caller still keeps the list in memory
        storage()?.setItem(AudioRoutingStorageKey, serializeAudioRouting(kept));
    } catch {
        // ignored
    }
    return kept;
}
