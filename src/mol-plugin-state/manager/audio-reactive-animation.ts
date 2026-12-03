/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { BehaviorSubject } from 'rxjs';
import { StemModelId, StemModels, StemName, StemNames } from './audio-stems/stem-models';
import { AudioAffect, AudioAffectLevel, AudioRoute, AudioRouteDrives, AudioRouter, AudioScopeSlot, canNarrowRoute, canonicalAudioAffect, clampAudioRouteThreshold, createZeroDrives, defaultAudioAffect, getDefaultAudioRoutes, limitNarrowedRoutes, maxScopeLevel, sameAudioAffect, StemEventValues } from './audio-routing';
import { audioAffectFromLoci, clampAffectToLevel, resolveAudioAffect, specializeAudioAffect } from '../helpers/audio-affect';
import { StructureElement } from '../../mol-model/structure';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import type { OrderBasis } from '../../mol-gl/renderer';
import type { ShapeTargets } from '../../mol-gl/shape-target-texture';
import { DefaultMotionLoop, MotionLoopClock, MotionLoopSettings } from '../../mol-geo/geometry/motion-loop';
import { StemPlayer } from './audio-stems/stem-player';
import { NoTempo, TempoTracker, TempoValues } from './audio-tempo';
import { StemLevels, StemSeparator, StemSeparatorOptions, StemSeparatorStatus } from './audio-stems/stem-separator';
import { ParamDefinition as PD } from '../../mol-util/param-definition';
import { PluginContext } from '../../mol-plugin/context';
import {
    AudioReactiveFrame,
    AudioReactor,
    createEmptyAudioReactiveFrame,
    DefaultAudioBandDefinitions,
    DefaultAudioBandKey,
    DefaultAudioReactorParams,
    getAudioReactorAnalyserFftSize,
    getAudioReactorInputSampleCount,
} from './audio-reactor';
import { AudioReactiveAssemblyAxisOrder, AudioReactiveAssemblyAxisOrderOptions } from '../helpers/assembly-symmetry-axis';
import { AudioOutputClock, AudioPresentedFrame, webAudioOutputClock } from './audio-presented-frame';

const AudioReactorFftSizeOptions = [
    [256, '256'],
    [512, '512'],
    [1024, '1024'],
    [2048, '2048'],
    [4096, '4096'],
] as const;

const AudioReactorSampleRateOptions = [
    [0, 'Context'],
    [11025, '11025 Hz'],
    [22050, '22050 Hz'],
    [24000, '24000 Hz'],
    [32000, '32000 Hz'],
    [44100, '44100 Hz'],
] as const;

export const AudioReactiveAnimationManagerParams = {
    lodScaleEnabled: PD.Boolean(false, { category: 'Effect', description: 'Scale all motion amplitudes based on camera distance so motion stays visible when zoomed out.' }),
    wiggleEffectScale: PD.Numeric(1, { min: 0, max: 16, step: 0.05 }, { category: 'Effect', description: 'Global multiplier applied to reactive values when driving wiggle.' }),
    tumbleEffectScale: PD.Numeric(1, { min: 0, max: 200, step: 0.05 }, { category: 'Effect', description: 'Global multiplier applied to reactive values when driving tumble.' }),
    objectTransformEffectScale: PD.Numeric(1, { min: 0, max: 32, step: 0.05 }, { category: 'Effect', description: 'Global multiplier applied to reactive values when driving whole-object transform.' }),
    assemblyAxisOrder: PD.Select<AudioReactiveAssemblyAxisOrder>('highest', AudioReactiveAssemblyAxisOrderOptions, { category: 'Effect', description: 'Preferred assembly symmetry axis order when using assembly-based tumble translation.' }),
    assemblyAxisAmplitudeScale: PD.Numeric(1, { min: 0, max: 200, step: 0.05 }, { category: 'Effect', description: 'Extra distance multiplier applied only to assembly-axis tumble translation.' }),
    fftSize: PD.Select(DefaultAudioReactorParams.fftSize, AudioReactorFftSizeOptions, { category: 'Analysis', description: 'FFT size used for the audio analysis window.' }),
    analysisSampleRate: PD.Select(DefaultAudioReactorParams.analysisSampleRate, AudioReactorSampleRateOptions, { category: 'Analysis', label: 'Sample Rate', description: 'Optional analysis resampling rate. Context uses the audio context sample rate.' }),
    bandNormalizationGain: PD.Numeric(DefaultAudioReactorParams.bandNormalizationGain, { min: 0.5, max: 32, step: 0.1 }, { category: 'Analysis', description: 'Gain applied before band values are normalized to 0–1.' }),
    amplitudeAttackMs: PD.Numeric(DefaultAudioReactorParams.amplitudeAttackMs, { min: 0, max: 1000, step: 1 }, { category: 'Smoothing' }),
    amplitudeReleaseMs: PD.Numeric(DefaultAudioReactorParams.amplitudeReleaseMs, { min: 0, max: 2000, step: 1 }, { category: 'Smoothing' }),
    bandAttackMs: PD.Numeric(DefaultAudioReactorParams.bandAttackMs, { min: 0, max: 1000, step: 1 }, { category: 'Smoothing' }),
    bandReleaseMs: PD.Numeric(DefaultAudioReactorParams.bandReleaseMs, { min: 0, max: 2000, step: 1 }, { category: 'Smoothing' }),
    beatAttackMs: PD.Numeric(DefaultAudioReactorParams.beatAttackMs, { min: 0, max: 500, step: 1 }, { category: 'Smoothing' }),
    beatReleaseMs: PD.Numeric(DefaultAudioReactorParams.beatReleaseMs, { min: 0, max: 2000, step: 1 }, { category: 'Smoothing' }),
    dominantFrequencyAttackMs: PD.Numeric(DefaultAudioReactorParams.dominantFrequencyAttackMs, { min: 0, max: 1000, step: 1 }, { category: 'Smoothing' }),
    dominantFrequencyReleaseMs: PD.Numeric(DefaultAudioReactorParams.dominantFrequencyReleaseMs, { min: 0, max: 2000, step: 1 }, { category: 'Smoothing' }),
    beatThreshold: PD.Numeric(DefaultAudioReactorParams.beatThreshold, { min: 0.5, max: 4, step: 0.01 }, { category: 'Beat Detection', description: 'Energy threshold above the running spectral flux baseline.' }),
    beatSensitivity: PD.Numeric(DefaultAudioReactorParams.beatSensitivity, { min: 0.1, max: 32, step: 0.1 }, { category: 'Beat Detection', description: 'Scales beat onset strength after thresholding.' }),
    beatBaselineMs: PD.Numeric(DefaultAudioReactorParams.beatBaselineMs, { min: 10, max: 2000, step: 1 }, { category: 'Beat Detection', description: 'Averaging window used for the onset baseline.' }),
    onsetHalfLifeMs: PD.Numeric(DefaultAudioReactorParams.onsetHalfLifeMs, { min: 0, max: 2000, step: 1 }, { category: 'Prominence', description: 'How long a band keeps credit for a sudden jump in level. Shorter tracks fast rhythms, longer holds the spike.' }),
    onsetWeight: PD.Numeric(DefaultAudioReactorParams.onsetWeight, { min: 0, max: 16, step: 0.1 }, { category: 'Prominence', description: 'How much a sudden jump counts against a steady level. Raise it so a quiet transient can out-rank a loud sustained band.' }),
    temperature: PD.Numeric(DefaultAudioReactorParams.temperature, { min: 0, max: 40, step: 0.5 }, { category: 'Prominence', description: 'Sharpness of the prominence distribution. High values let the loudest band claim almost all the weight.' }),
    activityThreshold: PD.Numeric(DefaultAudioReactorParams.activityThreshold, { min: 0, max: 1, step: 0.005 }, { category: 'Prominence', description: 'Bands quieter than this are treated as silent and excluded, so the rest share the full weight.' }),
    stemModel: PD.Select<'off' | StemModelId>('off', [['off', 'Off'], ...Object.values(StemModels).map(m => [m.id, m.label] as [StemModelId, string])], { category: 'Stems', label: 'Separation', description: 'Split the audio into drums, bass, other and vocals with a model run in the browser (WebGPU). The audio is delayed so the stems line up with what is heard.' }),
    stemExecutionProvider: PD.Select<'webgpu' | 'wasm'>('webgpu', [['webgpu', 'WebGPU'], ['wasm', 'CPU (WASM)']], { category: 'Stems', label: 'Run On', hideIf: p => p.stemModel === 'off' }),
    stemDelaySeconds: PD.Numeric(0, { min: 0, max: 25, step: 0.5 }, { category: 'Sync', label: 'Audio Delay', hideIf: p => p.stemModel === 'off' && !p.lookahead, description: 'How late the audio is heard, seconds; 0 uses the default (the model\'s, else 0.25 s with lookahead). With a model it must cover the model\'s latency, or the stems fall back to the band analysis.' }),
    lookahead: PD.Boolean(false, { category: 'Sync', description: 'Analyse the audio ahead of what is heard by the analysis\'s own lag (half its window and the band attack), so a hit moves the visuals on the frame it is heard. The audio is delayed (Audio Delay) to make room.' }),
    lookaheadTrimMs: PD.Numeric(0, { min: -50, max: 100, step: 1 }, { category: 'Sync', label: 'Lead Trim', hideIf: p => !p.lookahead, description: 'Milliseconds added to the lookahead: more moves the visuals earlier, less later.' }),
    /** a measuring override (clicksync --stem-lead): null, the stem model's timelineLeadSeconds */
    stemTimelineLeadMs: PD.Value<number | null>(null, { isHidden: true, category: 'Sync', description: 'How far the stem timeline runs ahead of the bands, ms; null: the model\'s.' }),
} as const;
export type AudioReactiveAnimationManagerParams = typeof AudioReactiveAnimationManagerParams
export type AudioReactiveAnimationManagerValues = PD.Values<AudioReactiveAnimationManagerParams>;

