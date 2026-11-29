/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The clips the preset scorer reads, from a local folder (PRESET_CLIPS, default /tmp/votr-presets-clips: 60 s of each,
 * mono float32 little-endian at 44.1 kHz, made with ffmpeg; the radio recordings stay local and are never committed),
 * two synthetic stretches (an ambient pad, a speech-like babble), and angine's study stems for the with-stems pass.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as fs from 'fs';
import * as path from 'path';
import { StemFftSize, StemHop, periodicHann } from '../audio-stems/dsp';
import { StemSeparator } from '../audio-stems/stem-separator';
import { StemWorkerEvents } from '../audio-stems/stem-worker-protocol';
import { AudioRoute } from '../audio-routing';
import { AudioReactiveAnimationManagerValues } from '../audio-reactive-animation';
import { mulberry32, runAudioPipeline } from './audio-pipeline-helper';
import { ScoreClip } from './preset-score';

export const ClipSampleRate = 44100;
export const ClipsDir = process.env.PRESET_CLIPS ?? '/tmp/votr-presets-clips';
/** stem-study's reference (kicks of angine, their dB) and the stems cut to the same 60 s, if present */
export const StudyRef = process.env.STEM_STUDY_REF ?? path.join(process.env.HOME ?? '', 'molstar-votr-lanes/stem-study/data/ref.json');
export const ClipOffsetS = 30; // angine's stems and kicks are cut 30..90 s

export const hasClips = () => fs.existsSync(path.join(ClipsDir, 'angine.f32'));

export function readMono(file: string): Float32Array {
    const b = fs.readFileSync(file);
    return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}

/** a pad: three slowly swelling chords, no onsets, no bass below 110 Hz */
export function ambientPad(sr = ClipSampleRate, seconds = 60): ScoreClip {
    const samples = new Float32Array(Math.round(seconds * sr));
    const chords = [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 311.1]];
    for (let i = 0; i < samples.length; i++) {
        const t = i / sr, chord = chords[Math.floor(t / 15) % 4];
        const swell = 0.5 - 0.5 * Math.cos(2 * Math.PI * (t % 15) / 15);
        let v = 0;
        for (const f of chord) v += Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * 2 * f * t + 1);
        samples[i] = 0.08 * (0.3 + swell) * v;
    }
    return { name: 'ambient', sampleRate: sr, samples };
}

/** speech-like: syllables at ~4 Hz in phrases with pauses, a 120 Hz voiced source through two formants, no bass */
export function speechBabble(sr = ClipSampleRate, seconds = 60): ScoreClip {
    const samples = new Float32Array(Math.round(seconds * sr));
    const rnd = mulberry32(99);
    let lp1 = 0, lp2 = 0, b1 = 0, b2 = 0;
    let syllable = 0, f0 = 120;
    for (let i = 0; i < samples.length; i++) {
        const t = i / sr;
        const phrase = (t % 4) < 2.8; // 2.8 s of talk, 1.2 s of pause
        const ph = (t * 4.2) % 1;
        if (ph < 1 / sr * 4.2) { syllable = 0.5 + rnd(); f0 = 100 + 40 * rnd(); }
        const env = phrase ? Math.pow(Math.sin(Math.PI * ph), 1.5) * syllable : 0;
        const src = Math.sin(2 * Math.PI * f0 * t) + 0.5 * Math.sin(2 * Math.PI * 2 * f0 * t) + 0.3 * (rnd() * 2 - 1);
        // two resonators near 600 and 1800 Hz
        b1 += (src - lp1) * 0.12; lp1 += b1 * 0.12 + (src - lp1) * 0.02; b1 *= 0.96;
        b2 += (src - lp2) * 0.35; lp2 += b2 * 0.35 + (src - lp2) * 0.05; b2 *= 0.9;
        samples[i] = 0.25 * env * (lp1 + 0.6 * lp2) + 0.002 * (rnd() * 2 - 1);
    }
    return { name: 'speech', sampleRate: sr, samples };
}

export function loadClips(): ScoreClip[] {
    const study = fs.existsSync(StudyRef) ? JSON.parse(fs.readFileSync(StudyRef, 'utf8')) as { kicks: number[], kickDb: number[] } : undefined;
    const names: [string, string][] = [['angine', 'angine'], ['vitalic', 'vitalic'], ['mapleleaf', 'maple-leaf'], ['fip', 'fip'], ['plusfm', 'plusfm'], ['momA', 'momA'], ['momB', 'momB'], ['momC', 'momC'], ['momD', 'momD']];
    const clips: ScoreClip[] = [];
    for (const [file, name] of names) {
        const f = path.join(ClipsDir, file + '.f32');
        if (!fs.existsSync(f)) continue;
        const clip: ScoreClip = { name, sampleRate: ClipSampleRate, samples: readMono(f) };
        if (name === 'angine' && study) {
            const keep = study.kicks.map((k, i) => [k - ClipOffsetS, study.kickDb[i]] as const).filter(([t]) => t > 0 && t < 60);
            clip.refOnsetsS = keep.map(k => k[0]); clip.refStrength = keep.map(k => k[1]);
        }
        clips.push(clip);
    }
    clips.push(ambientPad(), speechBabble());
    return clips;
}

// ---- with stems: angine's study stems (HTDemucs reference separation) through a real StemSeparator ----

