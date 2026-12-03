/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { MotionLoopSettings } from '../../mol-geo/geometry/motion-loop';
import { AnimationProps, AudioReactiveSourceName } from '../../mol-geo/geometry/animation';
import { AudioReactiveAnimationManagerValues } from '../manager/audio-reactive-animation';
import { AudioRoute, AudioRouteDraft, AudioRouteSource, AudioRouteTarget, createAudioRoute, getDefaultAudioRoutes, routesFromDrafts } from '../manager/audio-routing';

export type AudioReactivePresetName =
    | 'drums-bass-burst'
    | 'punchy-drums'
    | 'bass-groove'
    | 'bass-groove-strong'
    | 'bass-spectrum'
    | 'subtle-drift'
    | 'stem-drift'
    | 'ambient-pulse'
    | 'performance'
    | 'full-spectrum'
    | 'heartbeat'
    | 'club-pump'
    | 'phrase-tour'
    | 'parts-tower'
    | 'parts-vortex'
    | 'parts-gravity'
    | 'parts-attract'
    | 'parts-shape'
    | 'parts-cycle'
    | 'soft-focus'
    | 'spectral-garden'
    | 'tower-rise'
    | 'section-palette'
    | 'steady-hits'
    | 'lpump'
    | 'viruspump';

export type AudioReactivePresetDefinition = {
    name: AudioReactivePresetName,
    label: string,
    description: string,
    analysis: Partial<AudioReactiveAnimationManagerValues>,
    /** the shape of each motion (amplitudes, speeds) and which motions are on */
    animation: Partial<AnimationProps>,
    /** which audio drives which channel; without it, made from the animation's audio sources (getPresetRoutes) */
    routes?: () => AudioRoute[],
    /** the motion loop this preset sets when the user picks it (its routes target `motionLoop`) */
    loop?: Partial<MotionLoopSettings>,
};

/**
 * The routes every new preset pairs for a hit (lane presets, 2026-11-28): the kick and bass-note events when a stem
 * model keeps up, and the beat's onsets as the stand-in that acts only without events (the default routes' pair). The
 * beat, not the drums stand-in (the Hit threshold, if any, is on all three: with a model, only the strong hits pass): over seven clips the scorer found 52 % of the reference onsets hit and 13 % extra
 * against 38 % and 33 % (progress/2026-11-28-presets.md)
 */
function hitRoutes(target: AudioRouteTarget, gain: number, releaseMs: number, threshold = 0): AudioRoute[] {
    return [
        createAudioRoute({ enabled: true, source: 'stemKick', mode: 'level', target, gain, floor: 0, releaseMs, threshold }),
        createAudioRoute({ enabled: true, source: 'stemBassNote', mode: 'level', target, gain: gain * 0.45, floor: 0, releaseMs, threshold }),
        createAudioRoute({ enabled: true, source: 'beat', mode: 'onset', target, gain, floor: 0, releaseMs, threshold, standIn: true }),
    ];
}

/** the analysis of Drums & Bass Burst, copied for the new presets (one reading of the music, the routes differ): a retune of that preset's analysis is not followed here */
const BurstAnalysis = {
    fftSize: 1024,
    analysisSampleRate: 24000,
    bandNormalizationGain: 12,
    amplitudeAttackMs: 10,
    amplitudeReleaseMs: 160,
    bandAttackMs: 12,
    bandReleaseMs: 220,
    beatAttackMs: 0,
    beatReleaseMs: 190,
    dominantFrequencyAttackMs: 10,
    dominantFrequencyReleaseMs: 130,
    beatThreshold: 1.1,
    beatSensitivity: 12,
    beatBaselineMs: 210,
};
/** the motions on, the shapes of Drums & Bass Burst (the symmetry axes, the atoms, the whole object) */
const BurstMotion: Partial<AnimationProps> = {
    atomWiggleEnabled: true,
    wiggleMode: 'position',
    wiggleSpeed: 6,
    wiggleAmplitude: 0.7,
    wiggleFrequency: 0.18,
    instanceTumbleEnabled: true,
    tumbleSpeed: 1.05,
    tumbleAmplitude: 8,
    tumbleFrequency: 0.18,
    tumbleTranslationMode: 'axis',
    tumbleAxisSource: 'assembly',
    tumbleAxis: 'z',
    objectTransformEnabled: true,
    objectTransformSpeed: 0.55,
    objectTransformAmplitude: 0.8,
};