export type AudioReactiveVisualizationFrame = {
    waveform: Float32Array<ArrayBuffer>,
    spectrum: Float32Array<ArrayBuffer>,
};

/**
 * The manager's status, emitted at most every 32 ms while audio plays (and at once on a user action or a change of
 * `heardPlaying` or `heardInMs`).
 * `frame`, `visualization`, `stems`, `drives` and `routeValues` are what is heard now (the presented frame): the SAME
 * objects in every emission, rewritten in place each tick. Read them when the emission comes; do not keep them to
 * compare with a later emission (they will have changed) and do not mutate them (every reader shares them). Copy what
 * must outlive the emission.
 */
export type AudioReactiveStatus = {
    sourceLabel?: string,
    loaded: boolean,
    /** whether the audio element plays now: for the transport (play / pause button) */
    playing: boolean,
    /**
     * whether sound was heard when what is heard now was analysed (playing, or the stem delay line still draining after
     * a pause or the end of the file; output latency late, as `frame`): for what reads the presented frame as sound (beat
     * cycle, song detection), so a resume does not read the silence still being heard as playing
     */
    heardPlaying: boolean,
    analysisBlocked: boolean,
    /**
     * whether the stem player has muted the mix as of what is heard now (output latency late, as `frame`): a stem is listened to and
     * its first chunk is heard. Until then the mix is what is heard, whichever speakers are on: for what draws what is heard
     */
    mixMuted: boolean,
    sampleRate?: number,
    /** the audio analysis as heard now; the same object every emission (see above) */
    frame: Readonly<AudioReactiveFrame<DefaultAudioBandKey>>,
    /** the visualizer's waveform and spectrum as heard now; the same object and arrays every emission */
    visualization: Readonly<AudioReactiveVisualizationFrame>,
    /** each stem's level (0-1): from the separation model where it runs and keeps up, else from the bands; the same object every emission */
    stems: Readonly<StemLevels>,
    /**
     * how long until the music is heard, ms, rounded up to 100 ms steps (so 0 means heard): while the element plays and the
     * delay line still hands over the silence it was primed with (the first play, a new source, a seek, a play after the
     * line drained; held while the element buffers), else 0 (heard, no delay, paused, stopped). Emitted at once when it
     * changes, so at most every 100 ms. In context time: the speakers are the output latency later
     */
    heardInMs: number,
    /** whether `stems` came from the separation model this frame */
    stemsSeparated: boolean,
    stemStatus: StemSeparatorStatus,
    /** the tempo of the beat pulses as analysed now (a little ahead of what is heard by the output latency); the same object every emission */
    tempo: Readonly<TempoValues>,
    /** each visual channel's drive as heard now (the sum of its routes); the same object every emission */
    drives: Readonly<AudioRouteDrives>,
    /** each route's value as heard now, by route id; the same Map every emission */
    routeValues: ReadonlyMap<number, number>,
    error?: string,
};

const ZeroStems: StemLevels = { drums: 0, bass: 0, other: 0, vocals: 0 };

/** stand-ins for the stems from the band analysis, when no model separates them */
/** the kick's onset (sub-bass, bass) or a detected beat: what stands in for the drums with no separation */
function getBandDrumsOnset(frame: AudioReactiveFrame<DefaultAudioBandKey>) {
    return Math.max(frame.bandOnsets.subBass, frame.bandOnsets.bass, frame.beatIntensity);
}

/** the band onsets span a few hundredths to a few tenths by track: normalized by their running peak */
const BandDrumsPeakDecayMs = 3000;
const BandDrumsPeakFloor = 0.05;

function getBandStems(frame: AudioReactiveFrame<DefaultAudioBandKey>, drums: number): StemLevels {
    const b = frame.frequencyBands;
    return {
        drums,
        bass: Math.max(b.subBass, b.bass),
        other: (b.lowMids + b.highMids + b.treble) / 3,
        vocals: b.mids,
    };
}

/** the audio delay with lookahead on and no stem model (the slider at 0), seconds: the lead and a margin */
export const LookaheadDelaySeconds = 0.25;

/**
 * How far the stem timeline runs ahead of the band analysis, seconds (lookahead samples the stems this much less
 * ahead): the model's timelineLeadSeconds, or the hidden stemTimelineLeadMs override; 0 with no model
 */
export function getStemTimelineLeadSeconds(params: AudioReactiveAnimationManagerValues) {
    if (params.stemTimelineLeadMs !== null) return params.stemTimelineLeadMs / 1000;
    return params.stemModel === 'off' ? 0 : StemModels[params.stemModel].timelineLeadSeconds;
}

/** how late the audio is heard, seconds: a stem model's delay (the slider, or the model's default), else with lookahead the slider or LookaheadDelaySeconds, else 0 */
export function getAudioDelaySeconds(params: AudioReactiveAnimationManagerValues) {
    if (params.stemModel !== 'off') return params.stemDelaySeconds > 0 ? params.stemDelaySeconds : StemModels[params.stemModel].delaySeconds;
    if (params.lookahead) return params.stemDelaySeconds > 0 ? params.stemDelaySeconds : LookaheadDelaySeconds;
    return 0;
}

/**
 * How far the analysis runs ahead of what is heard, seconds (lookahead on; else 0): the reactor's lag behind a hit,
 * half its input window and the band attack, plus the trim; within [0, the audio delay]
 */
export function getAnalysisLeadSeconds(params: AudioReactiveAnimationManagerValues, sampleRate: number) {
    if (!params.lookahead) return 0;
    const window = getAudioReactorInputSampleCount(params, sampleRate) / sampleRate;
    const lead = window / 2 + (params.bandAttackMs + params.lookaheadTrimMs) / 1000;
    return Math.min(getAudioDelaySeconds(params), Math.max(0, lead));
}

export type { StemName, StemLevels };

const AudioReactiveWaveformSampleCount = 96;
const AudioReactiveSpectrumSampleCount = 56;
const EmptyAudioReactiveFrame = createEmptyAudioReactiveFrame(DefaultAudioBandDefinitions);
const EmptyAudioReactiveVisualization = createAudioReactiveVisualizationFrame();
const InitialAudioReactiveStatus: AudioReactiveStatus = {
    loaded: false,
    playing: false,
    heardPlaying: false,
    analysisBlocked: false,
    mixMuted: false,
    heardInMs: 0,
    frame: EmptyAudioReactiveFrame,
    visualization: EmptyAudioReactiveVisualization,
    stems: ZeroStems,
    stemsSeparated: false,
    stemStatus: { state: 'off' },
    tempo: NoTempo,
    drives: createZeroDrives(),
    routeValues: new Map(),
};

