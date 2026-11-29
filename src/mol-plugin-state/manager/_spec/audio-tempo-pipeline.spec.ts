/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The tempo through the real manager tick (the offline pipeline): kick tracks at 100, 120 and 140 BPM, a silence in the
 * middle, and the beat LFO and bar phase sources as the router gives them.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { getAudioReactivePreset } from '../../helpers/audio-reactive-presets';
import { createAudioRoute } from '../audio-routing';
import { TempoMinConfidence } from '../audio-tempo';
import { AudioSignal, runAudioPipeline } from './audio-pipeline-helper';
import { hasClips, loadClips } from './preset-score-clips';

const burst = getAudioReactivePreset('drums-bass-burst').analysis;

/** kicks every 60/bpm s from 0.25 s, none inside `gap` (seconds), like audio-pipeline-helper's */
function kicksAt(bpm: number, seconds: number, gap?: [number, number], sr = 48000): AudioSignal {
    const samples = new Float32Array(Math.round(seconds * sr));
    const kicksS: number[] = [];
    for (let k = 0.25; k < seconds - 0.12; k += 60 / bpm) {
        if (gap && k >= gap[0] && k < gap[1]) continue;
        kicksS.push(k);
        const s0 = Math.round(k * sr);
        for (let i = 0; i < 0.12 * sr && s0 + i < samples.length; i++) {
            const t = i / sr;
            samples[s0 + i] += 0.7 * Math.exp(-t / 0.04) * Math.sin(2 * Math.PI * (50 * t + 50 * 0.03 * (1 - Math.exp(-t / 0.03))));
        }
    }
    return { name: `kick${bpm}`, sampleRate: sr, samples, kicksS };
}

const lfoRoutes = () => [
    createAudioRoute({ enabled: true, source: 'beatLfo1', mode: 'level', target: 'wiggle', gain: 1, floor: 0, releaseMs: 0 }),
    createAudioRoute({ enabled: true, source: 'beatLfo2', mode: 'level', target: 'object', gain: 1, floor: 0, releaseMs: 0 }),
    createAudioRoute({ enabled: true, source: 'barPhase', mode: 'level', target: 'cameraStep', gain: 1, floor: 0, releaseMs: 0 }),
];

type Sample = { t: number, bpm: number, conf: number };

function run(signal: AudioSignal, frameMs = 16) {
    const samples: Sample[] = [];
    const trace = runAudioPipeline(signal, lfoRoutes(), {
        analysis: burst, frameMs,
        onFrame: f => {
            const tempo = f.manager.state.status.value.tempo;
            samples.push({ t: f.timeMs / 1000, bpm: tempo.bpm, conf: tempo.confidence });
        },
    });
    return { trace, samples };
}

