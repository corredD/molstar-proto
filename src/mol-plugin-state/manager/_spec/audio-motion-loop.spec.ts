/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { DefaultMotionLoop, loopPeriodS, MotionLoopClock, MotionLoopSettings } from '../../../mol-geo/geometry/motion-loop';
import { getAudioReactivePreset } from '../../helpers/audio-reactive-presets';
import { createEmptyAudioReactiveFrame, DefaultAudioBandDefinitions } from '../audio-reactor';
import { AudioRouteTargets, AudioRouter, createAudioRoute, createZeroDrives, draftsFromRoutes, parseAudioRouting, routeHasScope, routesFromDrafts, serializeAudioRouting } from '../audio-routing';

const EmptyFrame = createEmptyAudioReactiveFrame(DefaultAudioBandDefinitions);
const stems = { drums: 0, bass: 0, other: 0, vocals: 0 };

describe('audio target motionLoop (the motion loop)', () => {
    it('is a target with a label and a zero drive, and cannot be narrowed to a part', () => {
        expect(AudioRouteTargets.find(t => t[0] === 'motionLoop')?.[1]).toBe('Motion loop');
        expect(AudioRouteTargets.some(t => (t[0] as string) === 'order')).toBe(false);
        expect(createZeroDrives().motionLoop).toBe(0);
        expect(routeHasScope('motionLoop')).toBe(false);
    });

    it('a route to it moves its drive and no other', () => {
        const router = new AudioRouter();
        router.update([createAudioRoute({ enabled: true, source: 'stemDrums', mode: 'level', target: 'motionLoop', gain: 2, floor: 0, releaseMs: 0 })], EmptyFrame, { ...stems, drums: 0.3 }, 16);
        expect(router.drives.motionLoop).toBeCloseTo(0.6);
        expect(router.drives.object).toBe(0);
        expect(router.scopeCount).toBe(0);
    });

    it('is not ducked: a state, not a hit, so a kick must not pull the parts home', () => {
        const router = new AudioRouter();
        const order = createAudioRoute({ enabled: true, source: 'stemBass', mode: 'level', target: 'motionLoop', gain: 1, floor: 0, releaseMs: 0 });
        const axes = createAudioRoute({ enabled: true, source: 'stemBass', mode: 'level', target: 'symAxis', gain: 1, floor: 0, releaseMs: 0 });
        const duck = createAudioRoute({ enabled: true, source: 'stemDrums', mode: 'level', target: 'duck', gain: 1, floor: 0, releaseMs: 0 });
        router.update([order, axes, duck], EmptyFrame, { ...stems, bass: 0.8, drums: 0.75 }, 16);
        expect(router.drives.symAxis).toBeLessThan(0.8);
        expect(router.drives.motionLoop).toBeCloseTo(0.8);
    });

    it('routes saved before it existed load unchanged, and one to it is saved and loaded', () => {
        const old = parseAudioRouting(JSON.stringify({ name: 'old', routes: [{ source: 'mids', mode: 'level', target: 'cameraZoom', gain: 1 }, { source: 'bass', mode: 'level', target: 'object', gain: 2, floor: 0.1, releaseMs: 300 }] }));
        expect(old![0].routes.map(r => r.target)).toEqual(['cameraZoom', 'object']);
        const router = new AudioRouter();
        router.update(routesFromDrafts(old![0].routes), { ...EmptyFrame, mids: 0.5 } as typeof EmptyFrame, stems, 16);
        expect(router.drives.motionLoop).toBe(0);
        const saved = serializeAudioRouting([{ version: 1, name: 'tower', routes: draftsFromRoutes([createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'motionLoop', gain: 3, floor: 0, releaseMs: 6000, attackMs: 700 })]) }]);
        const back = routesFromDrafts(parseAudioRouting(saved)![0].routes);
        expect(back[0]).toMatchObject({ target: 'motionLoop', source: 'sectionRise', gain: 3, releaseMs: 6000, attackMs: 700 });
    });


    it('the Parts tower, vortex and gravity presets send the section rise to it, slowly, set their loop, and keep a beat route', () => {
        for (const [name, kind] of [['parts-tower', 'tower'], ['parts-vortex', 'vortex'], ['parts-gravity', 'gravity']] as const) {
            const preset = getAudioReactivePreset(name);
            const routes = preset.routes!();
            const loop = routes.filter(r => r.target === 'motionLoop');
            expect(loop).toHaveLength(1);
            expect(loop[0]).toMatchObject({ source: 'sectionRise', mode: 'level' });
            expect(loop[0].releaseMs).toBeGreaterThanOrEqual(3000);
            expect(loop[0].attackMs).toBeGreaterThanOrEqual(300);
            expect(routes.some(r => r.target === 'symAxis')).toBe(true);
            expect(preset.loop).toMatchObject({ kind, clock: 'rise', strength: 1 });
        }
    });

    it('a file saved when the target was called `order` loads as the motion loop (and is saved under the new name)', () => {
        const old = parseAudioRouting(JSON.stringify({ name: 'pr91', routes: [{ source: 'sectionRise', mode: 'level', target: 'order', gain: 3, releaseMs: 6000, attackMs: 700 }, { source: 'mids', mode: 'level', target: 'wiggle' }] }));
        expect(old![0].routes.map(r => r.target)).toEqual(['motionLoop', 'wiggle']);
        expect(old![0].routes[0]).toMatchObject({ source: 'sectionRise', gain: 3, releaseMs: 6000, attackMs: 700 });
        const router = new AudioRouter();
        router.update(routesFromDrafts([{ ...old![0].routes[0], source: 'stemDrums', attackMs: 0, releaseMs: 0 }]), EmptyFrame, { ...stems, drums: 0.4 }, 16);
        expect(router.drives.motionLoop).toBeCloseTo(1.2);
        expect(serializeAudioRouting(old!)).not.toContain('"order"');
    });
});