function getAudioContextCtor(): (new() => AudioContext) | undefined {
    const ctx = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext };
    return ctx.AudioContext ?? ctx.webkitAudioContext;
}

/** what the manager takes from the browser: the audio context and the clock of what is heard (tests inject fakes) */
export type AudioReactivePorts = {
    /** a new audio context, made on the first load or play */
    createContext(): AudioContext,
    /** the clock the presented frame is read with, for a context */
    outputClock(ctx: AudioContext): AudioOutputClock,
};

export const DefaultAudioReactivePorts: AudioReactivePorts = {
    createContext() {
        const AudioContextCtor = getAudioContextCtor();
        if (!AudioContextCtor) throw new Error('Web Audio API is not available in this browser.');
        return new AudioContextCtor();
    },
    outputClock: webAudioOutputClock,
};

function areFramesClose(a: AudioReactiveFrame<DefaultAudioBandKey>, b: AudioReactiveFrame<DefaultAudioBandKey>, epsilon = 1e-3) {
    if (Math.abs(a.amplitude - b.amplitude) > epsilon) return false;
    if (Math.abs(a.peakAmplitude - b.peakAmplitude) > epsilon) return false;
    if (Math.abs(a.beatIntensity - b.beatIntensity) > epsilon) return false;
    if (Math.abs(a.dominantFrequency - b.dominantFrequency) > 0.5) return false;
    if (Math.abs(a.mix - b.mix) > epsilon) return false;
    if (Math.abs(a.onsetFlux - b.onsetFlux) > epsilon) return false;
    if (Math.abs(a.percussive - b.percussive) > epsilon) return false;
    if (Math.abs(a.harmonic - b.harmonic) > epsilon) return false;
    for (const band of DefaultAudioBandDefinitions) {
        if (Math.abs(a.frequencyBands[band.key] - b.frequencyBands[band.key]) > epsilon) return false;
        if (Math.abs(a.bandOnsets[band.key] - b.bandOnsets[band.key]) > epsilon) return false;
        if (Math.abs(a.bandProminence[band.key] - b.bandProminence[band.key]) > epsilon) return false;
    }
    return true;
}

function createAudioReactiveVisualizationFrame(): AudioReactiveVisualizationFrame {
    return {
        waveform: new Float32Array(AudioReactiveWaveformSampleCount),
        spectrum: new Float32Array(AudioReactiveSpectrumSampleCount),
    };
}

function clearAudioReactiveVisualization(frame: AudioReactiveVisualizationFrame) {
    frame.waveform.fill(0);
    frame.spectrum.fill(0);
}

function writeWaveformSamples(source: Float32Array, target: Float32Array) {
    const lastIndex = Math.max(0, source.length - 1);
    if (source.length === 0) {
        target.fill(0);
        return;
    }

    for (let i = 0, il = target.length; i < il; ++i) {
        const t = il > 1 ? i / (il - 1) : 0;
        const position = t * lastIndex;
        const left = Math.floor(position);
        const right = Math.min(lastIndex, left + 1);
        const alpha = position - left;
        target[i] = source[left] * (1 - alpha) + source[right] * alpha;
    }
}

function writeSpectrumSamples(source: Uint8Array, target: Float32Array) {
    const lastIndex = Math.max(0, source.length - 1);
    if (source.length === 0) {
        target.fill(0);
        return;
    }

    for (let i = 0, il = target.length; i < il; ++i) {
        const startT = il > 0 ? i / il : 0;
        const endT = il > 0 ? (i + 1) / il : 1;
        const start = Math.min(lastIndex, Math.floor(Math.pow(startT, 1.75) * lastIndex));
        const end = Math.max(start + 1, Math.min(source.length, Math.ceil(Math.pow(endT, 1.75) * source.length)));
        let sumSq = 0;
        let count = 0;
        for (let j = start; j < end; ++j) {
            const value = source[j] / 255;
            sumSq += value * value;
            count += 1;
        }
        const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
        target[i] = 1 - Math.exp(-rms * 2.5);
    }
}

/**
 * How far ahead of what is heard now (t - D) a tick reads the stem events, so each shows on the frame heard nearest to
 * it. A tick's router state is shown once now - `latencyS` reaches its stamp: ceil(L / frame) frames later, heard
 * ceil(L / frame) frame - L after the tick's own time; the tick then takes the events within half a frame either side
 * of that. `frameS`: a running estimate of the audio clock's step between ticks (the loop's dt is capped at 1000 / 30
 * ms; a step over 1.5 x the estimate is left out unless three come in a row). Not a lead (the
 * events are dated at their onset): the frame quantization of the presented ring. Without it
 * a kick showed up to two frames late (headed clicksync, HTDemucs on the GPU at ~64 ms frames: 77 ms)
 */
/** how fast the frame estimate follows the clock's steps: a tenth per tick */
const EventFrameSmoothing = 0.1;
/** a step over this many times the estimate is a long frame, not the frame rate */
const EventLongFrame = 1.5;

export function getEventDisplayShiftSeconds(frameS: number, latencyS: number) {
    if (!(frameS > 0)) return 0;
    const shown = latencyS > 0 ? Math.ceil(latencyS / frameS - 1e-9) * frameS - latencyS : 0;
    return shown + frameS / 2;
}

export class AudioReactiveAnimationManager {
    readonly state = {
        audioPlayer: new BehaviorSubject<HTMLAudioElement | null>(null),
        status: new BehaviorSubject<AudioReactiveStatus>(InitialAudioReactiveStatus),
        /** the motion loop's kind and period (one write path: `setMotionLoop`) */
        motionLoop: new BehaviorSubject<Readonly<MotionLoopSettings>>(DefaultMotionLoop),
        params: new BehaviorSubject<AudioReactiveAnimationManagerValues>(PD.getDefaultValues(AudioReactiveAnimationManagerParams)),
        /** which audio source drives which visual channel, and who each route moves (audio-routing.ts) */
        routes: new BehaviorSubject<AudioRoute[]>(getDefaultAudioRoutes()),
        /** the stems heard on their own, instead of the mix (not saved; all off while no model separates): setStemListen */
        stemListen: new BehaviorSubject<Readonly<Record<StemName, boolean>>>({ drums: false, bass: false, other: false, vocals: false }),
    };

    private router = new AudioRouter();