/** Ludo's saved routing pump2 (2026-11-29), the routes the page opens on (votr catalog DefaultRoutingDrafts) */
export const LpumpRouteDrafts: readonly AudioRouteDraft[] = [
    { enabled: true, source: 'stemKick', mode: 'level', curve: 'linear', target: 'symAxis', gain: 7.1, floor: 0, releaseMs: 220, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemBass', mode: 'onset', curve: 'linear', target: 'illumination', gain: 2.8, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemOther', mode: 'onset', curve: 'linear', target: 'instanceWave', gain: 6.8, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemVocals', mode: 'onset', curve: 'linear', target: 'colorSpectrum', gain: 8, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
];
/** Ludo's saved routing MyRouting (2026-11-30) */
export const ViruspumpRouteDrafts: readonly AudioRouteDraft[] = [
    { enabled: true, source: 'stemDrums', mode: 'onset', curve: 'linear', target: 'symAxis', gain: 14.2, floor: 0, releaseMs: 260, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemBass', mode: 'onset', curve: 'linear', target: 'symAxis', gain: 9.6, floor: 0, releaseMs: 220, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemOther', mode: 'level', curve: 'linear', target: 'wiggle', gain: 2, floor: 0.2, releaseMs: 350, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemVocals', mode: 'level', curve: 'linear', target: 'illumination', gain: 0.9, floor: 0, releaseMs: 400, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemOther', mode: 'onset', curve: 'linear', target: 'colorSpectrum', gain: 1, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemVocals', mode: 'level', curve: 'exp', target: 'cameraSpin', gain: 3.4, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
];

export const AudioReactivePresetDefinitions: readonly AudioReactivePresetDefinition[] = [
    {
        name: 'drums-bass-burst',
        label: 'Drums & Bass Burst',
        description: 'Drum hits and the bass burst the capsid out along its symmetry axes (with the beat cycle), the other instruments wiggle the atoms, the voice lights it. Best with Stem Separation on.',
        analysis: {
            fftSize: 1024,
            analysisSampleRate: 24000,
            bandNormalizationGain: 12,
            amplitudeAttackMs: 10,
            amplitudeReleaseMs: 160,
            bandAttackMs: 12,
            bandReleaseMs: 220,
            beatAttackMs: 0,
            beatReleaseMs: 190,
            dominantFrequencyAttackMs: 10,
            dominantFrequencyReleaseMs: 130,
            beatThreshold: 1.1,
            beatSensitivity: 12,
            beatBaselineMs: 210,
        },
        animation: {
            atomWiggleEnabled: true,
            wiggleMode: 'position',
            wiggleSpeed: 6,
            wiggleAmplitude: 0.7,
            wiggleFrequency: 0.18,
            instanceTumbleEnabled: true,
            tumbleSpeed: 1.05,
            tumbleAmplitude: 8,
            tumbleFrequency: 0.18,
            tumbleTranslationMode: 'axis',
            tumbleAxisSource: 'assembly',
            tumbleAxis: 'z',
            // on, but still until a route drives it
            objectTransformEnabled: true,
            objectTransformSpeed: 0.55,
            objectTransformAmplitude: 0.8,
        },
        routes: getDefaultAudioRoutes,
    },
    {
        name: 'punchy-drums',
        label: 'Punchy Drums',
        description: 'Strong beat-driven translation with fast onset and medium decay.',
        analysis: {
            wiggleEffectScale: 1,
            tumbleEffectScale: 1,
            fftSize: 1024,
            analysisSampleRate: 24000,
            bandNormalizationGain: 12,
            amplitudeAttackMs: 8,
            amplitudeReleaseMs: 120,
            bandAttackMs: 8,
            bandReleaseMs: 180,
            beatAttackMs: 0,
            beatReleaseMs: 240,
            dominantFrequencyAttackMs: 8,
            dominantFrequencyReleaseMs: 120,
            beatThreshold: 1.08,
            beatSensitivity: 16,
            beatBaselineMs: 180,
        },
        animation: {
            atomWiggleEnabled: true,
            wiggleMode: 'position',
            wiggleSpeed: 7,
            wiggleAmplitude: 0.45,
            wiggleFrequency: 0.2,
            instanceTumbleEnabled: true,
            tumbleSpeed: 1.2,
            tumbleAmplitude: 8,
            tumbleFrequency: 0.2,
            audioWiggleSource: 'highMids',
            audioWiggleStrength: 0.8,
            audioWiggleFloor: 0,
            audioTumbleSource: 'beat',
            audioTumbleStrength: 2.6,
            audioTumbleFloor: 0,
        }
    },
    {
        name: 'bass-groove',
        label: 'Bass Groove',
        description: 'Sustained low-end motion with smoother translation.',
        analysis: {
            wiggleEffectScale: 1,
            tumbleEffectScale: 1.25,
            fftSize: 2048,
            analysisSampleRate: 24000,
            bandNormalizationGain: 10,
            amplitudeAttackMs: 12,
            amplitudeReleaseMs: 180,
            bandAttackMs: 20,
            bandReleaseMs: 280,
            beatAttackMs: 0,
            beatReleaseMs: 180,
            dominantFrequencyAttackMs: 12,
            dominantFrequencyReleaseMs: 160,
            beatThreshold: 1.18,
            beatSensitivity: 10,
            beatBaselineMs: 240,
        },
        animation: {
            atomWiggleEnabled: true,
            wiggleMode: 'position',
            wiggleSpeed: 6,
            wiggleAmplitude: 0.35,
            wiggleFrequency: 0.18,
            instanceTumbleEnabled: true,
            tumbleSpeed: 1.0,
            tumbleAmplitude: 6,
            tumbleFrequency: 0.18,
            tumbleTranslationMode: 'axis',
            tumbleAxisSource: 'assembly',
            tumbleAxis: 'z',
            audioWiggleSource: 'lowMids',
            audioWiggleStrength: 0.7,
            audioWiggleFloor: 0.05,
            audioTumbleSource: 'bass',
            audioTumbleStrength: 3.1,
            audioTumbleFloor: 0.14,
        }
    },
    {
        name: 'bass-groove-strong',
        label: 'Bass Groove Strong',
        description: 'Stronger low-end translation with a bit more visual weight.',
        analysis: {
            wiggleEffectScale: 1,
            tumbleEffectScale: 1.35,
            fftSize: 1024,
            analysisSampleRate: 24000,
            bandNormalizationGain: 12,
            amplitudeAttackMs: 10,
            amplitudeReleaseMs: 170,
            bandAttackMs: 14,
            bandReleaseMs: 240,
            beatAttackMs: 0,
            beatReleaseMs: 180,
            dominantFrequencyAttackMs: 10,
            dominantFrequencyReleaseMs: 140,
            beatThreshold: 1.12,
            beatSensitivity: 12,
            beatBaselineMs: 220,
        },
        animation: {
            atomWiggleEnabled: true,
            wiggleMode: 'position',
            wiggleSpeed: 5.5,
            wiggleAmplitude: 0.2,
            wiggleFrequency: 0.16,
            instanceTumbleEnabled: true,
            tumbleSpeed: 1.0,
            tumbleAmplitude: 9,
            tumbleFrequency: 0.18,
            tumbleTranslationMode: 'axis',
            tumbleAxisSource: 'assembly',
            tumbleAxis: 'z',
            audioWiggleSource: 'lowMids',
            audioWiggleStrength: 0.4,
            audioWiggleFloor: 0.02,
            audioTumbleSource: 'bass',
            audioTumbleStrength: 4.0,
            audioTumbleFloor: 0.22,
        }
    },
    {
        name: 'bass-spectrum',
        label: 'Bass + Spectrum',
        description: 'Strong bass translation combined with broad full-spectrum motion.',
        analysis: {
            wiggleEffectScale: 1.05,
            tumbleEffectScale: 1.35,
            fftSize: 1024,
            analysisSampleRate: 24000,
            bandNormalizationGain: 12,
            amplitudeAttackMs: 10,
            amplitudeReleaseMs: 160,
            bandAttackMs: 12,
            bandReleaseMs: 220,
            beatAttackMs: 0,
            beatReleaseMs: 190,
            dominantFrequencyAttackMs: 10,
            dominantFrequencyReleaseMs: 130,
            beatThreshold: 1.1,
            beatSensitivity: 12,
            beatBaselineMs: 210,
        },
        animation: {
            atomWiggleEnabled: true,
            wiggleMode: 'position',
            wiggleSpeed: 7.2,
            wiggleAmplitude: 0.75,
            wiggleFrequency: 0.18,
            instanceTumbleEnabled: true,
            tumbleSpeed: 1.05,
            tumbleAmplitude: 8,
            tumbleFrequency: 0.18,
            tumbleTranslationMode: 'axis',
            tumbleAxisSource: 'assembly',
            tumbleAxis: 'z',
            audioWiggleSource: 'midsTreble',
            audioWiggleStrength: 1.65,
            audioWiggleFloor: 0.14,
            audioTumbleSource: 'bass',
            audioTumbleStrength: 3.8,
            audioTumbleFloor: 0.18,
            objectTransformEnabled: true,
            objectTransformSpeed: 0.55,
            objectTransformAmplitude: 0.8,
            objectTransformSource: 'midsTreble',
            objectTransformStrength: 0.9,
            objectTransformFloor: 0.08,
        }
    },
    {
        name: 'subtle-drift',
        label: 'Subtle Drift',
        description: 'Gentle motion: slow envelopes, small displacements, the bass breathing and the rest shimmering.',
        analysis: {
            fftSize: 2048,
            analysisSampleRate: 24000,
            bandNormalizationGain: 8,
            amplitudeAttackMs: 60,
            amplitudeReleaseMs: 450,
            bandAttackMs: 60,
            bandReleaseMs: 500,
            beatAttackMs: 20,
            beatReleaseMs: 380,
            dominantFrequencyAttackMs: 40,
            dominantFrequencyReleaseMs: 300,
            beatThreshold: 1.3,
            beatSensitivity: 6,
            beatBaselineMs: 400,
        },
        animation: {
            atomWiggleEnabled: true,
            wiggleMode: 'position',
            wiggleSpeed: 5,
            wiggleAmplitude: 0.55,
            wiggleFrequency: 0.15,
            instanceTumbleEnabled: true,
            tumbleSpeed: 0.8,
            tumbleAmplitude: 6,
            tumbleFrequency: 0.15,
            tumbleTranslationMode: 'axis',
            tumbleAxisSource: 'assembly',
            tumbleAxis: 'z',
            audioWiggleSource: 'midsTreble',
            audioWiggleStrength: 1.2,
            audioWiggleFloor: 0.1,
            audioTumbleSource: 'bass',
            audioTumbleStrength: 2.4,
            audioTumbleFloor: 0.12,
            objectTransformEnabled: true,
            objectTransformSpeed: 0.45,
            objectTransformAmplitude: 0.6,
            objectTransformSource: 'midsTreble',
            objectTransformStrength: 0.7,
            objectTransformFloor: 0.06,
        }
    },
    {
        name: 'stem-drift',
        label: 'Stem Drift',
        description: 'One stem per motion: the drums burst the subunits out along the symmetry axes on each hit, the bass sways the whole capsid, the other instruments shimmer the atoms. Picked when Stem Separation is turned on.',
        analysis: {
            fftSize: 2048,
            analysisSampleRate: 24000,
            bandNormalizationGain: 8,
            amplitudeAttackMs: 60,
            amplitudeReleaseMs: 450,
            bandAttackMs: 40,
            bandReleaseMs: 450,
            beatAttackMs: 20,
            beatReleaseMs: 380,
            dominantFrequencyAttackMs: 40,
            dominantFrequencyReleaseMs: 300,
            beatThreshold: 1.3,
            beatSensitivity: 6,
            beatBaselineMs: 400,
        },
        animation: {
            atomWiggleEnabled: true,
            wiggleMode: 'position',
            wiggleSpeed: 5,
            wiggleAmplitude: 0.55,
            wiggleFrequency: 0.15,
            instanceTumbleEnabled: true,
            tumbleSpeed: 0.8,
            tumbleAmplitude: 6,
            tumbleFrequency: 0.15,
            tumbleTranslationMode: 'axis',
            tumbleAxisSource: 'assembly',
            tumbleAxis: 'z',
            audioWiggleSource: 'stemOther',
            audioWiggleStrength: 1.3,
            audioWiggleFloor: 0.1,
            audioTumbleSource: 'stemDrums',
            audioTumbleStrength: 2.8,
            audioTumbleFloor: 0.04,
            objectTransformEnabled: true,
            objectTransformSpeed: 0.45,
            objectTransformAmplitude: 0.6,
            objectTransformSource: 'stemBass',
            objectTransformStrength: 0.8,
            objectTransformFloor: 0.05,
        }
    },
    {
        name: 'ambient-pulse',
        label: 'Ambient Pulse',
        description: 'Low continuous motion for slower or softer tracks.',
        analysis: {
            wiggleEffectScale: 1,
            tumbleEffectScale: 1,
            fftSize: 2048,
            analysisSampleRate: 22050,
            bandNormalizationGain: 8,
            amplitudeAttackMs: 25,
            amplitudeReleaseMs: 260,
            bandAttackMs: 30,
            bandReleaseMs: 320,
            beatAttackMs: 10,
            beatReleaseMs: 260,
            dominantFrequencyAttackMs: 30,
            dominantFrequencyReleaseMs: 220,
            beatThreshold: 1.25,
            beatSensitivity: 8,
            beatBaselineMs: 320,
        },
        animation: {
            atomWiggleEnabled: true,
            wiggleMode: 'position',
            wiggleSpeed: 4.2,
            wiggleAmplitude: 0.95,
            wiggleFrequency: 0.12,
            instanceTumbleEnabled: false,
            tumbleSpeed: 0.8,
            tumbleAmplitude: 2.2,
            tumbleFrequency: 0.16,
            audioWiggleSource: 'midsTreble',
            audioWiggleStrength: 1.35,
            audioWiggleFloor: 0.22,
            audioTumbleSource: 'amplitude',
            audioTumbleStrength: 1.4,
            audioTumbleFloor: 0.18,
            objectTransformEnabled: true,
            objectTransformSpeed: 0.45,
            objectTransformAmplitude: 1.35,
            objectTransformSource: 'midsTreble',
            objectTransformStrength: 1.25,
            objectTransformFloor: 0.18,
        }
    },
    {
        name: 'performance',
        label: 'Performance',
        description: 'Lower-cost audio motion with tumble emphasized and wiggle mostly disabled.',
        analysis: {
            wiggleEffectScale: 1,
            tumbleEffectScale: 1.15,
            fftSize: 1024,
            analysisSampleRate: 22050,
            bandNormalizationGain: 9,
            amplitudeAttackMs: 15,
            amplitudeReleaseMs: 160,
            bandAttackMs: 20,
            bandReleaseMs: 220,
            beatAttackMs: 0,
            beatReleaseMs: 180,
            dominantFrequencyAttackMs: 15,
            dominantFrequencyReleaseMs: 140,
            beatThreshold: 1.16,
            beatSensitivity: 10,
            beatBaselineMs: 220,
        },
        animation: {
            atomWiggleEnabled: false,
            wiggleMode: 'position',
            wiggleSpeed: 5,
            wiggleAmplitude: 0,
            wiggleFrequency: 0.16,
            instanceTumbleEnabled: true,
            tumbleSpeed: 0.95,
            tumbleAmplitude: 5.5,
            tumbleFrequency: 0.18,
            tumbleTranslationMode: 'axis',
            tumbleAxisSource: 'assembly',
            tumbleAxis: 'z',
            audioWiggleSource: 'off',
            audioWiggleStrength: 0,
            audioWiggleFloor: 0,
            audioTumbleSource: 'bass',
            audioTumbleStrength: 2.8,
            audioTumbleFloor: 0.14,
        }
    },
    {
        name: 'full-spectrum',
        label: 'Full Spectrum',
        description: 'Broad energy response with stronger mids and highs.',
        analysis: {
            wiggleEffectScale: 1,
            tumbleEffectScale: 1,
            fftSize: 1024,
            analysisSampleRate: 0,
            bandNormalizationGain: 11,
            amplitudeAttackMs: 10,
            amplitudeReleaseMs: 150,
            bandAttackMs: 12,
            bandReleaseMs: 200,
            beatAttackMs: 0,
            beatReleaseMs: 200,
            dominantFrequencyAttackMs: 10,
            dominantFrequencyReleaseMs: 120,
            beatThreshold: 1.12,
            beatSensitivity: 12,
            beatBaselineMs: 220,
        },
        animation: {
            atomWiggleEnabled: true,
            wiggleMode: 'position',
            wiggleSpeed: 7.5,
            wiggleAmplitude: 0.9,
            wiggleFrequency: 0.2,
            instanceTumbleEnabled: true,
            tumbleSpeed: 1.1,
            tumbleAmplitude: 5,
            tumbleFrequency: 0.2,
            audioWiggleSource: 'midsTreble',
            audioWiggleStrength: 1.55,
            audioWiggleFloor: 0.12,
            audioTumbleSource: 'mix',
            audioTumbleStrength: 1.7,
            audioTumbleFloor: 0.06,
            objectTransformEnabled: true,
            objectTransformSpeed: 0.7,
            objectTransformAmplitude: 0.9,
            objectTransformSource: 'midsTreble',
            objectTransformStrength: 1,
            objectTransformFloor: 0.1,
            objectTransformMode: 'spectral',
        }
    },
    {
        name: 'heartbeat',
        label: 'Heartbeat',
        description: 'The all-rounder for any music: the kick and the beat burst the capsid along its symmetry axes; the mids and treble sway the atoms and glow the surface (a Log curve lifts quiet music), and the mids zoom the camera. A sway locked to the tempo keeps time through a quiet passage (and rests where the beat is not steady). The other instruments and the voice add to the sway and the glow when Stem Separation is on.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        routes: () => [
            /** MilkDrop: a small, slow motion for the sustained part and a fast one for the hit (Geiss, https://www.geisswerks.com/milkdrop/milkdrop_preset_authoring.html, seen 2026-11-28). The sustained part reads a band through a Log curve: the song-relative loudness clamps at twice its average and sat at that clamp 10-82 % of the music on the scored clips */
            ...hitRoutes('symAxis', 5, 220),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.12, releaseMs: 500 }),
            createAudioRoute({ enabled: true, source: 'stemOther', mode: 'level', target: 'wiggle', gain: 1, floor: 0, releaseMs: 350 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'illumination', gain: 0.5, floor: 0, releaseMs: 500 }),
            createAudioRoute({ enabled: true, source: 'stemVocals', mode: 'level', target: 'illumination', gain: 0.4, floor: 0, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.7, floor: 0, releaseMs: 500 }),
            /** a sway locked to the tempo: it keeps time through a breakdown (the tempo is held when the kick drops out) and reads 0 where no steady beat is found (audio-tempo.ts) */
            createAudioRoute({ enabled: true, source: 'beatLfo1', mode: 'level', target: 'wiggle', gain: 0.6, floor: 0, releaseMs: 80 }),
        ],
    },
    {
        name: 'club-pump',
        label: 'Club Pump',
        description: 'For a steady kick (techno, rock, pop): each kick bursts the symmetry axes and ducks every other motion, which swells back between kicks; the kick also flashes the background (at most 2.5 a second) the mids and treble sway the atoms, the mids push the surface along its normal and zoom the camera.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        routes: () => [
            /** sidechain compression: the kick keys a duck and the rest swells back in about half a beat (Brad Pack, Sonarworks 2020, https://www.sonarworks.com/blog/learn/sidechain-compression, seen 2026-11-28) */
            ...hitRoutes('symAxis', 7, 250),
            ...hitRoutes('duck', 0.6, 250),
            /** Ikeda's hard contrast (test pattern, https://special.ycam.jp/datamatics/en/testpattern.html, seen 2026-11-25), held to under three flashes a second (the app's channel enforces 400 ms between flashes) */
            ...hitRoutes('background', 1, 120, 0.3),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1.2, floor: 0.12, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'instanceNormal', gain: 1.5, floor: 0, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.8, floor: 0, releaseMs: 500 }),
        ],
    },
    {
        name: 'phrase-tour',
        label: 'Phrase Tour',
        description: 'The camera leads: it turns with the mids and treble, zooms with the mids, turns an eighth of a turn on the first beat of every fourth bar once a steady tempo is found (before that, on every 16th hit: kick, bass note or beat), and turns once more at each section (the last 1.5 s louder than the last 12 s: a build or a drop); the hues turn with the mids and treble, and once more through each section; the kick and the beat burst the symmetry axes; the mids and treble shimmer the atoms.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        routes: () => [
            /** big changes on phrases, not on every beat (DJ phrasing, https://cursa.app/en/page/dj-mixing-foundations-bars-phrasing-and-starting-on-the-one, seen 2026-11-25; Synesthesia Intensity, https://app.synesthesia.live/docs/ssf/audio_uniforms.html, seen 2026-11-28) */
            ...hitRoutes('symAxis', 3.5, 250),
            /** a section (the loudness over the last 1.5 s against the last 12 s): one turn of the camera on the rise, the hues turn through it; the Hit threshold 0.4 lets the rise end well before the next drop, so it re-arms */
            /** the step on the bar (a tempo lock) or on every 16th hit (none) */
            ...hitRoutes('cameraStep', 1, 120),
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'cameraStepEach', gain: 1, floor: 0, releaseMs: 300, threshold: 0.4 }),
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'colorSpectrum', gain: 1, floor: 0, releaseMs: 4000, attackMs: 400 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'cameraSpin', gain: 0.5, floor: 0.08, releaseMs: 500 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.8, floor: 0, releaseMs: 500 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'colorSpectrum', gain: 0.6, floor: 0, releaseMs: 500 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.1, releaseMs: 400 }),
        ],
    },
    {
        name: 'parts-tower',
        label: 'Parts tower',
        description: 'Every part of the scene flies, at its real size, to a tower beside it, holds, and flies back, round and round; the loudness sets its pace (slower in quiet, up to twice as fast in loud passages), a section rise kicks it up; the kick bursts the symmetry axes and the mids and treble shimmer the atoms on top of the loop.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        loop: { kind: 'tower' },
        routes: () => [
            /** the loop always runs; its drive sets the speed both ways (0.5x quiet, 2x loud): the loudness sets the pace, a section rise (a build or a drop) kicks it up for a few seconds */
            createAudioRoute({ enabled: true, source: 'amplitude', mode: 'level', target: 'motionLoop', gain: 1.5, floor: 0.2, releaseMs: 800, attackMs: 200 }),
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'motionLoop', gain: 3, floor: 0, releaseMs: 3000, attackMs: 300 }),
            ...hitRoutes('symAxis', 3.5, 250),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.1, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.5, floor: 0, releaseMs: 500 }),
        ],
    },
    {
        name: 'parts-vortex',
        label: 'Parts vortex',
        description: 'Every part swirls round an axis through the scene like a particle in a vortex (fast in the core, slower outside), spirals out and up, and unwinds back, round and round; the loudness sets its pace (slower in quiet, up to twice as fast in loud passages), a section rise kicks it up; the kick bursts the symmetry axes and the mids and treble shimmer the atoms on top of the loop.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        loop: { kind: 'vortex' },
        routes: () => [
            /** the loop always runs; its drive sets the speed both ways (0.5x quiet, 2x loud): the loudness sets the pace, a section rise (a build or a drop) kicks it up for a few seconds */
            createAudioRoute({ enabled: true, source: 'amplitude', mode: 'level', target: 'motionLoop', gain: 1.5, floor: 0.2, releaseMs: 800, attackMs: 200 }),
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'motionLoop', gain: 3, floor: 0, releaseMs: 3000, attackMs: 300 }),
            ...hitRoutes('symAxis', 3.5, 250),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.1, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.5, floor: 0, releaseMs: 500 }),
        ],
    },
    {
        name: 'parts-gravity',
        label: 'Parts gravity',
        description: 'Every part falls to a floor below the scene, one shelf after another, bounces, and rises back up, round and round; the loudness sets its pace (slower in quiet, up to twice as fast in loud passages), a section rise kicks it up; the kick bursts the symmetry axes and the mids and treble shimmer the atoms on top of the loop.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        loop: { kind: 'gravity' },
        routes: () => [
            /** the loop always runs; its drive sets the speed both ways (0.5x quiet, 2x loud): the loudness sets the pace, a section rise (a build or a drop) kicks it up for a few seconds */
            createAudioRoute({ enabled: true, source: 'amplitude', mode: 'level', target: 'motionLoop', gain: 1.5, floor: 0.2, releaseMs: 800, attackMs: 200 }),
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'motionLoop', gain: 3, floor: 0, releaseMs: 3000, attackMs: 300 }),
            ...hitRoutes('symAxis', 3.5, 250),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.1, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.5, floor: 0, releaseMs: 500 }),
        ],
    },
    {
        name: 'parts-attract',
        label: 'Parts attract',
        description: 'A point moves through the scene and pulls every part toward it (they speed up, drag, pile up around it and scatter as it moves on), then a spring brings them all home, round and round; the loudness sets its pace and its pull (slower and gentler in quiet, up to twice as fast and as hard in loud passages), a section rise pulls harder; the kick bursts the symmetry axes and the mids and treble shimmer the atoms on top of the loop.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        loop: { kind: 'attract' },
        routes: () => [
            /** the loop always runs; its drive sets the speed both ways (0.5x quiet, 2x loud), and the pull's gain is the speed: a section rise (a build or a drop) pulls twice as hard for a few seconds */
            createAudioRoute({ enabled: true, source: 'amplitude', mode: 'level', target: 'motionLoop', gain: 1.5, floor: 0.2, releaseMs: 800, attackMs: 200 }),
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'motionLoop', gain: 3, floor: 0, releaseMs: 3000, attackMs: 300 }),
            ...hitRoutes('symAxis', 3.5, 250),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.1, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.5, floor: 0, releaseMs: 500 }),
        ],
    },
    {
        name: 'parts-shape',
        label: 'Parts shape',
        description: 'Every part flies, at its real size and never mirrored, into a shape facing the camera (a heart, a star, a smiley, a face, a word, or a picture you load), holds it while the beat shakes it, and flies home, round and round; the loudness sets its pace (slower in quiet, up to twice as fast in loud passages), a section rise kicks it up; the kick bursts the symmetry axes and the mids and treble shimmer the atoms on top of the loop.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        loop: { kind: 'shape' },
        routes: () => [
            /** the loop always runs; its drive sets the speed both ways (0.5x quiet, 2x loud): the loudness sets the pace, a section rise (a build or a drop) kicks it up for a few seconds */
            createAudioRoute({ enabled: true, source: 'amplitude', mode: 'level', target: 'motionLoop', gain: 1.5, floor: 0.2, releaseMs: 800, attackMs: 200 }),
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'motionLoop', gain: 3, floor: 0, releaseMs: 3000, attackMs: 300 }),
            ...hitRoutes('symAxis', 3.5, 250),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.1, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.5, floor: 0, releaseMs: 500 }),
        ],
    },
    {
        name: 'parts-cycle',
        label: 'Parts cycle',
        description: 'Every part runs the tower, the vortex, the fall, the attract and the shape in turn, one round each, switching where all are home; the loudness sets its pace (slower in quiet, up to twice as fast in loud passages), a section rise kicks it up; the kick bursts the symmetry axes and the mids and treble shimmer the atoms on top of the loop.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        loop: { kind: 'cycle' },
        routes: () => [
            /** the loop always runs; its drive sets the speed both ways (0.5x quiet, 2x loud): the loudness sets the pace, a section rise (a build or a drop) kicks it up for a few seconds */
            createAudioRoute({ enabled: true, source: 'amplitude', mode: 'level', target: 'motionLoop', gain: 1.5, floor: 0.2, releaseMs: 800, attackMs: 200 }),
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'motionLoop', gain: 3, floor: 0, releaseMs: 3000, attackMs: 300 }),
            ...hitRoutes('symAxis', 3.5, 250),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.1, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.5, floor: 0, releaseMs: 500 }),
        ],
    },
    {
        name: 'soft-focus',
        label: 'Soft Focus',
        description: 'For music with no hard hits (ambient, classical, speech): everything follows the music slowly (it swells in over a few tenths of a second, never snaps): the treble and mids sway the atoms, glow the surface and run a wave over the copies, the mids drift the whole object and rock the camera. Hard hits only touch the symmetry axes lightly.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        routes: () => [
            /** kynd's liquid reading: slow lags and no hard hits (Sawako videos, https://www.vice.com/en/article/watch-code-generated-watercolors-flow-over-tranquil-tunes/, seen 2026-11-25); TouchDesigner: a lag of 0.1-0.2 s for slow motion (https://yuazi.github.io/_y_usagewiki/touchdesigner/05_Connectivity_and_Shaders/Audio-Reactivity, seen 2026-11-28) */
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1.4, floor: 0.15, releaseMs: 500, attackMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'object', gain: 0.9, floor: 0, releaseMs: 500, attackMs: 400 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'illumination', gain: 0.6, floor: 0, releaseMs: 500, attackMs: 400 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraRock', gain: 0.5, floor: 0, releaseMs: 500, attackMs: 400 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'instanceWave', gain: 3, floor: 0, releaseMs: 800, attackMs: 500 }),
            ...hitRoutes('symAxis', 2.5, 400, 0.5),
        ],
    },
    {
        name: 'spectral-garden',
        label: 'Spectral Garden',
        description: 'Melody and colour: the mids and treble run a wave over the copies, the pitch of the melody turns the hues, the kick and the beat make the surface breathe along its normal, the voice lights it (with Stem Separation on), the mids and treble sway the atoms and turn the camera slowly.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        routes: () => [
            /** Synesthesia: level for the sustained, hits for the accent, a clock that runs faster when loud (https://app.synesthesia.live/docs/ssf/audio_uniforms.html, seen 2026-11-28); the camera spin is that clock */
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'instanceWave', gain: 4, floor: 0, releaseMs: 600 }),
            /** the hue follows the melody: the pitch reads 0.2 an octave, so a gain of 2.5 is 0.5 drive an octave, an eighth of a turn (the hue is a quarter turn per unit of drive, less per 20 Å cell); it glides up over 250 ms and down over 800 */
            createAudioRoute({ enabled: true, source: 'dominantFrequency', mode: 'level', target: 'colorSpectrum', gain: 2.5, floor: 0, releaseMs: 800, attackMs: 250 }),
            ...hitRoutes('instanceNormal', 2, 250),
            createAudioRoute({ enabled: true, source: 'stemVocals', mode: 'level', target: 'illumination', gain: 0.6, floor: 0, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'illumination', gain: 0.4, floor: 0, releaseMs: 500 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.1, releaseMs: 500 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'cameraSpin', gain: 0.3, floor: 0.05, releaseMs: 500 }),
        ],
    },
    {
        name: 'tower-rise',
        label: 'Tower Rise',
        description: 'The structure of the song sets the pace of the Tower loop: the parts always fly, at their real size, to a tower beside the scene and back, slowly in steady music; at a build or a drop (the last 1.5 s louder than the last 12 s; a small swell does nothing) the loop speeds up to twice as fast for a few seconds, and the hues turn through the section; between, the beat and the kick burst the symmetry axes, the mids and treble sway the atoms (a floor keeps them moving in quiet passages) and the mids zoom the camera.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        loop: { kind: 'tower' },
        routes: () => [
            /** a structural change for a section, filters and hits for the notes (Dzwonczyk 2024, §3.1 and §4); the section marked by a move and a colour (Temple 2020). The threshold 0.6 rescales the rise (gain 1.3 reaches the tower at 0.91 of a full rise: it takes about a doubling of the loudness, a x1.5 swell does nothing); the floor stays 0, any motion-loop amplitude above 1e-3 opens the culling of every part */
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'motionLoop', gain: 1.3, floor: 0, releaseMs: 3000, attackMs: 1200, threshold: 0.6 }),
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'colorSpectrum', gain: 1, floor: 0, releaseMs: 5000, attackMs: 600 }),
            ...hitRoutes('symAxis', 4.5, 240),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.12, releaseMs: 450 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'illumination', gain: 0.4, floor: 0, releaseMs: 500 }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', curve: 'log', target: 'cameraZoom', gain: 0.5, floor: 0, releaseMs: 500 }),
        ],
    },
    {
        name: 'section-palette',
        label: 'Section Palette',
        description: 'The colours change with the sections: the Mol* colour theme steps to the next one at each build and each break (the loudness over the last 1.5 s against the last 12 s rises or falls), never on a beat, at most every 3 s (a swap rebuilds the colours: a short hitch); the pitch of the melody turns the hues, the mids and treble (and the voice, with Stem Separation on) glow the surface and the sway keeps a floor; the beat bursts the symmetry axes lightly. Needs the colour theme route in Cycle (the default) and a song with sections: steady music keeps its first theme.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        routes: () => [
            /** the theme is an early, structural effect: one swap per section, the edge of the drive (Cycle fires when it passes 0.5 after falling under 0.25, so a short release; gain 2 on a rise rescaled by the threshold 0.4 reaches 0.5 at a quarter of a full rise) */
            createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'colorTheme', gain: 2, floor: 0, releaseMs: 200, threshold: 0.4 }),
            createAudioRoute({ enabled: true, source: 'sectionFall', mode: 'level', target: 'colorTheme', gain: 2, floor: 0, releaseMs: 200, threshold: 0.4 }),
            /** the note layer: filters for notes (Dzwonczyk 2024, §3.1): the hue follows the melody, the surface glows with the loudness */
            createAudioRoute({ enabled: true, source: 'dominantFrequency', mode: 'level', target: 'colorSpectrum', gain: 2.5, floor: 0, releaseMs: 800, attackMs: 250 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'illumination', gain: 0.5, floor: 0, releaseMs: 500 }),
            createAudioRoute({ enabled: true, source: 'stemVocals', mode: 'level', target: 'illumination', gain: 0.5, floor: 0, releaseMs: 400 }),
            createAudioRoute({ enabled: true, source: 'midsTreble', mode: 'level', curve: 'log', target: 'wiggle', gain: 1, floor: 0.12, releaseMs: 450 }),
            ...hitRoutes('symAxis', 2.5, 240),
        ],
    },
    {
        name: 'steady-hits',
        label: 'Steady & Hits',
        description: 'Works with Stem Separation off: a steady layer (the sway and the glow follow the music, with a floor; the camera turns slowly with the loudness) with a wave over the copies on the note onsets of the melody, and over it only the strong hits: the strongest onsets of the music (the kick and bass-note events with Stem Separation on) burst the capsid along its symmetry axes, the biggest motion, about a quarter of the time with Stem Separation off. The stems, when on, replace the band stand-ins of the sway, the wave, the glow and the camera.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        routes: () => [
            /** rarer events, bigger effect (Temple 2020, Table 3) over a steady reactive base (Correia 2012, §2.1); Ludo's viruspump split: hits to the symmetry axes, other to the sway, voice to the glow and the camera. A Hit threshold on a Level of the flux (0.7) lets only the strongest onsets through (on an Onset-mode route the peak-normalized rise reads 1 on most beats, whatever the threshold: measured, progress/2026-12-01-routes-night.md); with a model the kick and bass-note events take over and the flux stand-in rests */
            createAudioRoute({ enabled: true, source: 'stemKick', mode: 'level', target: 'symAxis', gain: 16, floor: 0, releaseMs: 260, threshold: 0.5 }),
            createAudioRoute({ enabled: true, source: 'stemBassNote', mode: 'level', target: 'symAxis', gain: 4, floor: 0, releaseMs: 220, threshold: 0.5 }),
            createAudioRoute({ enabled: true, source: 'onsetFlux', mode: 'level', target: 'symAxis', gain: 18, floor: 0, releaseMs: 260, threshold: 0.7, standIn: true }),
            createAudioRoute({ enabled: true, source: 'stemOther', mode: 'level', target: 'wiggle', gain: 2, floor: 0.2, releaseMs: 350, noStemsSource: 'harmonic' }),
            createAudioRoute({ enabled: true, source: 'stemOther', mode: 'onset', target: 'instanceWave', gain: 4, floor: 0, releaseMs: 400, threshold: 0.5, noStemsSource: 'harmonic' }),
            createAudioRoute({ enabled: true, source: 'stemVocals', mode: 'level', target: 'illumination', gain: 0.9, floor: 0.08, releaseMs: 400, noStemsSource: 'songLoudnessSoft' }),
            createAudioRoute({ enabled: true, source: 'stemVocals', mode: 'level', curve: 'exp', target: 'cameraSpin', gain: 2.5, floor: 0, releaseMs: 300, noStemsSource: 'songLoudnessSoft' }),
        ],
    },
    {
        name: 'lpump',
        label: 'Lpump',
        description: 'Ludo\'s pump2, the routing the page opens on: the kick bursts the capsid along its symmetry axes, bass hits light it, hits of the other instruments run a wave over the copies, the voice hits turn the hues. Needs Stem Separation on.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        routes: () => routesFromDrafts(LpumpRouteDrafts),
    },
    {
        name: 'viruspump',
        label: 'Viruspump',
        description: 'Ludo\'s MyRouting: drum and bass hits burst the capsid hard along its symmetry axes, the other instruments wiggle the atoms and their hits turn the hues, the voice lights the surface and spins the camera. Needs Stem Separation on.',
        analysis: BurstAnalysis,
        animation: BurstMotion,
        routes: () => routesFromDrafts(ViruspumpRouteDrafts),
    },
] as const;

