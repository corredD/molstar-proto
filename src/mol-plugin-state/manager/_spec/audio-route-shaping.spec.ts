/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The route-shaping lane's tests: the pitch source, the soft song loudness, the section sources, the route's attack.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { createEmptyAudioReactiveFrame, DefaultAudioBandDefinitions } from '../audio-reactor';
import { AudioRouter, createAudioRoute, draftsFromRoutes, parseAudioRouting, routesFromDrafts, serializeAudioRouting } from '../audio-routing';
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

describe('soft song loudness', () => {
    const read = (amplitudes: number[], source: 'songLoudness' | 'songLoudnessSoft') => {
        const router = new AudioRouter();
        const route = createAudioRoute({ enabled: true, source, mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        const out: number[] = [];
        for (const amplitude of amplitudes) { router.update([route], { ...EmptyFrame, amplitude }, stems, 16); out.push(router.drives.cameraZoom); }
        return out;
    };

    it('a steady track reads 0.5; a 4x burst reads 0.8 where the old source is pinned at 1', () => {
        const steady = Array.from({ length: 600 }, () => 0.05);
        expect(read(steady, 'songLoudnessSoft')[599]).toBeCloseTo(0.5, 3);
        // 5 s of 0.05, then one frame at 4x: the 8 s average has moved about 0.03 % in the frame
        const burst = [...Array.from({ length: 300 }, () => 0.05), 0.2];
        expect(read(burst, 'songLoudnessSoft')[300]).toBeCloseTo(0.8, 2);
        expect(read(burst, 'songLoudness')[300]).toBe(1);
        // a 16x burst still has room
        expect(read([...burst.slice(0, 300), 0.8], 'songLoudnessSoft')[300]).toBeCloseTo(0.94, 2);
    });

    it('the old source reads exactly as before', () => {
        const router = new AudioRouter();
        const route = createAudioRoute({ enabled: true, source: 'songLoudness', mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        router.update([route], { ...EmptyFrame, amplitude: 0.06 }, stems, 16);
        expect(router.drives.cameraZoom).toBe(0.5);
    });
});

describe('section sources', () => {
    /** 20 s at `quiet`, then 20 s at `loud`, 16 ms frames: the rise and fall values by frame */
    function run(quiet: number, loud: number, heardAt?: (i: number) => boolean) {
        const router = new AudioRouter();
        const rise = createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        const fall = createAudioRoute({ enabled: true, source: 'sectionFall', mode: 'level', target: 'cameraSpin', gain: 1, floor: 0, releaseMs: 0 });
        const n = Math.round(40000 / 16), half = n / 2;
        const up: number[] = [], down: number[] = [];
        for (let i = 0; i < n; i++) {
            router.update([rise, fall], { ...EmptyFrame, amplitude: i < half ? quiet : loud }, stems, 16, heardAt ? heardAt(i) : true);
            up.push(router.drives.cameraZoom); down.push(router.drives.cameraSpin);
        }
        return { up, down, half };
    }

    it('quiet then loud: rest, a rise at the drop that falls back to rest, never a fall', () => {
        const { up, down, half } = run(0.02, 0.2);
        expect(Math.max(...up.slice(0, half))).toBe(0);
        // the drop: the short average is up within a second, the long one still low
        expect(up[half + 60]).toBeGreaterThan(0.9);
        // twenty seconds on, the long average has caught up halfway or more: the rise is a good way down (a Hit threshold of 0.4 reads 0)
        expect(up[up.length - 1]).toBeLessThan(0.45);
        expect(Math.max(...down)).toBe(0);
    });

    it('loud then quiet: a fall, never a rise', () => {
        const { up, down, half } = run(0.2, 0.02);
        expect(down[half + 60]).toBeGreaterThan(0.7);
        expect(Math.max(...up)).toBe(0);
    });

    it('a steady track reads 0 on both', () => {
        const { up, down } = run(0.1, 0.1);
        expect(Math.max(...up, ...down)).toBe(0);
    });

    it('the start of the music is not a drop: 0 for the first 4 s heard, even from a near-silent first frame', () => {
        const router = new AudioRouter();
        const rise = createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        const seen: number[] = [];
        for (let i = 0; i < 1000; i++) {
            router.update([rise], { ...EmptyFrame, amplitude: i === 0 ? 0.0001 : 0.3 }, stems, 16);
            seen.push(router.drives.cameraZoom);
        }
        expect(Math.max(...seen.slice(0, 249))).toBe(0);
        // once the warm-up is over the long average is the mean so far: no phantom rise after it either
        expect(Math.max(...seen.slice(250))).toBeLessThan(0.05);
    });

    it('a frame with no time passed never makes the averages NaN', () => {
        const router = new AudioRouter();
        const rise = createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        const frame = { ...EmptyFrame, amplitude: 0.1 };
        for (const dt of [0, 0, NaN, 16, 16]) router.update([rise], frame, stems, dt);
        for (let i = 0; i < 400; i++) router.update([rise], frame, stems, 16);
        expect(router.drives.cameraZoom).toBe(0);
    });

    it('a silent lead-in and a fade-in are not a drop: silence does not count toward the warm-up', () => {
        const router = new AudioRouter();
        const rise = createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        let max = 0;
        // 3 s of silence, a 1 s fade-in, 20 s of a steady tone
        for (let i = 0; i < 24 * 62.5; i++) {
            const t = i * 16 / 1000;
            const amplitude = t < 3 ? 0 : t < 4 ? 0.3 * (t - 3) : 0.3;
            router.update([rise], { ...EmptyFrame, amplitude }, stems, 16);
            max = Math.max(max, router.drives.cameraZoom);
        }
        // a fade-in is a little of a rise (its first quiet frames weigh on the average): under Phrase Tour's Hit threshold of 0.4, where without the fix it read 1
        expect(max).toBeLessThan(0.4);
    });

    it('silence in the middle of a song counts: the fall fires and the rise rests, and the loud return rises again', () => {
        const router = new AudioRouter();
        const rise = createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        const fall = createAudioRoute({ enabled: true, source: 'sectionFall', mode: 'level', target: 'cameraSpin', gain: 1, floor: 0, releaseMs: 0 });
        const at = (amplitude: number, ms: number) => { let up = 0, down = 0; for (let i = 0; i < ms / 16; i++) { router.update([rise, fall], { ...EmptyFrame, amplitude }, stems, 16); up = Math.max(up, router.drives.cameraZoom); down = Math.max(down, router.drives.cameraSpin); } return { up, down, endUp: router.drives.cameraZoom }; };
        at(0.1, 15000);
        const quiet = at(0, 8000);
        expect(quiet.down).toBeGreaterThan(0.9);
        expect(quiet.endUp).toBe(0);
        // the 12 s average has half forgotten the loud part: a clear rise, not the full one
        expect(at(0.1, 2000).up).toBeGreaterThan(0.4);
    });

    it('a route switched to another source and back starts its section averages again', () => {
        const router = new AudioRouter();
        const route = createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        const run = (r: typeof route, amplitude: number, ms: number) => { for (let i = 0; i < ms / 16; i++) router.update([r], { ...EmptyFrame, amplitude }, stems, 16); };
        run(route, 0.02, 16000);
        const mids = { ...route, source: 'mids' as const };
        run(mids, 0.2, 32000);
        run(route, 0.2, 2000);
        expect(router.drives.cameraZoom).toBe(0);
    });

    it('a pause does not read as a drop: the averages stand still while nothing is heard', () => {
        // quiet, 30 s of nothing heard (the amplitude still arrives, loud, as a delay line draining would), then quiet again
        const router = new AudioRouter();
        const rise = createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        const frame = (a: number) => ({ ...EmptyFrame, amplitude: a });
        for (let i = 0; i < 1000; i++) router.update([rise], frame(0.02), stems, 16, true);
        for (let i = 0; i < 2000; i++) router.update([rise], frame(0.2), stems, 16, false);
        router.update([rise], frame(0.02), stems, 16, true);
        expect(router.drives.cameraZoom).toBe(0);
    });
});

describe('section sources across a seek or a new song', () => {
    it('a seek restarts the section averages: quiet, a seek into a loud part, and no drop is read for the first 4 s', () => {
        // 12 s of a quiet tone, then a loud one
        const sr = 44100;
        const samples = new Float32Array(sr * 20);
        for (let i = 0; i < samples.length; i++) samples[i] = (i < 12 * sr ? 0.03 : 0.5) * Math.sin(2 * Math.PI * 440 * i / sr);
        const rise = createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'colorSpectrum', gain: 1, floor: 0, releaseMs: 0 });
        const loud = createAudioRoute({ enabled: true, source: 'amplitude', mode: 'level', target: 'cameraZoom', gain: 1, floor: 0, releaseMs: 0 });
        const run = (seekAt?: number) => runAudioPipeline({ name: 'seek', sampleRate: sr, samples }, [rise, loud], { frameMs: 1000 / 60, onFrame: ({ index, fire }) => {
            if (index === seekAt) fire('seeking');
            if (index === seekAt! + 1) fire('seeked');
        } });
        // the loud part's first frame at the router; with no seek it reads as a drop at once, a seek lands two frames before it
        const first = run();
        const loudAt = first.drives.cameraZoom.findIndex(v => v > 0.2);
        expect(loudAt).toBeGreaterThan(300);
        expect(Math.max(...first.drives.colorSpectrum.slice(loudAt, loudAt + 60))).toBeGreaterThan(0.9);
        const seeked = run(loudAt - 2).drives.colorSpectrum;
        // after the seek the next 3 s read 0 (the averages start again), instead of a drop at once
        expect(Math.max(...seeked.slice(loudAt - 1, loudAt + 3 * 60))).toBe(0);
    });
});

describe('attack on a route', () => {
    const make = (attackMs?: number, releaseMs = 300) => createAudioRoute({ enabled: true, source: 'mids', mode: 'level', target: 'cameraZoom', gain: 2, floor: 0, releaseMs, attackMs });
    const step = (route: ReturnType<typeof make>, bands: number[], dtMs: number) => {
        const router = new AudioRouter();
        return bands.map(mids => {
            router.update([route], { ...EmptyFrame, frequencyBands: { ...EmptyFrame.frequencyBands, mids } }, stems, dtMs);
            return router.drives.cameraZoom;
        });
    };

    it('attack 0, and a route made without one, give the same numbers exactly', () => {
        const bands = Array.from({ length: 400 }, (_, i) => Math.max(0, Math.sin(i / 7) * Math.sin(i / 31)));
        expect(step(make(0), bands, 16)).toEqual(step(make(), bands, 16));
        expect(step(make(), bands, 16).some(v => v > 0.5)).toBe(true);
    });

    it('attack 400 ms reaches 63 % of a step in 400 ms, at any frame step; the release is unchanged', () => {
        for (const dt of [8, 16, 33]) {
            const frames = Math.round(400 / dt), n = frames + 1;
            const up = step(make(400), Array.from({ length: n }, () => 1), dt);
            // the first frame already steps by one dt: after `frames` frames 400 ms have passed
            expect(up[frames - 1]).toBeCloseTo(2 * (1 - Math.exp(-1)), 1);
            expect(up[0]).toBeCloseTo(2 * (1 - Math.exp(-dt / 400)), 5);
        }
        // a fall still follows releaseMs alone: from 1 to 0 over 300 ms is 37 % left after 300 ms
        const bands = [...Array.from({ length: 4000 }, () => 1), ...Array.from({ length: 19 }, () => 0)];
        const trace = step(make(400, 300), bands, 16);
        expect(trace[3999]).toBeCloseTo(2, 3);
        expect(trace[3999 + 19]).toBeCloseTo(2 * Math.exp(-19 * 16 / 300), 3);
    });

    it('is saved and loaded; a saved route without it loads with 0; a bad value is clamped', () => {
        const saved = serializeAudioRouting([{ version: 1, name: 'a', routes: draftsFromRoutes([make(450)]) }]);
        expect(routesFromDrafts(parseAudioRouting(saved)![0].routes)[0].attackMs).toBe(450);
        const old = parseAudioRouting(JSON.stringify({ name: 'old', routes: [{ source: 'mids', mode: 'level', target: 'cameraZoom', gain: 1 }] }));
        expect(old![0].routes[0].attackMs).toBe(0);
        const bad = parseAudioRouting(JSON.stringify({ name: 'bad', routes: [{ source: 'mids', mode: 'level', target: 'cameraZoom', gain: 1, attackMs: 1e9 }, { source: 'mids', mode: 'level', target: 'cameraZoom', attackMs: -5 }] }));
        expect(bad![0].routes.map(r => r.attackMs)).toEqual([10000, 0]);
    });
});