    private objectUrl?: string;
    private sourceLabel?: string;
    private audioContext?: AudioContext;
    private analyser?: AnalyserNode;
    private sourceNode?: MediaElementAudioSourceNode;
    private timeDomainData?: Float32Array<ArrayBuffer>;
    private frequencyDomainData?: Uint8Array<ArrayBuffer>;
    private silenceData?: Float32Array<ArrayBuffer>;
    /** reads the stems as heard (the stem player's gains), for the bars and the waveform while the mix is muted */
    private heardAnalyser?: AnalyserNode;
    private heardTimeDomainData?: Float32Array<ArrayBuffer>;
    private heardFrequencyDomainData?: Uint8Array<ArrayBuffer>;
    private readonly visualization = createAudioReactiveVisualizationFrame();
    private currentFrame = EmptyAudioReactiveFrame;
    private lastUiUpdateMs = 0;
    /** heardPlaying of the last status emitted: a change is emitted at once, not throttled */
    private emittedHeardPlaying = false;
    /** presented.atRest of the last status emitted: coming to rest is emitted at once (after clear, a release) */
    private emittedAtRest = true;
    /** this tick's heardInMs (the status field) */
    private heardInMs = 0;
    /** heardInMs of the last status emitted: a change is emitted at once, not throttled */
    private emittedHeardInMs = 0;
    private lastTickMs = 0;
    private silenceWhilePlayingMs = 0;
    private reactor = new AudioReactor();
    /** the tempo of the beat pulses (audio-tempo.ts); its values feed the beat LFO and bar phase sources and the status */
    private tempo = new TempoTracker();
    /** what is heard runs through this to the speakers, late by the audio delay (getAudioDelaySeconds; 0 with no model and no lookahead) */
    private delayNode?: DelayNode;
    /** what is analysed runs through this to the analyser (and a silent sink), late by the audio delay less the lead (getAnalysisLeadSeconds) */
    private analysisDelayNode?: DelayNode;
    private analysisSink?: GainNode;
    private separator?: StemSeparator;
    /** the mix is heard through this (delay -> mix gain -> bus -> speakers): 0 while a stem plays instead */
    private mixGain?: GainNode;
    /** what is heard (the mix gain, the stems) goes through this to the speakers; the recorder taps it (recordStream) */
    private outputBus?: GainNode;
    /** the record tap on the output bus, made on the first recordStream() and kept */
    private recordDestination?: MediaStreamAudioDestinationNode;
    private stemPlayer?: StemPlayer;
    private stemStatus: StemSeparatorStatus = { state: 'off' };
    private currentStems: StemLevels = ZeroStems;
    private stemsSeparated = false;
    /** the stem events heard this frame, written in place each tick */
    private readonly stemEvents: StemEventValues = { kick: 0, snare: 0, bassNote: 0, live: false };
    /** the clock of the last tick that read the stem events: its step is the frame */
    private eventsClockAt = NaN;
    /** the running estimate of the frame, from the audio clock's steps (NaN: none yet) */
    private eventsFrameS = NaN;
    /** long steps in a row, left out of the estimate */
    private eventsLongSteps = 0;
    private bandDrumsPeak = BandDrumsPeakFloor;
    /**
     * Until when (context time, s) the speakers still play what the delay line holds: Infinity while playing; once
     * stopped, stoppedAt + the delay now (each tick, so a delay changed in the tail moves it); -Infinity after stop, a
     * new source or clear (the line is flushed) and before the first play. Set in tick: the element's own controls
     * pause it without the manager.
     */
    private heardUntil = -Infinity;
    /**
     * When (context time, s) the element stopped playing: its pause or ended event, or the first tick not playing (an
     * element without the manager's listeners, a tick missed); NaN while playing. Ticks stalled across the stop (a
     * hidden tab) do not stretch the tail
     */
    private stoppedAt = NaN;
    /**
     * Until when (context time, s) the delay line hands over only the silence it held at a (re)start with an empty line:
     * the first play, after a flush, after the end of the file's tail has drained (heardUntil passed). Known empty, so not
     * heard: no blocked analysis counted, no heardPlaying, no floor. A play inside that tail leaves it: the line still
     * holds sound
     */
    private primedUntil = -Infinity;
    /**
     * the line was primed and the element has not yet had data to play since (readyState < HAVE_FUTURE_DATA): it plays
     * nothing, so the line is still fed silence and primedUntil moves on with the clock until the data comes
     */
    private primingHeld = false;
    /**
     * Whether the context is suspended by a pause (lane stem-events round 2): the clock stands and the delay line, the
     * analysis branch and the stem tap freeze with it, so nothing drains and nothing is heard. heardUntil stays Infinity
     * (no deadline, no tail): the next play resumes the context and the line goes on where it stopped, with no priming.
     * Not the end of the file (its tail still plays out), stop, a new source or clear (they flush the line)
     */
    private frozen = false;
    /** a seek is in progress: its first seeking event flushed, the rest of the gesture do not */
    private seeking = false;
    /** this tick's clock: read once at its top (`readClock`) */
    private clockNow = 0;
    private clockLatency = 0;
    /**
     * What the visuals show: the live state above, read back at what is heard now (context time - output latency).
     * Every getter and the status read it; the analysis, the stems and the router run on the live state.
     */
    private readonly presented = new AudioPresentedFrame(AudioReactiveWaveformSampleCount, AudioReactiveSpectrumSampleCount);
    private outputClock?: AudioOutputClock;
    /** the context `outputClock` reads; a new context gets a new clock */
    private outputClockContext?: AudioContext;

    /** where the stem worker, the onnxruntime files and local weights are; next to the app page by default */
    stemSeparatorOptions: StemSeparatorOptions = {
        workerUrl: new URL('stem-worker.js', globalThis.document?.baseURI ?? 'http://localhost/').href,
        wasmPath: new URL('ort/', globalThis.document?.baseURI ?? 'http://localhost/').href,
        localBaseUrls: [
            new URL('models/stems/', globalThis.document?.baseURI ?? 'http://localhost/').href,
            // the dev server serves the repository at the root, the app under build/<app>/
            new URL('../../models/stems/', globalThis.document?.baseURI ?? 'http://localhost/').href,
        ],
    };

    constructor(readonly plugin: PluginContext, private readonly ports: AudioReactivePorts = DefaultAudioReactivePorts) {
        this.syncReactorParams();
    }

    /** the analysis of what is heard now (the same object every frame) */
    get frame(): AudioReactiveFrame<DefaultAudioBandKey> {
        return this.presented.frame;
    }

    /** each route's value as heard now, by route id (read-only; the offline pipeline spec reads them per frame) */
    get routeValues(): ReadonlyMap<number, number> {
        return this.presented.routeValues;
    }

    /** the tempo of the beat pulses as analysed now (a little ahead of what is heard); the same object always */
    get tempoValues(): Readonly<TempoValues> {
        return this.tempo.values;
    }

    /**
     * Where the ordering animation's tower stands: written by whoever lays the tower out (the app, from the camera
     * when the parts leave), read by the animation loop every frame; the renderer takes it again when `version` changes
     */
    readonly orderBasis: OrderBasis = { version: 0, origin: Vec3(), arc: 0, right: Vec3.create(1, 0, 0), up: Vec3.create(0, 1, 0), rankSpan: 1, center: Vec3(), radius: 1 };

    /** the Shape loop's targets: written by whoever lays the shape out (the app, once a round of Shape), uploaded by the renderer when `version` changes */
    readonly shapeTargets: ShapeTargets = { version: 0, data: new Float32Array(0), count: 0 };

    /** the motion loop's own clock (its phase advances per frame, its route's drive speeds it and sets how far it goes) */
    readonly loopClock = new MotionLoopClock();

    /** changes the loop's settings; emits only on a change */
    setMotionLoop(patch: Partial<MotionLoopSettings>) {
        const cur = this.state.motionLoop.value;
        const next = { ...cur, ...patch };
        if (next.kind === cur.kind && next.periodS === cur.periodS) return;
        this.state.motionLoop.next(next);
    }

    /** once per frame, after the routes: moves the loop's clock and returns it (phase, amplitude); allocates nothing */
    stepMotionLoop(tMs: number): Readonly<MotionLoopClock> {
        const tempo = this.tempo.values;
        this.loopClock.step(tMs, this.state.motionLoop.value, this.drives.motionLoop, tempo.bpm, tempo.locked);
        return this.loopClock;
    }

    /** each visual channel's drive as heard now, from the routes on All */
    get drives(): Readonly<AudioRouteDrives> {
        return this.presented.drives;
    }

    /** the routes narrowed to one part of the structure as heard now: one shader slot each */
    get scopes(): readonly AudioScopeSlot[] {
        return this.presented.scopes;
    }

    get scopeCount() {
        return this.presented.scopeCount;
    }

    get scopeKind(): ArrayLike<number> {
        return this.presented.scopeKind;
    }

    get scopeDrive(): ArrayLike<number> {
        return this.presented.scopeDrive;
    }

    /** Installs the routes, with at most 8 narrowed (D3): a narrowed route past the 8th is widened to All */
    setRoutes(routes: AudioRoute[]) {
        this.presented.ensureRouteCapacity(routes.length);
        this.state.routes.next(limitNarrowedRoutes(routes) as AudioRoute[]);
        this.updateStatus(void 0, true);
    }

    updateRoute(id: number, patch: Partial<Omit<AudioRoute, 'id'>>) {
        if (patch.threshold !== undefined) patch = { ...patch, threshold: clampAudioRouteThreshold(patch.threshold) };
        this.setRoutes(this.state.routes.value.map(r => r.id === id ? { ...r, ...patch } : r));
    }