const settings = (patch: Partial<MotionLoopSettings> = {}): MotionLoopSettings => ({ ...DefaultMotionLoop, ...patch });
/** runs `seconds` of 60 Hz frames, calling `each` after each; returns the time reached */
function run(clock: MotionLoopClock, s: MotionLoopSettings, drive: number | ((t: number) => number), seconds: number, t0 = 0, bpm = 0, each?: (t: number) => void) {
    let t = t0;
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        t += 1000 / 60;
        clock.step(t, s, typeof drive === 'number' ? drive : drive((t - t0) / 1000), bpm, bpm > 0);
        each?.(t);
    }
    return t;
}

describe('the motion loop clock', () => {
    it('is at rest with nothing driving it: no phase, no amplitude (nothing is drawn); Off is always at rest', () => {
        const clock = new MotionLoopClock();
        run(clock, settings(), 0, 5);
        expect(clock.phase).toBe(0);
        expect(clock.amplitude).toBe(0);
        const off = new MotionLoopClock();
        run(off, settings({ kind: 'off', strength: 1 }), 1, 2);
        expect(off.amplitude).toBe(0);
    });

    it('continuous: the phase runs while the loop has an amplitude, once round in its period, and wraps', () => {
        const clock = new MotionLoopClock();
        const s = settings({ strength: 0.5, periodS: 8 });
        // the first frame only sets the time
        const t = run(clock, s, 0, 2);
        expect(clock.phase).toBeCloseTo(2 / 8, 1);
        expect(clock.amplitude).toBe(0.5);
        run(clock, s, 0, 6, t);
        expect(Math.min(clock.phase, 1 - clock.phase)).toBeLessThan(0.05);
    });

    it('its route drive adds to the amplitude (strength + drive, at most 1) and to the speed (up to twice as fast)', () => {
        const slow = new MotionLoopClock(), fast = new MotionLoopClock();
        run(slow, settings({ strength: 0.2 }), 0, 1);
        run(fast, settings({ strength: 0.2 }), 1, 1);
        expect(slow.amplitude).toBeCloseTo(0.2);
        expect(fast.amplitude).toBe(1);
        expect(fast.phase / slow.phase).toBeCloseTo(2, 1);
        const mid = new MotionLoopClock();
        run(mid, settings({ strength: 0.2 }), 0.3, 0.2);
        expect(mid.amplitude).toBeCloseTo(0.5);
    });

    it('the drive falling to nothing rests the loop at home, the amplitude falling to 0 first (no jump)', () => {
        const clock = new MotionLoopClock();
        const seen: number[] = [];
        run(clock, settings(), t => Math.max(0, 1 - t), 3, 0, 0, () => seen.push(clock.amplitude));
        for (let i = 1; i < seen.length; i++) expect(seen[i - 1] - seen[i]).toBeLessThan(0.05);
        expect(clock.amplitude).toBe(0);
        expect(clock.phase).toBe(0);
    });

    it('with a locked tempo the period is a whole number of bars: 8 s at 120 BPM (2 s a bar) is 4 bars, at 100 BPM (2.4 s a bar) 3 bars', () => {
        expect(loopPeriodS(8, 120, true)).toBeCloseTo(8);
        expect(loopPeriodS(8, 100, true)).toBeCloseTo(7.2);
        expect(loopPeriodS(8, 100, false)).toBe(8);
        expect(loopPeriodS(0.1, 100, true)).toBeCloseTo(2.4);
        const clock = new MotionLoopClock();
        run(clock, settings({ strength: 1, periodS: 8 }), 0, 3.6, 0, 100);
        expect(clock.phase).toBeCloseTo(0.5, 1);
    });

    it('on rise: it rests until the drive crosses 0.5 upward, then makes one run from 0 to 1 and rests; a kick during a run is ignored', () => {
        const clock = new MotionLoopClock();
        const s = settings({ clock: 'rise', strength: 1, periodS: 4 });
        let t = run(clock, s, 0.4, 2);
        expect(clock.running).toBe(false);
        expect(clock.amplitude).toBe(0);
        // a rise: the drive pulses up and stays up (the long release)
        t = run(clock, s, 1, 0.5, t);
        expect(clock.running).toBe(true);
        expect(clock.phase).toBeGreaterThan(0);
        const mid = clock.phase;
        // dips under the re-arm mark and rises again during the run: no restart
        t = run(clock, s, 0.1, 0.2, t);
        t = run(clock, s, 1, 0.2, t);
        expect(clock.phase).toBeGreaterThan(mid);
        // the run ends at home and does not start again while the drive stays up
        t = run(clock, s, 1, 4, t);
        expect(clock.running).toBe(false);
        expect(clock.phase).toBe(0);
        expect(clock.amplitude).toBe(0);
        // re-armed under 0.2, the next rise starts the next run
        t = run(clock, s, 0.05, 0.5, t);
        run(clock, s, 1, 0.3, t);
        expect(clock.running).toBe(true);
    });

    it('switching to On rise mid-loop finishes the round instead of snapping home', () => {
        const clock = new MotionLoopClock();
        let t = run(clock, settings({ strength: 1, periodS: 4 }), 0, 1.5);
        expect(clock.phase).toBeGreaterThan(0.3);
        const before = clock.amplitude;
        t = run(clock, settings({ clock: 'rise', strength: 1, periodS: 4 }), 0, 1 / 60, t);
        expect(clock.amplitude).toBe(before);
        run(clock, settings({ clock: 'rise', strength: 1, periodS: 4 }), 0, 4, t);
        expect(clock.phase).toBe(0);
        expect(clock.amplitude).toBe(0);
    });

    it('holds a phase for measurements, at the amplitude the settings and the drive give', () => {
        const clock = new MotionLoopClock();
        clock.hold = 0.4;
        run(clock, settings({ strength: 1 }), 0, 1);
        expect(clock.phase).toBe(0.4);
        expect(clock.amplitude).toBe(1);
    });

    it('allocates nothing per frame (the same fields, numbers only)', () => {
        const clock = new MotionLoopClock();
        const keys = Object.keys(clock).join();
        run(clock, settings({ strength: 1 }), 0.5, 2);
        expect(Object.keys(clock).join()).toBe(keys);
    });
});