const StemNames = ['drums', 'bass', 'other', 'vocals'] as const;
export const hasStems = () => fs.existsSync(path.join(ClipsDir, 'stems', 'vocals.f32')) && fs.existsSync(StudyRef);

/**
 * Runs `routes` on angine's 60 s (30..90 s) with the stem path: the study's stems' energies framed as the worker frames
 * them, fed to a real StemSeparator, the stem events from the study's reference (kicks with their dB; snare/hat hits
 * and bass notes have no dB in it, so each reads its stem's energy at that time), delay 1 s (60 frames at 60 fps).
 */
export function runAngineWithStems(clip: ScoreClip, routes: readonly AudioRoute[], analysis: Partial<AudioReactiveAnimationManagerValues>) {
    const SR = ClipSampleRate, D = 1, FrameMs = 1000 / 60;
    const read = (n: string) => {
        const f = readMono(path.join(ClipsDir, 'stems', n + '.f32'));
        const len = f.length / 2, l = new Float32Array(len), r = new Float32Array(len);
        for (let i = 0; i < len; i++) { l[i] = f[2 * i]; r[i] = f[2 * i + 1]; }
        return { l, r };
    };
    const hann2 = Float64Array.from(periodicHann(StemFftSize), w => w * w);
    const N = clip.samples.length, le = Math.ceil(N / StemHop);
    const energies: Record<string, Float32Array> = {};
    for (const s of StemNames) {
        const { l, r } = read(s);
        const e = new Float32Array(le);
        for (let t = 0; t < le; t++) {
            const from = t * StemHop + StemHop / 2 - StemFftSize / 2;
            let sum = 0, weight = 0;
            for (let j = Math.max(0, -from), j1 = Math.min(StemFftSize, N - from); j < j1; j++) { const i = from + j; sum += hann2[j] * (l[i] * l[i] + r[i] * r[i]); weight += hann2[j]; }
            e[t] = weight > 0 ? sum * StemHop / weight : 0;
        }
        energies[s] = e;
    }
    const stemTimes = Float64Array.from({ length: le }, (_, t) => (t * StemHop + StemHop / 2) / SR);
    const sep = new StemSeparator({} as AudioContext, {} as AudioNode, {} as ConstructorParameters<typeof StemSeparator>[2], () => { }) as unknown as { model: string, epoch: number, onWorkerMessage(m: unknown): void, sample(t: number, dt: number, a: number, r: number): unknown };
    sep.model = 'htdemucs';
    let fed = 0;
    const chunk = Math.round(5 * SR / StemHop);
    const feedTo = (time: number) => {
        while (fed < le && stemTimes[fed] < time + 10) {
            const end = Math.min(le, fed + chunk);
            sep.onWorkerMessage({ type: 'stems', model: 'htdemucs', epoch: sep.epoch, times: stemTimes.slice(fed, end), computeMs: 1, audioMs: 1, energies: Object.fromEntries(StemNames.map(s => [s, energies[s].slice(fed, end)])) });
            fed = end;
        }
    };
    // the events: kicks (their dB); snare/hat hits and bass notes have no dB in the study, so each reads its stem's energy then
    const dbAt = (stem: string, t: number) => 10 * Math.log10(energies[stem][Math.min(le - 1, Math.max(0, Math.round(t * SR / StemHop - 0.5)))] + 1e-12);
    const study = JSON.parse(fs.readFileSync(StudyRef, 'utf8')) as { kicks: number[], kickDb: number[], snares: number[], bassNotes: number[] };
    const ev: [number, number, number][] = [];
    study.kicks.forEach((k, i) => { if (k - ClipOffsetS > 0 && k - ClipOffsetS < 60) ev.push([k - ClipOffsetS, study.kickDb[i], 0]); });
    study.snares.forEach(k => { if (k - ClipOffsetS > 0 && k - ClipOffsetS < 60) ev.push([k - ClipOffsetS, dbAt('drums', k - ClipOffsetS), 1]); });
    study.bassNotes.forEach(k => { if (k - ClipOffsetS > 0 && k - ClipOffsetS < 60) ev.push([k - ClipOffsetS, dbAt('bass', k - ClipOffsetS), 2]); });
    // the study's dB are not dBFS (the ring's loud floor is -30 dBFS): each kind's 99th percentile is put at -10 dBFS
    for (const kind of [0, 1, 2]) {
        const mine = ev.filter(e => e[2] === kind), sorted = mine.map(e => e[1]).sort((a, b) => a - b);
        const top = sorted[Math.floor(0.99 * (sorted.length - 1))] ?? 0;
        for (const e of mine) e[1] = e[1] - top - 10;
    }
    ev.sort((a, b) => a[0] - b[0]);
    const stemEvents: StemWorkerEvents = { from: 0, until: 1e6, times: Float64Array.from(ev, e => e[0]), dbfs: Float32Array.from(ev, e => e[1]), kinds: Uint8Array.from(ev, e => e[2]) };
    const songS = N / SR;
    return runAudioPipeline({ name: clip.name, sampleRate: SR, samples: clip.samples }, routes, {
        analysis, beatThreshold: 1.1, frameMs: FrameMs, durationS: songS + D, stemDelayS: D, stemModel: 'htdemucs', stemEvents,
        stemSample: (time, dtMs, a, r) => { feedTo(time); return sep.sample(time, dtMs, a, r) as ReturnType<NonNullable<Parameters<typeof runAudioPipeline>[2]>['stemSample'] & {}>; },
    });
}