    removeRoute(id: number) {
        this.setRoutes(this.state.routes.value.filter(r => r.id !== id));
    }

    /** Who one route moves, kept no finer than its channel allows (maxScopeLevel). False if refused: 8 other routes are narrowed already */
    setRouteAffect(id: number, affect: AudioAffect): boolean {
        const routes = this.state.routes.value;
        const route = routes.find(r => r.id === id);
        if (!route) return false;
        const max = maxScopeLevel(route.target);
        const next = max === 'all' || affect.level === 'all'
            ? defaultAudioAffect()
            : canonicalAudioAffect(clampAffectToLevel(resolveAudioAffect(this.plugin, affect), max));
        // the 9th narrowed route is refused (D3): it stays as it was
        if (next.level !== 'all' && !canNarrowRoute(routes, id)) return false;
        if (sameAudioAffect(next, route.affect)) return true;
        this.updateRoute(id, { affect: next });
        return true;
    }

    /**
     * Narrow a route to what is selected or focused in the viewer (a click), at `level`; with nothing picked, the first
     * loaded part at that level. False where the route's channel cannot be narrowed, or the 8 slots are taken (D3)
     */
    pickRouteAffect(id: number, level: AudioAffectLevel) {
        const route = this.state.routes.value.find(r => r.id === id);
        if (!route || maxScopeLevel(route.target) === 'all') return false;
        const picked = level === 'all' ? defaultAudioAffect() : this.affectFromSelection(level);
        return this.setRouteAffect(id, picked ?? specializeAudioAffect(this.plugin, route.affect, level));
    }

    private affectFromSelection(level: AudioAffectLevel): AudioAffect | undefined {
        let found: AudioAffect | undefined;
        this.plugin.managers.structure.selection.entries.forEach(entry => {
            if (found) return;
            const loci = entry.selection;
            if (!StructureElement.Loci.is(loci) || StructureElement.Loci.isEmpty(loci)) return;
            found = audioAffectFromLoci(this.plugin, loci, level);
        });
        if (found) return found;
        const focus = this.plugin.managers.structure.focus.current?.loci;
        if (!focus || StructureElement.Loci.isEmpty(focus)) return;
        return audioAffectFromLoci(this.plugin, focus, level);
    }

    /** each stem's level as heard now */
    get stems(): StemLevels {
        return this.presented.stems;
    }

    /** the analysis branch's delay: the audio delay less the lead */
    private getAnalysisDelaySeconds(ctx: AudioContext) {
        const params = this.state.params.value;
        return Math.max(0, getAudioDelaySeconds(params) - getAnalysisLeadSeconds(params, ctx.sampleRate));
    }

    /** Hears a stem on its own, or not: while any is on the mix is muted (from the first stem chunk that plays). Off while no model separates */
    setStemListen(stem: StemName, on: boolean) {
        const current = this.state.stemListen.value;
        if (current[stem] === on || (on && this.state.params.value.stemModel === 'off')) return;
        const next = { ...current, [stem]: on };
        this.state.stemListen.next(next);
        this.stemPlayer?.setStem(stem, on);
        this.separator?.setListening(StemNames.some(s => next[s]));
    }

    private syncStems() {
        const params = this.state.params.value;
        if (params.stemModel === 'off') for (const s of StemNames) this.setStemListen(s, false);
        if (this.delayNode && this.audioContext) {
            const delay = getAudioDelaySeconds(params);
            if (Math.abs(this.delayNode.delayTime.value - delay) > 1e-3) {
                this.delayNode.delayTime.setValueAtTime(delay, this.audioContext.currentTime);
                this.separator?.setDelay(delay);
                this.separator?.reset();
                // while playing, what the lines hold was delayed by the old D (a jump back or a skip, a click): flushed,
                // the next tick primes, so the new D is heard after its silence. In the tail of the end of the file the tail moves instead
                if (this.heardUntil === Infinity) this.flushDelayLine();
            }
            // a lead change (lookahead, trim, the reactor's window or attack) moves only the analysis branch: no click
            // in what is heard, no separator reset. Finer than the heard delay's guard (a trim step is 1 ms)
            const analysisDelay = this.getAnalysisDelaySeconds(this.audioContext);
            if (this.analysisDelayNode && Math.abs(this.analysisDelayNode.delayTime.value - analysisDelay) > 1e-5) {
                this.analysisDelayNode.delayTime.setValueAtTime(analysisDelay, this.audioContext.currentTime);
            }
        }
        if (params.stemModel === 'off' && !this.separator) return;
        if (!this.separator) {
            if (!this.audioContext || !this.sourceNode) return;
            this.separator = new StemSeparator(this.audioContext, this.sourceNode, this.stemSeparatorOptions, status => {
                this.stemStatus = status;
                this.updateStatus(void 0, true);
            }, this.stemPlayer);
            this.separator.setListening(StemNames.some(s => this.state.stemListen.value[s]));
            this.separator.setDelay(getAudioDelaySeconds(params));
        }
        void this.separator.setModel(params.stemModel === 'off' ? undefined : params.stemModel, params.stemExecutionProvider);
    }

    /** the stem model that failed to load, loaded again (the app's Failed badge) */
    retryStemModel() {
        return this.separator?.retry() ?? Promise.resolve();
    }

    private getReactorParams() {
        const params = this.state.params.value;
        return {
            fftSize: params.fftSize,
            analysisSampleRate: params.analysisSampleRate,
            bands: DefaultAudioBandDefinitions,
            bandNormalizationGain: params.bandNormalizationGain,
            amplitudeAttackMs: params.amplitudeAttackMs,
            amplitudeReleaseMs: params.amplitudeReleaseMs,
            bandAttackMs: params.bandAttackMs,
            bandReleaseMs: params.bandReleaseMs,
            beatAttackMs: params.beatAttackMs,
            beatReleaseMs: params.beatReleaseMs,
            dominantFrequencyAttackMs: params.dominantFrequencyAttackMs,
            dominantFrequencyReleaseMs: params.dominantFrequencyReleaseMs,
            beatThreshold: params.beatThreshold,
            beatSensitivity: params.beatSensitivity,
            beatBaselineMs: params.beatBaselineMs,
            onsetHalfLifeMs: params.onsetHalfLifeMs,
            onsetWeight: params.onsetWeight,
            temperature: params.temperature,
            activityThreshold: params.activityThreshold,
        } as const;
    }

    private syncReactorParams() {
        this.reactor.setParams(this.getReactorParams());
    }

    private syncAnalyserConfig() {
        if (!this.analyser) return;

        const sampleRate = this.audioContext?.sampleRate || 48_000;
        const analyserFftSize = getAudioReactorAnalyserFftSize(this.reactor.getParams(), sampleRate);
        if (this.analyser.fftSize !== analyserFftSize) {
            this.analyser.fftSize = analyserFftSize;
        }
        this.analyser.smoothingTimeConstant = 0;
        // re-sent on every axis-cycle step and slider move: keep the buffers when the size holds
        const n = this.analyser.fftSize, bins = this.analyser.frequencyBinCount;
        if (this.timeDomainData?.length !== n) this.timeDomainData = new Float32Array(n);
        if (this.frequencyDomainData?.length !== bins) this.frequencyDomainData = new Uint8Array(bins);
        if (this.silenceData?.length !== n) this.silenceData = new Float32Array(n);
        if (this.heardAnalyser) {
            if (this.heardAnalyser.fftSize !== n) this.heardAnalyser.fftSize = n;
            this.heardAnalyser.smoothingTimeConstant = 0;
            if (this.heardTimeDomainData?.length !== n) this.heardTimeDomainData = new Float32Array(n);
            if (this.heardFrequencyDomainData?.length !== bins) this.heardFrequencyDomainData = new Uint8Array(bins);
        }
    }

    setParams(values: Partial<AudioReactiveAnimationManagerValues>) {
        const next = { ...this.state.params.value, ...values };
        this.state.params.next(next);
        this.syncReactorParams();
        this.syncAnalyserConfig();
        this.syncStems();
        this.updateStatus(void 0, true);
    }

