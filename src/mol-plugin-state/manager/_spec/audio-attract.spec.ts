/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import {
    attractBlend, attractBurstEnvelope, attractorAt, attractPullEnvelope, attractStandoff, attractStep, AttractWorld
} from '../../../mol-geo/geometry/attract';
import {
    AttractBurst, AttractDrag, AttractMaxDt, AttractMaxSpeed, AttractPath, AttractPull, AttractReach, MotionLoopClock, MotionLoopCycle, motionLoopKindId,
    MotionLoopKindOptions, MotionLoopSettings
} from '../../../mol-geo/geometry/motion-loop';
import { attract_frag } from '../../../mol-gl/shader/attract.frag';
import { attractStateKept } from '../../../mol-geo/geometry/motion-loop';
import { AttractFrame, AttractSim, attractHomes, attractRuns, attractTexturesWanted, packAttractParts } from '../../../mol-gl/attract-sim';
import { common_animation } from '../../../mol-gl/shader/chunks/common-animation.glsl';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';

const R = 100;
const center = Vec3.create(10, -20, 5);
const right = Vec3.create(1, 0, 0), up = Vec3.create(0, 1, 0), toward = Vec3.create(0, 0, 1);

// a small deterministic generator, so a failure is repeatable
function rng(seed: number) {
    let s = seed >>> 0;
    return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function world(phase: number, dt: number, attractor = Vec3.create(0, 0, 0), gain = 1): AttractWorld {
    return { center, R, attractor, phase, dt, gain };
}

describe('attract: the kind', () => {
    it('is an option with its own shader id, and the fourth motion of Cycle', () => {
        expect(MotionLoopKindOptions.some(o => o[0] === 'attract' && o[1] === 'Attract')).toBe(true);
        expect(motionLoopKindId('attract')).toBe(4);
        expect(MotionLoopCycle.slice(0, 4)).toEqual(['tower', 'vortex', 'gravity', 'attract']);
    });

    it('the shader does not run gravity for the new id: attract (id 4) is its own branch before the gravity fallthrough', () => {
        expect(common_animation).toContain('uLoopKind > 3.5');
        expect(common_animation).toContain('uAttractBase');
        expect(common_animation).toContain('tAttractState');
    });

    it('the clock counts the rounds: at the start and at each wrap, and a held phase does not count', () => {
        const clock = new MotionLoopClock();
        const s: MotionLoopSettings = { kind: 'attract', periodS: 1 };
        let t = 0;
        clock.step(t, s, 0.5, 120, false);
        expect(clock.round).toBe(1);
        for (let i = 0; i < 120; i++) clock.step(t += 20, s, 0.5, 120, false);
        expect(clock.round).toBe(3);
        clock.hold = 0.3;
        const before = clock.round;
        for (let i = 0; i < 20; i++) clock.step(t += 20, s, 0.5, 120, false);
        expect(clock.round).toBe(before);
    });
});

describe('attract: one step against the reference of the showcase', () => {
    it('accelerates toward the attractor by pull x gain x dt, less the drag, from rest', () => {
        const off = Vec3(), vel = Vec3(), home = Vec3.create(50, 0, 0);
        const dt = 0.005, gain = 1.5;
        attractStep(off, vel, home, 0, world(0.3, dt, Vec3.create(0, 0, 0), gain));
        const expected = AttractPull * R * gain * dt * Math.exp(-AttractDrag * dt);
        expect(vel[0]).toBeCloseTo(-expected, 6);
        expect(vel[1]).toBeCloseTo(0, 9);
        expect(vel[2]).toBeCloseTo(0, 9);
        // and then it moved by v dt, toward the attractor
        expect(off[0]).toBeCloseTo(-expected * dt, 9);
    });

    it('the drag slows a coasting part (no pull at gain 0, mid-round) by exp(-drag dt)', () => {
        const off = Vec3(), vel = Vec3.create(3, 0, 0), home = Vec3.create(0, 0, 0);
        attractStep(off, vel, home, 0, world(0.3, 0.01, Vec3.create(500, 0, 0), 0));
        expect(vel[0]).toBeCloseTo(3 * Math.exp(-AttractDrag * 0.01), 9);
    });

    it('caps the speed', () => {
        const off = Vec3(), vel = Vec3.create(5000, 0, 0), home = Vec3.create(0, 0, 0);
        attractStep(off, vel, home, 0, world(0.3, 0.01, Vec3.create(500, 0, 0)));
        expect(Vec3.magnitude(vel)).toBeLessThanOrEqual(AttractMaxSpeed * R + 1e-9);
    });

    it('a step longer than AttractMaxDt is the step of AttractMaxDt (a stalled frame does not blow up)', () => {
        const a = { off: Vec3(), vel: Vec3() }, b = { off: Vec3(), vel: Vec3() };
        const home = Vec3.create(50, 0, 0);
        attractStep(a.off, a.vel, home, 0, world(0.3, 5));
        attractStep(b.off, b.vel, home, 0, world(0.3, AttractMaxDt));
        expect(a.off).toEqual(b.off);
        expect(a.vel).toEqual(b.vel);
    });

    it('puts a part inside its shell back on the shell and drops its inward speed', () => {
        const home = Vec3.create(3, 0, 0), off = Vec3(), vel = Vec3.create(-1, 0, 0);
        attractStep(off, vel, home, 20, world(0.3, 0.001));
        const pos = Vec3.add(Vec3(), home, off);
        expect(Vec3.magnitude(pos)).toBeCloseTo(20, 6);
        expect(vel[0]).toBeGreaterThanOrEqual(-1e-9);
    });

    it('holds a part within AttractReach x R of the centre, and stops its outward speed', () => {
        const home = Vec3.add(Vec3(), center, Vec3.create(0.9 * R, 0, 0));
        const off = Vec3.create(2 * R, 0, 0), vel = Vec3.create(500, 0, 0);
        attractStep(off, vel, home, 0, world(0.3, 0.01, Vec3.add(Vec3(), center, Vec3.create(10 * R, 0, 0))));
        const pos = Vec3.add(Vec3(), home, off);
        expect(Vec3.distance(pos, center)).toBeCloseTo(AttractReach * R, 6);
        expect(vel[0]).toBeLessThanOrEqual(1e-9);
    });
});

describe('attract: the round', () => {
    it('the display shows all the offset until 0.8 and none at the end', () => {
        expect(attractBlend(0)).toBe(1);
        expect(attractBlend(0.8)).toBe(1);
        expect(attractBlend(1)).toBe(0);
        for (let p = 0.8; p < 1; p += 0.01) expect(attractBlend(p + 0.01)).toBeLessThanOrEqual(attractBlend(p));
    });

    it('the pull rises from nothing, holds, lets go, and the burst is a bump while it lets go', () => {
        expect(attractPullEnvelope(0)).toBe(0);
        expect(attractPullEnvelope(0.3)).toBe(1);
        expect(attractPullEnvelope(0.7)).toBe(0);
        expect(attractBurstEnvelope(0.3)).toBe(0);
        expect(attractBurstEnvelope(0.6)).toBeCloseTo(1, 9);
        expect(attractBurstEnvelope(0.9)).toBe(0);
    });

    it('the attractor path is closed and stays within its amplitude', () => {
        const a = attractorAt(Vec3(), 0, center, R, right, up, toward), b = attractorAt(Vec3(), 1, center, R, right, up, toward);
        for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(b[i], 9);
        for (let p = 0; p <= 1; p += 0.01) {
            const c = attractorAt(Vec3(), p, center, R, right, up, toward);
            expect(Vec3.distance(c, center)).toBeLessThanOrEqual(AttractPath * R * 2 + 1e-9);
        }
    });

    it('a whole round of 200 random parts: they are drawn to the attractor, the display stays within the reach, and every part ends exactly home', () => {
        const rand = rng(7);
        const n = 200;
        const homes: Vec3[] = [], offs: Vec3[] = [], vels: Vec3[] = [], shells: number[] = [];
        for (let i = 0; i < n; i++) {
            // inside the scene's sphere
            const d = Vec3.create(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
            Vec3.scale(d, d, 0.99 * R / Math.max(1, Vec3.magnitude(d)));
            homes.push(Vec3.add(Vec3(), center, d));
            offs.push(Vec3()); vels.push(Vec3());
            shells.push(attractStandoff(rand(), n * 4 / 3 * Math.PI * 27, 3, R));
        }
        const steps = 2400;
        const dt = 1 / steps;
        const c = Vec3();
        let nearest = Infinity, worst = 0, pileMax = 0;
        for (let s = 0; s < steps; s++) {
            const phase = s * dt;
            attractorAt(c, phase, center, R, right, up, toward);
            for (let i = 0; i < n; i++) {
                attractStep(offs[i], vels[i], homes[i], shells[i], { center, R, attractor: c, phase, dt, gain: 1 });
                const b = attractBlend(phase);
                const shown = Vec3.scaleAndAdd(Vec3(), homes[i], offs[i], b);
                worst = Math.max(worst, Vec3.distance(shown, center));
            }
            if (Math.abs(phase - 0.5) < dt) {
                for (let i = 0; i < n; i++) {
                    nearest = Math.min(nearest, Vec3.distance(Vec3.add(Vec3(), homes[i], offs[i]), c));
                    pileMax = Math.max(pileMax, Vec3.distance(Vec3.add(Vec3(), homes[i], offs[i]), c));
                }
            }
        }
        // a pile: at the middle of the round every part is within the pile (and none on the attractor)
        expect(pileMax).toBeLessThan(0.9 * R * 1.5);
        expect(nearest).toBeGreaterThan(0);
        expect(worst).toBeLessThanOrEqual((AttractReach + 1e-9) * R);
        // at the end of the round the display is exactly home (blend 0), and the sim itself has come home
        expect(attractBlend(1)).toBe(0);
        for (let i = 0; i < n; i++) {
            const shown = Vec3.scaleAndAdd(Vec3(), homes[i], offs[i], attractBlend(1));
            expect(shown).toEqual(homes[i]);
            expect(Vec3.magnitude(offs[i])).toBeLessThan(0.05 * R);
        }
    });

    it('a part is drawn well away from home in the round (the motion is big enough to see)', () => {
        const home = Vec3.add(Vec3(), center, Vec3.create(0.8 * R, 0, 0));
        const off = Vec3(), vel = Vec3();
        let far = 0;
        const dt = 1 / 1200;
        for (let s = 0; s < 1200; s++) {
            const phase = s * dt;
            attractStep(off, vel, home, 5, { center, R, attractor: attractorAt(Vec3(), phase, center, R, right, up, toward), phase, dt, gain: 1 });
            far = Math.max(far, Vec3.magnitude(off));
        }
        expect(far).toBeGreaterThan(0.5 * R);
    });
});

describe('attract: the pile and the texture', () => {
    it('shells grow with the part\'s depth in the ball, are capped, and start at the part\'s own radius', () => {
        const V = 1e6;
        let last = 0;
        for (let u = 0; u <= 1; u += 0.1) {
            const s = attractStandoff(u, V, 2, R);
            expect(s).toBeGreaterThanOrEqual(last);
            expect(s).toBeLessThanOrEqual(0.9 * R + 2 + 1e-9);
            last = s;
        }
        expect(attractStandoff(0, V, 2, R)).toBe(2);
        expect(attractStandoff(1, 1e12, 2, R)).toBeCloseTo(0.9 * R + 2, 9);
    });

    it('packs the parts into one texture: bases are contiguous, the home is the pivot through the instance\'s matrix, an object with no slot gets -1', () => {
        const t0 = new Float32Array(32);
        // two instances: identity, and translated by (10, 0, 0) and scaled by 2
        t0.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 0);
        t0.set([2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 10, 0, 0, 1], 16);
        const t1 = new Float32Array(16 * 3);
        for (let i = 0; i < 3; i++) t1.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i, 0, 0, 1], i * 16);
        const parts = [
            { transforms: t0, instanceCount: 2, pivot: Vec3.create(1, 2, 3), radius: 4 },
            { transforms: t1, instanceCount: 3, pivot: Vec3.create(0, 0, 0), radius: 1 },
        ];
        const p = packAttractParts(parts, R, 16384);
        expect(p.base).toEqual([0, 2]);
        expect(p.count).toBe(5);
        expect(p.width * p.height).toBeGreaterThanOrEqual(5);
        expect(2 * p.width).toBeLessThanOrEqual(16384);
        expect(p.data.length).toBe(p.width * p.height * 4);
        // texel 0: the home of instance 0 = pivot; texel 1: 10 + 2 x pivot
        expect(Array.from(p.data.slice(0, 3))).toEqual([1, 2, 3]);
        expect(Array.from(p.data.slice(4, 7))).toEqual([12, 4, 6]);
        expect(Array.from(p.data.slice(8, 11))).toEqual([0, 0, 0]);
        expect(Array.from(p.data.slice(12, 15))).toEqual([1, 0, 0]);
        // the standoff is in w and at least the part's radius
        expect(p.data[3]).toBeGreaterThanOrEqual(4);
        expect(p.data[11]).toBeGreaterThanOrEqual(1);
        // no part, no pass
        expect(packAttractParts([], R, 16384).count).toBe(0);
    });

    it('two visuals of one part (same group) get the same shells and count once in the pile', () => {
        const t = new Float32Array(16 * 3);
        for (let i = 0; i < 3; i++) t.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i, 0, 0, 1], i * 16);
        const vis = { transforms: t, instanceCount: 3, pivot: Vec3(), radius: 3, group: 0.25 };
        const one = packAttractParts([vis], R, 4096), two = packAttractParts([vis, vis], R, 4096);
        for (let k = 0; k < 3; k++) expect(two.data[(3 + k) * 4 + 3]).toBe(two.data[k * 4 + 3]);
        for (let k = 0; k < 3; k++) expect(two.data[k * 4 + 3]).toBe(one.data[k * 4 + 3]);
    });

    it('visuals of one part with different bounding radii still share their shells', () => {
        const t = new Float32Array(16);
        t.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        const a = { transforms: t, instanceCount: 1, pivot: Vec3(), radius: 20, group: 0.5 }, b = { ...a, radius: 24 };
        const p = packAttractParts([a, b], R, 4096);
        expect(p.data[7]).toBe(p.data[3]);
    });

    it('the homes of an object are the pivot through each instance matrix (the shader\'s `from`)', () => {
        const t = new Float32Array(16);
        // rotated 90 degrees about z, translated by (5, 6, 7)
        t.set([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1]);
        const out = Vec3();
        attractHomes(out, t, 0, Vec3.create(1, 0, 0));
        expect(Array.from(out)).toEqual([5, 7, 7]);
    });

    it('scales: a thousand times the parts take a thousand times the texels, not more', () => {
        const mk = (n: number) => [{ transforms: new Float32Array(16 * n).map((_, i) => (i % 16) % 5 === 0 ? 1 : 0), instanceCount: n, pivot: Vec3(), radius: 1 }];
        const a = packAttractParts(mk(100), R, 16384), b = packAttractParts(mk(1000), R, 16384);
        expect(a.width * a.height).toBeLessThan(200);
        expect(b.width * b.height).toBeLessThan(1100);
    });
});