function toRouteSource(source: AudioReactiveSourceName): AudioRouteSource | undefined {
    switch (source) {
        case 'off': return undefined;
        case 'peakAmplitude': case 'mix': return 'amplitude';
        case 'dominantFrequency': return 'dominantFrequency';
        default: return source;
    }
}

/** the motion switch (an AnimationProps flag) a route target needs on to move anything; instanceWave and the rest need none */
export const MotionFlagOfTarget: Partial<Record<AudioRouteTarget, 'atomWiggleEnabled' | 'instanceTumbleEnabled' | 'objectTransformEnabled'>> = {
    wiggle: 'atomWiggleEnabled',
    symAxis: 'instanceTumbleEnabled',
    instanceRandom: 'instanceTumbleEnabled',
    instanceAxis: 'instanceTumbleEnabled',
    instanceNormal: 'instanceTumbleEnabled',
    object: 'objectTransformEnabled',
};

/**
 * A preset's routes: its own, or made from its animation's audio sources (the presets from before the routing): the
 * wiggle source to the wiggle, the tumble source to the symmetry axes, an axis or random by its translation mode, the
 * object source to the whole object
 */
export function getPresetRoutes(preset: AudioReactivePresetDefinition): AudioRoute[] {
    /** no route on a motion the preset turns off: it would move nothing (the defaults: wiggle and tumble on, object off) */
    const a = preset.animation;
    const on = { atomWiggleEnabled: a.atomWiggleEnabled !== false, instanceTumbleEnabled: a.instanceTumbleEnabled !== false, objectTransformEnabled: a.objectTransformEnabled === true };
    const moves = (r: AudioRoute) => { const flag = MotionFlagOfTarget[r.target]; return !flag || on[flag]; };
    if (preset.routes) return preset.routes().filter(moves);
    const routes: AudioRoute[] = [];
    const add = (source: AudioReactiveSourceName | undefined, target: AudioRouteTarget, gain = 1, floor = 0, mode: 'level' | 'onset' = 'level') => {
        const s = source && toRouteSource(source);
        if (!s) return;
        routes.push(createAudioRoute({ enabled: true, source: s, mode, target, gain, floor, releaseMs: 200 }));
    };
    add(a.audioWiggleSource, 'wiggle', a.audioWiggleStrength, a.audioWiggleFloor);
    const tumbleTarget: AudioRouteTarget = a.tumbleTranslationMode === 'axis'
        ? (a.tumbleAxisSource === 'assembly' ? 'symAxis' : 'instanceAxis')
        : 'instanceRandom';
    /** the old symmetry-axis motion was also multiplied by the bass: a bass route alongside */
    if (tumbleTarget === 'symAxis') {
        add(a.audioTumbleSource, tumbleTarget, (a.audioTumbleStrength ?? 1) * 0.5, a.audioTumbleFloor);
        add('bass', 'symAxis', 0.8);
    } else {
        add(a.audioTumbleSource, tumbleTarget, a.audioTumbleStrength, a.audioTumbleFloor);
    }
    add(a.objectTransformSource, 'object', a.objectTransformStrength, a.objectTransformFloor);
    return routes.filter(moves);
}

export function getAudioReactivePreset(name: AudioReactivePresetName) {
    const preset = AudioReactivePresetDefinitions.find(p => p.name === name);
    if (!preset) throw new Error(`Unknown audio reactive preset '${name}'.`);
    return preset;
}