    private updateStatus(error?: string, force = false, timeMs = 0) {
        if (!force && this.presented.playing === this.emittedHeardPlaying && this.heardInMs === this.emittedHeardInMs && timeMs - this.lastUiUpdateMs < 32) return;
        this.lastUiUpdateMs = timeMs;
        this.emittedHeardPlaying = this.presented.playing;
        this.emittedAtRest = this.presented.atRest;
        this.emittedHeardInMs = this.heardInMs;
        const audio = this.state.audioPlayer.value;
        this.state.status.next({
            sourceLabel: this.sourceLabel,
            loaded: !!audio?.src,
            playing: !!audio && !audio.paused && !audio.ended,
            heardPlaying: this.presented.playing,
            analysisBlocked: this.silenceWhilePlayingMs > 2000,
            mixMuted: this.stemPlayer?.mutesMixAt(this.clockNow - this.clockLatency) === true,
            heardInMs: this.heardInMs,
            sampleRate: this.audioContext?.sampleRate,
            // what is heard now: the presented objects, the same every emission
            frame: this.presented.frame,
            visualization: this.presented.visualization,
            stems: this.presented.stems,
            stemsSeparated: this.presented.stemsSeparated,
            stemStatus: this.stemStatus,
            tempo: this.tempo.values,
            drives: this.presented.drives,
            routeValues: this.presented.routeValues,
            error,
        });
    }

    private releaseObjectUrl() {
        if (this.objectUrl) {
            URL.revokeObjectURL(this.objectUrl);
            this.objectUrl = void 0;
        }
    }

    private bindAudioEvents(audio: HTMLAudioElement) {
        audio.addEventListener('play', () => this.onPlay());
        audio.addEventListener('pause', () => this.onStopped());
        audio.addEventListener('ended', () => this.onStopped());
        audio.addEventListener('seeking', () => this.onSeeking());
        audio.addEventListener('seeked', () => { this.seeking = false; });
    }

    /**
     * A pause from playing (not the end of the file): the context suspends and the line freezes, so what is heard stops at once.
     * One path for whichever sees the stop first: the tick (the element's `paused` leads its queued event, and a pause()
     * is followed by a tick before the event) or the event. Every pause from playing suspends, whatever `frozen` or the state read:
     * a pause, a play and a pause before a tick (a hidden tab, media keys) and a state that settles late must still end
     * suspended. A rejected suspend (a closed context) falls back to the tail
     */
    private freezeLine(ctx: AudioContext) {
        this.frozen = true;
        ctx.suspend().catch(() => {
            this.frozen = false;
            if (Number.isNaN(this.stoppedAt)) this.stoppedAt = this.getOutputClock(ctx).now();
        });
    }

    /**
     * the element's pause or ended event, only from playing (a flush comes before the queued event). A pause suspends the
     * context: what is heard stops at once. The end of the file fires pause with `ended` already set: its tail starts now
     */
    private onStopped() {
        const ctx = this.audioContext;
        if (this.heardUntil === Infinity && Number.isNaN(this.stoppedAt) && ctx) {
            if (!this.state.audioPlayer.value?.ended) {
                this.freezeLine(ctx);
            } else if (!this.frozen) {
                this.stoppedAt = this.getOutputClock(ctx).now();
            }
        }
        this.updateStatus(void 0, true);
    }

    /**
     * a seek (the element's own controls): what the delay line holds is of the old position, so it is flushed and the
     * stems and the bands start again; a frozen line would otherwise play the old position after the next play
     */
    private onSeeking() {
        // once per gesture: a scrubber drag fires seeking for every move, each flush making two 30 s delay nodes
        if (this.seeking) return;
        this.seeking = true;
        if (this.heardUntil !== -Infinity) this.flushDelayLine();
        this.reactor.reset();
        this.tempo.reset();
        this.router.restartSections();
        this.separator?.reset();
        this.updateStatus(void 0, true);
    }

    /** the element's play event (a play of its own controls too): the context goes on, the line where it froze */
    private onPlay() {
        // unconditional: a suspend not yet settled (the state still reads running) is followed by this resume, in order
        this.audioContext?.resume().catch(() => { });
        this.updateStatus(void 0, true);
    }

    private resolveAudioPlayer() {
        if (this.state.audioPlayer.value) return this.state.audioPlayer.value;

        const audio = document.createElement('audio');
        audio.controls = true;
        audio.preload = 'auto';
        audio.crossOrigin = 'anonymous';
        audio.style.width = '100%';
        audio.style.height = '32px';
        this.bindAudioEvents(audio);
        this.state.audioPlayer.next(audio);
        return audio;
    }

    private ensureAnalyser(audio: HTMLAudioElement) {
        if (!this.audioContext) {
            this.audioContext = this.ports.createContext();
        }
        if (!this.analyser) {
            this.analyser = this.audioContext.createAnalyser();
        }
        if (!this.sourceNode) {
            const ctx = this.audioContext, source = this.sourceNode = ctx.createMediaElementSource(audio);
            // source -> delay (D) -> mix gain -> bus -> speakers: what is heard; source -> analysis delay (D - lead) -> analyser -> silent
            // sink: the analysis runs the lead ahead of what is heard (0 without lookahead). The stem separator taps the
            // source ahead of both
            this.delayNode = ctx.createDelay(30);
            this.delayNode.delayTime.value = getAudioDelaySeconds(this.state.params.value);
            source.connect(this.delayNode);
            const bus = this.outputBus = ctx.createGain();
            bus.connect(ctx.destination);
            this.mixGain = ctx.createGain();
            this.delayNode.connect(this.mixGain);
            this.mixGain.connect(bus);
            // the stems also go to an analyser (silent: its sink): while the mix is muted the bars and the waveform read what is heard
            const heardAnalyser = this.heardAnalyser = ctx.createAnalyser();
            this.stemPlayer = new StemPlayer(ctx, bus, this.mixGain.gain, () => getAudioDelaySeconds(this.state.params.value), heardAnalyser);
            for (const s of StemNames) this.stemPlayer.setStem(s, this.state.stemListen.value[s]);
            this.analysisDelayNode = ctx.createDelay(30);
            this.analysisDelayNode.delayTime.value = this.getAnalysisDelaySeconds(ctx);
            this.analysisSink = ctx.createGain();
            this.analysisSink.gain.value = 0;
            source.connect(this.analysisDelayNode);
            this.analysisDelayNode.connect(this.analyser);
            this.analyser.connect(this.analysisSink);
            this.analysisSink.connect(ctx.destination);
            heardAnalyser.connect(this.analysisSink);
        }
        this.syncAnalyserConfig();
        this.syncStems();
    }

    /**
     * What the speakers play (the mix or the stems, after the audio delay), as a stream to record; undefined before the
     * audio graph exists (nothing played yet). The tap is made once and kept: the same stream on every call
     */
    recordStream(): MediaStream | undefined {
        const ctx = this.audioContext, bus = this.outputBus;
        if (!ctx || !bus) return;
        if (!this.recordDestination) {
            this.recordDestination = ctx.createMediaStreamDestination();
            bus.connect(this.recordDestination);
        }
        return this.recordDestination.stream;
    }

    private async waitForLoad(audio: HTMLAudioElement) {
        if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) return;