describe('attract: no work unless it is Attract', () => {
    it('the textures live while the chosen kind includes Attract, the pass runs only while the active motion is Attract', () => {
        for (const kind of ['off', 'tower', 'vortex', 'gravity'] as const) expect(attractTexturesWanted(kind)).toBe(false);
        expect(attractTexturesWanted('attract')).toBe(true);
        expect(attractTexturesWanted('cycle')).toBe(true);
        for (const active of ['off', 'tower', 'vortex', 'gravity'] as const) expect(attractRuns(active, 1)).toBe(false);
        expect(attractRuns('attract', 1)).toBe(true);
        // at rest (amplitude 0) nothing runs either
        expect(attractRuns('attract', 0)).toBe(false);
    });
});

describe('attract: the simulation object (a stub context)', () => {
    const tex = () => ({ define() { }, load() { }, destroy() { }, getWidth: () => 1, getByteCount: () => 0 });
    const stub: any = { isWebGL2: true, extensions: { colorBufferFloat: {} }, maxTextureSize: 4096, resources: { texture: tex } };
    const frame = (over: Partial<AttractFrame>): AttractFrame => ({ wanted: true, active: 'attract', amplitude: 1, phase: 0.1, round: 1, gain: 1, center: Vec3(), radius: 100, right: Vec3.create(1, 0, 0), up: Vec3.create(0, 1, 0), ...over });
    const renderable = (slot: number) => ({
        state: { disposed: false, visible: true },
        values: {
            uOrderLayout: { ref: { value: [slot, 1, 0, 0], version: 0 } }, uOrderPivot: { ref: { value: Vec3.zero() } }, uAttractBase: { ref: { value: -1, version: 0 } },
            aTransform: { ref: { value: new Float32Array(16), version: 0 } }, uInstanceCount: { ref: { value: 1 } },
        },
    }) as any;

    function make() {
        const sim = new AttractSim(stub);
        const calls = { build: 0, step: 0, free: 0 };
        const a = sim as any;
        a.build = function () { calls.build++; this.bound.length = 0; this.bound.push(...this.eligible); this.targets = [{ destroy() { } }, { destroy() { } }]; this.count = this.eligible.length; };
        a.step = () => { calls.step++; a.needsReset = false; };
        const free = a.free.bind(a);
        a.free = () => { calls.free++; free(); };
        a.targets = null;
        return { sim, calls };
    }

    it('runs only while the active motion is Attract, builds once a round, and frees when the chosen loop drops it and no round runs', () => {
        const { sim, calls } = make();
        const objs = [renderable(1)];
        sim.update(frame({ active: 'tower', wanted: true }), objs);
        expect(calls).toEqual({ build: 0, step: 0, free: 0 });
        sim.update(frame({ round: 1, phase: 0.01 }), objs);
        expect(calls.build).toBe(1);
        sim.update(frame({ round: 1, phase: 0.05 }), objs);
        sim.update(frame({ round: 1, phase: 0.05 }), objs);
        expect(calls.step).toBeGreaterThanOrEqual(2);
        const steps = calls.step;
        // a held (same) phase draws nothing
        sim.update(frame({ round: 1, phase: 0.05 }), objs);
        expect(calls.step).toBe(steps);
        // the user chose Tower mid-round: the animation loop still says the state is kept
        expect(attractStateKept('tower', 'attract')).toBe(true);
        expect(attractStateKept('tower', 'gravity')).toBe(false);
        expect(attractStateKept('cycle', 'gravity')).toBe(true);
        sim.update(frame({ wanted: false, active: 'tower' }), objs);
        expect(calls.free).toBe(1);
    });

    it('with nothing eligible it neither builds nor walks the objects every frame', () => {
        const { sim, calls } = make();
        const walks = { n: 0 };
        const objs = [renderable(0)];
        const r0 = objs[0];
        let visible = true;
        Object.defineProperty(r0.state, 'visible', { get() { walks.n++; return visible; }, set(v) { visible = v; } });
        for (let i = 0; i < 40; i++) sim.update(frame({ round: 1, phase: 0.01 * i }), objs);
        expect(calls.build).toBe(0);
        expect(calls.step).toBe(0);
        // the walk is every 16 frames, not every frame
        expect(walks.n).toBeLessThanOrEqual(4);
    });

    it('when the last object leaves at a round start the state is emptied and no pass runs', () => {
        const { sim, calls } = make();
        const objs = [renderable(1)];
        sim.update(frame({ round: 1, phase: 0.01 }), objs);
        expect(calls.build).toBe(1);
        objs[0].state.visible = false;
        const steps = calls.step;
        sim.update(frame({ round: 2, phase: 0.01 }), objs);
        sim.update(frame({ round: 2, phase: 0.05 }), objs);
        expect(calls.build).toBe(2);
        expect(calls.step).toBe(steps);
    });
});

describe('attract: the shader step is built from the constants', () => {
    it('carries the constants of the reference', () => {
        for (const v of [AttractPull, AttractMaxSpeed, AttractReach, AttractBurst]) expect(attract_frag).toContain(String(Number.isInteger(v) ? v.toFixed(1) : v));
    });
});