describe('tempo through the manager', () => {
    for (const bpm of [100, 120, 140]) {
        it(`kicks at ${bpm} BPM: within 2 BPM after 6 s, the beat LFO peaks within a frame of the beat pulses`, () => {
            const signal = kicksAt(bpm, 24);
            const kicks = signal.kicksS ?? [];
            const { trace, samples } = run(signal);
            for (const s of samples.filter(s => s.t >= 6)) expect(Math.abs(s.bpm - bpm)).toBeLessThan(2);
            expect(samples[samples.length - 1].conf).toBeGreaterThan(TempoMinConfidence);
            // the LFO route (route 0, wiggle): near 1 on the frame the detector's pulse falls on, after 8 s
            const lfo = trace.routeValues[0];
            let pulses = 0, onBeat = 0;
            for (let i = 1; i < trace.count; i++) {
                if (trace.timeMs[i] < 8000) continue;
                // the frame each kick falls in (the detector's pulse comes on it or the next)
                for (const k of kicks) {
                    if (trace.timeMs[i - 1] / 1000 < k && trace.timeMs[i] / 1000 >= k) {
                        pulses++;
                        // the LFO peaks on the detection (one or two frames after the kick); within 2 frames of it >= 0.8
                        const near = Math.max(lfo[i], lfo[Math.min(trace.count - 1, i + 1)], lfo[Math.min(trace.count - 1, i + 2)]);
                        if (near > 0.8) onBeat++;
                    }
                }
            }
            expect(pulses).toBeGreaterThan(10);
            expect(onBeat / pulses).toBeGreaterThan(0.9);
        });
    }

    it('a 5 s silence in the middle: the tempo is held, the LFO runs on, and the kicks are on its peak again within 2 beats', () => {
        const bpm = 120;
        const signal = kicksAt(bpm, 30, [12, 17]);
        const { trace, samples } = run(signal);
        for (const s of samples.filter(s => s.t > 13 && s.t < 17)) {
            expect(Math.abs(s.bpm - bpm)).toBeLessThan(2);
            expect(s.conf).toBeGreaterThan(TempoMinConfidence);
        }
        // the LFO still swings through the gap
        let min = 1, max = 0;
        for (let i = 0; i < trace.count; i++) if (trace.timeMs[i] > 13000 && trace.timeMs[i] < 16500) { min = Math.min(min, trace.routeValues[0][i]); max = Math.max(max, trace.routeValues[0][i]); }
        expect(max).toBeGreaterThan(0.9);
        expect(min).toBeLessThan(0.2);
        // back: from the third kick after the gap, every kick on the peak
        const back = (signal.kicksS ?? []).filter(k => k >= 17.2);
        let onBeat = 0, n = 0;
        for (const k of back.slice(2, 14)) {
            const i = trace.timeMs.findIndex(t => t / 1000 >= k);
            n++;
            if (Math.max(trace.routeValues[0][i], trace.routeValues[0][i + 1], trace.routeValues[0][i + 2]) > 0.8) onBeat++;
        }
        expect(onBeat / n).toBeGreaterThan(0.9);
    });

    it('bar phase: a sawtooth that restarts every 4 beats (every 2 s at 120 BPM)', () => {
        const { trace } = run(kicksAt(120, 30));
        const bar = trace.routeValues[2];
        let wraps = 0, last = -1;
        for (let i = 0; i < trace.count; i++) {
            if (trace.timeMs[i] < 8000) continue;
            if (last >= 0 && bar[i] < last - 0.5) wraps++;
            last = bar[i];
        }
        // 22 s at 2 s a bar
        expect(wraps).toBeGreaterThanOrEqual(10);
        expect(wraps).toBeLessThanOrEqual(11);
    });

    it('no pulses: no tempo, every beat source reads 0', () => {
        const { trace, samples } = run({ name: 'silence', sampleRate: 48000, samples: new Float32Array(48000 * 10) });
        expect(samples[samples.length - 1].bpm).toBe(0);
        for (const r of trace.routeValues) for (let i = 0; i < trace.count; i++) expect(r[i]).toBe(0);
    });
});

/**
 * the scorer's local clips (PRESET_SCORE=1, see preset-score-clips.ts): a steady kick locks and matches the scorer's own tempo
 * (angine and vitalic ~115 BPM: it reads 116-117), ragtime does not lock (its pulses sit on the grid 24-51 % of the time:
 * without that gate it locked at 77, 116 and 156 BPM in turn)
 */
const clips = process.env.PRESET_SCORE && hasClips() ? describe : describe.skip;
clips('tempo on the local clips', () => {
    it('angine and vitalic lock near 116 BPM, Maple Leaf Rag and the spoken clips do not', () => {
        const share: Record<string, number> = {}, bpm: Record<string, number> = {};
        for (const c of loadClips()) {
            if (!['angine', 'vitalic', 'maple-leaf', 'momA', 'momD'].includes(c.name)) continue;
            let locked = 0, n = 0, last = 0;
            runAudioPipeline({ name: c.name, sampleRate: c.sampleRate, samples: c.samples }, lfoRoutes(), {
                analysis: burst, beatThreshold: 1.1, frameMs: 16,
                onFrame: f => {
                    const t = f.manager.state.status.value.tempo;
                    if (f.timeMs > 10000) { n++; if (t.locked) locked++; }
                    last = t.bpm;
                },
            });
            share[c.name] = locked / n;
            bpm[c.name] = last;
        }
        expect(share['angine']).toBeGreaterThan(0.9);
        expect(share['vitalic']).toBeGreaterThan(0.9);
        expect(Math.abs(bpm['angine'] - 116)).toBeLessThan(3);
        expect(Math.abs(bpm['vitalic'] - 116)).toBeLessThan(3);
        expect(share['maple-leaf']).toBeLessThan(0.1);
        expect(share['momA']).toBe(0);
        expect(share['momD']).toBeLessThan(0.1);
    });
});
