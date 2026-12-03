/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { DefaultMotionLoop, loopPeriodS, loopSpeed, MotionLoopClock, MotionLoopSettings } from '../../../mol-geo/geometry/motion-loop';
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


    it('the Parts presets set their loop, send the loudness and the section rise to its speed, and keep a beat route; Parts cycle is the featured one', () => {
        for (const [name, kind] of [['parts-tower', 'tower'], ['parts-vortex', 'vortex'], ['parts-gravity', 'gravity'], ['parts-attract', 'attract'], ['parts-cycle', 'cycle']] as const) {
            const preset = getAudioReactivePreset(name);
            const routes = preset.routes!();
            const loop = routes.filter(r => r.target === 'motionLoop');
            expect(loop.map(r => r.source).sort()).toEqual(['amplitude', 'sectionRise']);
            expect(routes.some(r => r.target === 'symAxis')).toBe(true);
            expect(preset.loop).toEqual({ kind });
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

const settings = (patch: Partial<MotionLoopSettings> = {}): MotionLoopSettings => ({ ...DefaultMotionLoop, kind: 'tower', ...patch });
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

describe('the motion loop speed', () => {
    it('is 0.5x at no drive, 1x at half, 2x at full, never stopped or reversed, rising with the drive', () => {
        expect(loopSpeed(0)).toBeCloseTo(0.5);
        expect(loopSpeed(0.5)).toBeCloseTo(1);
        expect(loopSpeed(1)).toBeCloseTo(2);
        expect(loopSpeed(7)).toBe(2);
        expect(loopSpeed(-3)).toBeCloseTo(0.5);
        let last = 0;
        for (let d = 0; d <= 1; d += 0.05) { expect(loopSpeed(d)).toBeGreaterThan(last); last = loopSpeed(d); }
    });
    it('with a locked tempo the period is a whole number of bars: 8 s at 120 BPM (2 s a bar) is 4 bars, at 100 BPM (2.4 s a bar) 3 bars', () => {
        expect(loopPeriodS(8, 120, true)).toBeCloseTo(8);
        expect(loopPeriodS(8, 100, true)).toBeCloseTo(7.2);
        expect(loopPeriodS(8, 100, false)).toBe(8);
        expect(loopPeriodS(0.1, 100, true)).toBeCloseTo(2.4);
    });
});

describe('the motion loop clock (always on)', () => {
    it('Off is at rest: no phase, no amplitude', () => {
        const clock = new MotionLoopClock();
        run(clock, settings({ kind: 'off' }), 1, 3);
        expect(clock.amplitude).toBe(0);
        expect(clock.phase).toBe(0);
    });

    it('runs at full amplitude with no drive and no sound, from the first frame, at half speed, and wraps', () => {
        const clock = new MotionLoopClock();
        const s = settings({ periodS: 8 });
        let t = run(clock, s, 0, 0.1);
        expect(clock.amplitude).toBe(1);
        t = run(clock, s, 0, 6, t);
        // the speed eases to 0.5 over ~0.3 s: 6.1 s at about half speed of an 8 s period
        expect(clock.phase).toBeGreaterThan(0.33);
        expect(clock.phase).toBeLessThan(0.45);
        run(clock, s, 0, 10, t);
        expect(clock.amplitude).toBe(1);
    });

    it('the drive sets the speed both ways: a loud drive runs about 4x faster than none, a half drive is normal', () => {
        const [slow, mid, fast] = [0, 0.5, 1].map(d => { const c = new MotionLoopClock(); run(c, settings({ periodS: 100 }), d, 20); return c.phase; });
        expect(mid / slow).toBeGreaterThan(1.8);
        expect(fast / mid).toBeGreaterThan(1.8);
        expect(mid).toBeCloseTo(0.2, 1);
    });

    it('the phase never jumps when the drive does (a step from 0 to 1 and back, one frame at a time)', () => {
        const clock = new MotionLoopClock();
        let last = 0, worst = 0;
        run(clock, settings({ periodS: 4 }), t => (Math.floor(t * 2) % 2 ? 1 : 0), 10, 0, 0, () => {
            worst = Math.max(worst, ((clock.phase - last) + 1) % 1);
            last = clock.phase;
        });
        // at most 2x speed: 1/60 s of a 4 s period
        expect(worst).toBeLessThan(2 / 60 / 4 + 1e-6);
    });

    it('the speed follows the drive through the 0.3 s smoothing: one frame after a step to full drive it is still near normal', () => {
        const clock = new MotionLoopClock();
        const s = settings();
        const t = run(clock, s, 0, 2);
        expect(clock.speed).toBeCloseTo(0.5, 2);
        run(clock, s, 1, 1 / 60, t);
        expect(clock.speed).toBeLessThan(0.7);
        run(clock, s, 1, 3, t + 17);
        expect(clock.speed).toBeCloseTo(2, 1);
    });

    it('the core default is Off: a clock with it never runs, so no other Mol* app redraws for the loop', () => {
        expect(DefaultMotionLoop.kind).toBe('off');
        const clock = new MotionLoopClock();
        run(clock, { ...DefaultMotionLoop }, 1, 3);
        expect(clock.amplitude).toBe(0);
    });

    it('with a locked tempo the loop follows the bars', () => {
        const clock = new MotionLoopClock();
        run(clock, settings({ periodS: 8 }), 0.5, 3.6, 0, 100);
        expect(clock.phase).toBeCloseTo(0.5, 1);
    });

    it('Cycle runs tower, vortex, gravity, attract, shape, tower, one round each, switching only where the phase wraps', () => {
        const clock = new MotionLoopClock();
        const s = settings({ kind: 'cycle', periodS: 2 });
        const seen: string[] = [];
        let last = 0, changesOffWrap = 0, prev = clock.active;
        run(clock, s, 0.5, 16, 0, 0, () => {
            if (clock.active !== prev) {
                if (prev !== 'off' && !(clock.phase < last)) changesOffWrap++;
                seen.push(clock.active);
                prev = clock.active;
            } else if (!seen.length && clock.active !== 'off') seen.push(clock.active);
            last = clock.phase;
        });
        expect(changesOffWrap).toBe(0);
        expect(seen.slice(0, 6)).toEqual(['tower', 'vortex', 'gravity', 'attract', 'shape', 'tower']);
    });

    it('a motion chosen mid-round starts at the next wrap (no jump); Off finishes the round', () => {
        const clock = new MotionLoopClock();
        let t = run(clock, settings({ kind: 'tower', periodS: 4 }), 0.5, 1.5);
        expect(clock.active).toBe('tower');
        const phase = clock.phase;
        t = run(clock, settings({ kind: 'gravity', periodS: 4 }), 0.5, 0.2, t);
        expect(clock.active).toBe('tower');
        expect(clock.phase).toBeGreaterThan(phase);
        t = run(clock, settings({ kind: 'gravity', periodS: 4 }), 0.5, 4, t);
        expect(clock.active).toBe('gravity');
        run(clock, settings({ kind: 'off', periodS: 4 }), 0.5, 5, t);
        expect(clock.active).toBe('off');
        expect(clock.amplitude).toBe(0);
        expect(clock.phase).toBe(0);
    });

    it('holds a phase for measurements', () => {
        const clock = new MotionLoopClock();
        clock.hold = 0.4;
        run(clock, settings(), 0, 1);
        expect(clock.phase).toBe(0.4);
        expect(clock.amplitude).toBe(1);
    });

    it('allocates nothing per frame (the same fields, numbers only)', () => {
        const clock = new MotionLoopClock();
        const keys = Object.keys(clock).join();
        run(clock, settings(), 0.5, 2);
        expect(Object.keys(clock).join()).toBe(keys);
    });
});