        await new Promise<void>((resolve, reject) => {
            const onLoaded = () => {
                cleanup();
                resolve();
            };
            const onError = () => {
                cleanup();
                reject(audio.error ?? new Error('Failed to load audio source.'));
            };
            const cleanup = () => {
                audio.removeEventListener('loadedmetadata', onLoaded);
                audio.removeEventListener('error', onError);
            };
            audio.addEventListener('loadedmetadata', onLoaded);
            audio.addEventListener('error', onError);
        });
    }

    /**
     * Silences what the delay lines still hold (stop, a new source, clear): new delay nodes in place of the old, at the
     * params' delays (an old node's value lags a setValueAtTime by a render quantum). Only the source -> delay links are
     * cut: the stem separator taps the source too
     */
    private flushDelayLine() {
        const ctx = this.audioContext, source = this.sourceNode, old = this.delayNode, oldAnalysis = this.analysisDelayNode, analyser = this.analyser;
        this.heardUntil = -Infinity;
        this.frozen = false;
        if (!ctx || !source || !old || !oldAnalysis || !analyser) return;
        source.disconnect(old);
        old.disconnect();
        const delay = this.delayNode = ctx.createDelay(30);
        delay.delayTime.value = getAudioDelaySeconds(this.state.params.value);
        source.connect(delay);
        delay.connect(this.mixGain ?? ctx.destination);
        source.disconnect(oldAnalysis);
        oldAnalysis.disconnect();
        const analysis = this.analysisDelayNode = ctx.createDelay(30);
        analysis.delayTime.value = this.getAnalysisDelaySeconds(ctx);
        source.connect(analysis);
        analysis.connect(analyser);
    }

    private async loadSource(src: string, label: string, ownsObjectUrl: boolean) {
        const audio = this.resolveAudioPlayer();
        this.releaseObjectUrl();
        if (ownsObjectUrl) this.objectUrl = src;

        this.sourceLabel = label;
        this.reactor.reset();
        this.tempo.reset();
        this.router.restartSections();
        this.separator?.reset();
        this.currentFrame = EmptyAudioReactiveFrame;
        clearAudioReactiveVisualization(this.visualization);
        this.lastTickMs = 0;
        audio.pause();
        audio.currentTime = 0;
        this.flushDelayLine();
        audio.src = src;
        audio.load();
        this.ensureAnalyser(audio);
        await this.waitForLoad(audio);
        this.updateStatus(void 0, true);
    }

    async loadFile(file: File) {
        const url = URL.createObjectURL(file);
        await this.loadSource(url, file.name, true);
    }

    async loadUrl(url: string, label = url) {
        await this.loadSource(url, label, false);
    }

    async play() {
        const audio = this.resolveAudioPlayer();
        if (!audio.src) return;
        this.ensureAnalyser(audio);
        await this.audioContext?.resume();
        await audio.play();
        this.updateStatus(void 0, true);
    }

    pause() {
        this.state.audioPlayer.value?.pause();
        this.updateStatus(void 0, true);
    }

    stop() {
        const audio = this.state.audioPlayer.value;
        if (!audio) return;
        audio.pause();
        audio.currentTime = 0;
        this.flushDelayLine();
        this.reactor.reset();
        this.tempo.reset();
        this.router.restartSections();
        this.separator?.reset();
        this.currentFrame = EmptyAudioReactiveFrame;
        clearAudioReactiveVisualization(this.visualization);
        this.lastTickMs = 0;
        this.silenceWhilePlayingMs = 0;
        this.updateStatus(void 0, true);
    }

    clear() {
        const audio = this.state.audioPlayer.value;
        if (audio) {
            audio.pause();
            audio.currentTime = 0;
            audio.removeAttribute('src');
            audio.load();
        }
        this.releaseObjectUrl();
        this.sourceLabel = void 0;
        this.flushDelayLine();
        this.reactor.reset();
        this.tempo.reset();
        this.separator?.reset();
        // the drives rest at once (D2): tick takes the no-audio branch from now on, which never updates the router
        this.router.reset();
        this.currentStems = ZeroStems;
        this.stemsSeparated = false;
        this.clearStemEvents();
        this.bandDrumsPeak = BandDrumsPeakFloor;
        this.currentFrame = EmptyAudioReactiveFrame;
        clearAudioReactiveVisualization(this.visualization);
        this.lastTickMs = 0;
        this.silenceWhilePlayingMs = 0;
        this.updateStatus(void 0, true);
    }

    /** a stem model runs: one is chosen and the separator is not loading, warming up or failed with no timeline left (a status still off is the moment before the separator reports: the model counts) */
    private hasStemModel() {
        if (this.state.params.value.stemModel === 'off') return false;
        const st = this.stemStatus.state;
        // a failed run leaves the timeline: while it still separates, the model counts
        return st !== 'loading' && st !== 'warming' && (st !== 'error' || this.stemsSeparated);
    }

    private clearStemEvents() {
        const e = this.stemEvents;
        e.kick = e.snare = e.bassNote = 0;
        e.live = false;
    }

    /**
     * `silent`: nothing is heard `leadS` from now (not playing, the delay line drained): the band stand-ins, from the
     * silent analysis. `delayS`: the heard delay, the delay node's (as tick's). `leadS`: how far ahead of what is heard
     * the stems are sampled (0 without lookahead). `heard`: whether sound is heard now: the stem events, dated at their
     * onset, are read at what is heard now (t - D), with no lead (Ludo, lane stem-events)
     */
    private updateStems(dtMs: number, silent: boolean, delayS: number, leadS: number, heard: boolean) {
        const params = this.state.params.value;
        if (heard && this.separator && this.audioContext && params.stemModel !== 'off') {
            // the frame: the audio clock's step (the loop's dt is capped at 1000 / 30 ms, so under slow frames it is not)
            // the frame: a running estimate of the audio clock's step (the loop's dt is capped at 1000 / 30 ms). A step over
            // 1.5 x the estimate (a GC pause, the GPU busy) is left out, unless three come in a row (the frames slowed)
            const step = this.clockNow - this.eventsClockAt;
            if (step > 0 && step <= 0.25) {
                const est = this.eventsFrameS;
                if (!Number.isFinite(est)) this.eventsFrameS = step;
                else if (step <= EventLongFrame * est) {
                    this.eventsFrameS = est + (step - est) * EventFrameSmoothing;
                    this.eventsLongSteps = 0;
                } else if (++this.eventsLongSteps >= 3) {
                    this.eventsFrameS = step;
                    this.eventsLongSteps = 0;
                }
            }
            const frameS = Number.isFinite(this.eventsFrameS) ? this.eventsFrameS : dtMs / 1000;
            this.separator.sampleEvents(this.clockNow - delayS, frameS * 1000, this.stemEvents, getEventDisplayShiftSeconds(frameS, this.clockLatency));
        } else {
            this.separator?.skipEvents();
            this.clearStemEvents();
        }
        this.eventsClockAt = this.clockNow;
        let separated: StemLevels | undefined;
        if (!silent && this.separator && this.audioContext && params.stemModel !== 'off') {
            // the audio heard leadS from now entered the graph one delay ago, plus leadS
            const at = this.clockNow - delayS + leadS;
            separated = this.separator.sample(at, dtMs, params.bandAttackMs, params.bandReleaseMs);
        }
        this.stemsSeparated = !!separated;
        if (separated) {
            this.currentStems = separated;
            return;
        }
        const onset = getBandDrumsOnset(this.currentFrame);
        this.bandDrumsPeak = Math.max(onset, BandDrumsPeakFloor, this.bandDrumsPeak * Math.exp(-dtMs / BandDrumsPeakDecayMs));
        const drums = Math.min(1, onset / this.bandDrumsPeak);
        this.currentStems = getBandStems(this.currentFrame, drums * drums);
    }

    /**
     * This tick's live state into the ring, stamped with the context time, and the entry of what is heard now out of
     * it (now - output latency). With no context yet there is no clock: the last stamp, latency 0. Never the tick's
     * timeMs: the animation loop caps its step, so it runs slow under jank.
     */
    private presentFrame(heard: boolean) {
        const r = this.router;
        this.presented.push(this.clockNow, heard, this.currentFrame, this.currentStems, this.stemsSeparated, r.drives, r.scopeCount, r.scopeKind, r.scopeDrive, r.scopes,
            this.state.routes.value, r.values, this.visualization);
        this.presented.present(this.clockNow - this.clockLatency);
    }

    private getOutputClock(ctx: AudioContext) {
        let clock = this.outputClock;
        if (!clock || this.outputClockContext !== ctx) {
            clock = this.outputClock = this.ports.outputClock(ctx);
            this.outputClockContext = ctx;
        }
        return clock;
    }

    /** this tick's clock, read once: the context's, or with no context yet the last stamp and latency 0 */
    private readClock() {
        const ctx = this.audioContext;
        if (!ctx) {
            this.clockNow = Math.max(0, this.presented.newestStamp);
            this.clockLatency = 0;
            return;
        }
        const clock = this.getOutputClock(ctx);
        this.clockNow = clock.now();
        this.clockLatency = clock.latency();
    }

    /**
     * whether the audio is heard at `offsetS` from now (playing, or the delay line still draining; not while it hands
     * over the silence it held at a (re)start): 0 for what is heard now, the lead for what the analyser hands over now
     */
    private heardAt(playing: boolean, offsetS: number) {
        const t = this.clockNow + offsetS;
        return (playing || (!this.frozen && this.audioContext!.state === 'running' && t < this.heardUntil)) && t >= this.primedUntil;
    }

    /** the frame as heard now (`frame`); the analysis runs on what the analyser hands over now (the lead ahead) */
    tick(timeMs: number): AudioReactiveFrame<DefaultAudioBandKey> {
        const audio = this.state.audioPlayer.value;
        const dtMs = this.lastTickMs > 0 ? Math.min(100, Math.max(0, timeMs - this.lastTickMs)) : 16;
        this.lastTickMs = timeMs;
        this.readClock();

        if (!audio || !audio.src || !this.audioContext || !this.analyser || !this.timeDomainData || !this.frequencyDomainData || !this.silenceData) {
            const cleared = !areFramesClose(this.currentFrame, EmptyAudioReactiveFrame);
            if (cleared) {
                this.currentFrame = EmptyAudioReactiveFrame;
                clearAudioReactiveVisualization(this.visualization);
            }
            this.presentFrame(false);
            this.heardInMs = 0;
            // the status follows the presented frame until what is heard has come to rest too, the drives and route values too
            if (cleared || this.presented.playing !== this.emittedHeardPlaying || this.presented.atRest !== this.emittedAtRest || this.emittedHeardInMs !== 0 || !areFramesClose(this.presented.frame, EmptyAudioReactiveFrame)) {
                this.updateStatus(void 0, false, timeMs);
            }
            return this.presented.frame;
        }

        const sampleRate = this.audioContext.sampleRate;
        let error: string | undefined;
        // heard: playing, or after a pause or the end of the file until the delay line has drained (D = 0: at once); not
        // while the line hands over the silence it held at a (re)start (D = 0: never)
        const playing = !audio.paused && !audio.ended;
        const delayS = this.delayNode?.delayTime.value ?? 0;
        if (playing) {
            // a frozen line has no deadline: it holds sound however long the pause lasted
            if (!this.frozen && this.heardUntil !== Infinity && this.clockNow >= this.heardUntil) {
                this.primedUntil = this.clockNow + delayS;
                this.primingHeld = true;
            }
            // play() unpauses the element at once, a stream that buffers plays nothing yet (readyState < HAVE_FUTURE_DATA):
            // the priming starts when its data comes
            if (this.primingHeld) {
                if (audio.readyState < 3) this.primedUntil = this.clockNow + delayS;
                else this.primingHeld = false;
            }
            this.heardUntil = Infinity;
            this.stoppedAt = NaN;
            this.frozen = false;
        } else if (this.frozen) {
            // paused with the context suspended: the line is frozen, not draining (heardAt: a suspended context hears nothing)
        } else if (this.heardUntil === Infinity && !audio.ended && Number.isNaN(this.stoppedAt)) {
            // the first tick to see a pause (before the element's event): the same stop as the event's
            this.freezeLine(this.audioContext);
        } else if (this.heardUntil !== -Infinity) {
            if (Number.isNaN(this.stoppedAt)) this.stoppedAt = this.clockNow;
            this.heardUntil = this.stoppedAt + delayS;
        }
        // until the music is heard, rounded up to 100 ms (0: heard); one ulp over a step is not the next step
        const heardInSteps = playing ? Math.ceil((this.primedUntil - this.clockNow) * 10 - 1e-6) : 0;
        this.heardInMs = heardInSteps > 0 ? heardInSteps * 100 : 0;
        // the lead: how far ahead of what is heard the analyser reads (0 without lookahead)
        const leadS = this.analysisDelayNode ? Math.max(0, delayS - this.analysisDelayNode.delayTime.value) : 0;
        const heard = this.heardAt(playing, 0);
        const analysed = leadS > 0 ? this.heardAt(playing, leadS) : heard;
        // the stem timeline runs the model's timeline lead ahead of the bands already
        const stemLeadS = Math.max(0, leadS - getStemTimelineLeadSeconds(this.state.params.value));

        try {
            if (!analysed) {
                this.silenceWhilePlayingMs = 0;
                this.currentFrame = this.reactor.analyze(this.silenceData, sampleRate, dtMs);
                clearAudioReactiveVisualization(this.visualization);
            } else {
                this.analyser.getFloatTimeDomainData(this.timeDomainData);
                this.analyser.getByteFrequencyData(this.frequencyDomainData);
                const n = this.timeDomainData.length;
                const analysisSilent =
                    Math.abs(this.timeDomainData[0]) < 1e-7 &&
                    Math.abs(this.timeDomainData[n >> 2]) < 1e-7 &&
                    Math.abs(this.timeDomainData[n >> 1]) < 1e-7 &&
                    Math.abs(this.timeDomainData[(n >> 1) + (n >> 2)]) < 1e-7;
                // only while playing: a quiet end of the file in the tail is not a blocked analysis
                this.silenceWhilePlayingMs = playing && analysisSilent ? this.silenceWhilePlayingMs + dtMs : 0;
                writeWaveformSamples(this.timeDomainData, this.visualization.waveform);
                writeSpectrumSamples(this.frequencyDomainData, this.visualization.spectrum);
                this.currentFrame = this.reactor.analyze(this.timeDomainData, sampleRate, dtMs);
            }
            // the beat pulses as analysed (a gap in the analysis reads 0: a breakdown, the tempo is held)
            this.tempo.update(analysed ? this.currentFrame.raw.beatIntensity : 0, this.clockNow);
            this.updateStems(dtMs, !(stemLeadS > 0 ? this.heardAt(playing, stemLeadS) : heard), delayS, stemLeadS, heard);
            // while the stem player has muted the mix, the routes follow the stems heard (the others rest) and the bars and the waveform
            // are read from them; at the click, until the first chunk, the mix is heard
            const mixMuted = this.stemPlayer?.mutesMixAt(this.clockNow) === true;
            const listen = mixMuted ? this.state.stemListen.value : undefined;
            if (mixMuted && analysed && this.heardAnalyser && this.heardTimeDomainData && this.heardFrequencyDomainData) {
                this.heardAnalyser.getFloatTimeDomainData(this.heardTimeDomainData);
                this.heardAnalyser.getByteFrequencyData(this.heardFrequencyDomainData);
                writeWaveformSamples(this.heardTimeDomainData, this.visualization.waveform);
                writeSpectrumSamples(this.heardFrequencyDomainData, this.visualization.spectrum);
            }
            // the stems not separated for what is heard (the model behind, a hole) are the muted mix's band stand-ins: silence is heard, so they read 0
            this.router.update(this.state.routes.value, this.currentFrame, listen && !this.stemsSeparated ? ZeroStems : this.currentStems, dtMs, heard, this.stemEvents, listen, this.tempo.values, this.hasStemModel());
        } catch (e) {
            error = `${e}`;
        }
        this.presentFrame(heard);
        this.updateStatus(error, error !== void 0, timeMs);
        return this.presented.frame;
    }

    dispose() {
        this.clear();
        this.sourceNode?.disconnect();
        this.separator?.dispose();
        this.stemPlayer?.dispose();
        this.mixGain?.disconnect();
        this.recordDestination?.disconnect();
        this.recordDestination = void 0;
        this.outputBus?.disconnect();
        this.outputBus = void 0;
        this.delayNode?.disconnect();
        this.analysisDelayNode?.disconnect();
        this.analyser?.disconnect();
        this.heardAnalyser?.disconnect();
        this.analysisSink?.disconnect();
        this.audioContext?.close();
        this.state.audioPlayer.complete();
        this.state.status.complete();
        this.state.routes.complete();
        this.state.stemListen.complete();
        this.state.params.complete();
    }
}
