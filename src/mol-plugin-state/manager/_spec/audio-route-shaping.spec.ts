/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The route-shaping lane's tests: the pitch source, the soft song loudness, the section sources, the route's attack.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { createEmptyAudioReactiveFrame, DefaultAudioBandDefinitions } from '../audio-reactor';
import { AudioRouter, createAudioRoute } from '../audio-routing';
import { runAudioPipeline } from './audio-pipeline-helper';

const EmptyFrame = createEmptyAudioReactiveFrame(DefaultAudioBandDefinitions);
const stems = { drums: 0, bass: 0, other: 0, vocals: 0 };

describe('pitch source', () => {
    it('reads the dominant frequency on a log scale: A2 is 0, each octave a fifth, A7 and up 1, silence 0', () => {
        const router = new AudioRouter();
        const route = createAudioRoute({ enabled: true, source: 'dominantFrequency', mode: 'level', target: 'colorSpectrum', gain: 1, floor: 0, releaseMs: 0 });
        const read = (hz: number) => { router.update([route], { ...EmptyFrame, dominantFrequency: hz }, stems, 16); return router.drives.colorSpectrum; };
        expect(read(0)).toBe(0);
        expect(read(110)).toBe(0);
        expect(read(220)).toBeCloseTo(0.2);
        expect(read(440)).toBeCloseTo(0.4);
        expect(read(3520)).toBeCloseTo(1);
        expect(read(20000)).toBe(1);
    });

    it('follows a sine sweep through the real pipeline: up while the tone rises, in the right range', () => {
        const sr = 44100, seconds = 8;
        const samples = new Float32Array(sr * seconds);
        // 220 Hz to 1760 Hz over the clip, exponentially: three octaves
        let phase = 0;
        for (let i = 0; i < samples.length; i++) {
            const hz = 220 * Math.pow(8, i / samples.length);
            phase += 2 * Math.PI * hz / sr;
            samples[i] = 0.5 * Math.sin(phase);
        }
        const route = createAudioRoute({ enabled: true, source: 'dominantFrequency', mode: 'level', target: 'colorSpectrum', gain: 1, floor: 0, releaseMs: 0 });
        const trace = runAudioPipeline({ name: 'sweep', sampleRate: sr, samples }, [route], { frameMs: 1000 / 60 });
        const at = (s: number) => trace.drives.colorSpectrum[Math.round(s * 60)];
        // 220 Hz is 0.2, 440 Hz 0.4 (a third in), 880 Hz 0.6, 1760 Hz 0.8 (the end): an FFT bin is 21.5 Hz wide, so a loose bound
        expect(at(0.5)).toBeGreaterThan(0.15); expect(at(0.5)).toBeLessThan(0.3);
        expect(at(4)).toBeGreaterThan(0.45); expect(at(4)).toBeLessThan(0.65);
        expect(at(7.5)).toBeGreaterThan(0.7); expect(at(7.5)).toBeLessThan(0.85);
        expect(at(2)).toBeLessThan(at(4)); expect(at(4)).toBeLessThan(at(6));
    });
});
