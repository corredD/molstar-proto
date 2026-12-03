/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import {
    MotionLoopClock, MotionLoopCycle, motionLoopKindId, MotionLoopKindOptions, MotionLoopSettings, nextLoopKind, shapeHoldWindow, ShapeHoldIn, ShapeHoldOut,
    shapeLoopWanted, shapeShare, ShapeStagger, ShapeLeave, ShapeHome, LoopHoldIn, LoopHoldOut, LoopStagger
} from '../motion-loop';
import { common_animation } from '../../../mol-gl/shader/chunks/common-animation.glsl';
import { ShapeTargetTexture } from '../../../mol-gl/shape-target-texture';

describe('the Shape loop: the kind', () => {
    it('is an option with its own shader id, and the fifth motion of Cycle', () => {
        expect(MotionLoopKindOptions.some(o => o[0] === 'shape' && o[1] === 'Shape')).toBe(true);
        expect(motionLoopKindId('shape')).toBe(5);
        expect(MotionLoopCycle).toEqual(['tower', 'vortex', 'gravity', 'attract', 'shape']);
        expect(nextLoopKind('cycle', 'attract')).toBe('shape');
        expect(nextLoopKind('cycle', 'shape')).toBe('tower');
    });

    it('its targets are wanted while the chosen loop includes it', () => {
        expect(shapeLoopWanted('shape')).toBe(true);
        expect(shapeLoopWanted('cycle')).toBe(true);
        for (const k of ['off', 'tower', 'vortex', 'gravity', 'attract'] as const) expect(shapeLoopWanted(k)).toBe(false);
    });

    it('a clock on Shape alone runs Shape every round', () => {
        const clock = new MotionLoopClock();
        const s: MotionLoopSettings = { kind: 'shape', periodS: 1 };
        let t = 0;
        clock.step(t, s, 0.5, 120, false);
        expect(clock.active).toBe('shape');
        for (let i = 0; i < 120; i++) clock.step(t += 20, s, 0.5, 120, false);
        expect(clock.active).toBe('shape');
    });
});

describe('the Shape loop: the round', () => {
    it('every part is home at phase 0 and at phase 1, whatever its rank', () => {
        for (const rank of [0, 0.3, 1]) {
            expect(shapeShare(0, rank)).toBe(0);
            expect(shapeShare(1, rank)).toBe(0);
        }
    });

    it('there is a window of phases where every rank is on its target together (the shape is whole)', () => {
        expect(ShapeHoldIn + ShapeStagger).toBeLessThanOrEqual(ShapeHoldOut);
        const [a, b] = shapeHoldWindow();
        expect(b - a).toBeCloseTo(0.152, 2);
        for (let p = a; p <= b; p += 0.01) for (const rank of [0, 0.2, 0.5, 0.8, 1]) expect(shapeShare(p, rank)).toBe(1);
        // and outside it some rank is on its way
        expect(Math.min(shapeShare(a - 0.03, 1), shapeShare(a - 0.03, 0))).toBeLessThan(1);
    });

    it('a part is away and on its target as long as a tower part: Shape does not stay longer than the other motions (Ludo, 2026-12-03)', () => {
        // the tower's part: away 1 / (1 + LoopStagger) of the round, on its place (LoopHoldOut - LoopHoldIn) / (1 + LoopStagger)
        const towerAway = 1 / (1 + LoopStagger), towerHeld = (LoopHoldOut - LoopHoldIn) / (1 + LoopStagger);
        const n = 20000;
        for (const rank of [0, 0.5, 1]) {
            let away = 0, held = 0;
            for (let i = 0; i < n; i++) {
                const s = shapeShare((i + 0.5) / n, rank);
                if (s > 0) away++;
                if (s >= 1) held++;
            }
            expect(Math.abs(away / n - towerAway)).toBeLessThan(0.01);
            expect(Math.abs(held / n - towerHeld)).toBeLessThan(0.01);
        }
    });

    it('is continuous in the phase and never leaves 0-1', () => {
        for (const rank of [0, 0.5, 1]) {
            let last = 0;
            for (let p = 0; p <= 1.0001; p += 0.001) {
                const s = shapeShare(p, rank);
                expect(s).toBeGreaterThanOrEqual(0);
                expect(s).toBeLessThanOrEqual(1);
                expect(Math.abs(s - last)).toBeLessThan(0.02);
                last = s;
            }
        }
    });
});

describe('the Shape loop: the shader', () => {
    it('has its own branch before Attract (id 5 must not run Attract), from the TypeScript constants, reading the targets texture', () => {
        const shape = common_animation.indexOf('uLoopKind > 4.5');
        expect(shape).toBeGreaterThan(0);
        expect(shape).toBeLessThan(common_animation.indexOf('uLoopKind > 3.5'));
        expect(common_animation).toContain('tShapeTarget');
        expect(common_animation).toContain('uShapeBase');
        // the ease itself, as shapeShare's
        expect(common_animation).toContain('smoothstep(ShapeLeave, ShapeHoldIn, v) * (1.0 - smoothstep(ShapeHoldOut, ShapeHome, v))');
        for (const v of [ShapeStagger, ShapeHoldIn, ShapeHoldOut, ShapeLeave, ShapeHome]) expect(common_animation).toMatch(new RegExp(`#define Shape\\w+ ${String(v).replace('.', '\\.')}`));
    });

    it('adds only to the translation: the shape branch never writes the rotation columns (no scale, no mirror)', () => {
        const start = common_animation.indexOf('uLoopKind > 4.5');
        const branch = common_animation.slice(start, common_animation.indexOf('uLoopKind > 3.5'));
        expect(branch).not.toMatch(/transform\[[012]\]/);
        expect(branch).toContain('transform[3].xyz +=');
    });
});

describe('the Shape loop: the targets texture (a stub context)', () => {
    function make() {
        const calls = { define: 0, load: 0, destroy: 0, lastLoad: undefined as any };
        const tex = () => ({ define() { calls.define++; }, load(s: any) { calls.load++; calls.lastLoad = s; }, destroy() { calls.destroy++; }, getByteCount: () => 0 });
        const stub: any = { isWebGL2: true, extensions: {}, maxTextureSize: 4096, resources: { texture: tex } };
        return { t: new ShapeTargetTexture(stub), calls };
    }

    it('uploads only when the version changes, at a size that holds every part', () => {
        const { t, calls } = make();
        const loads = calls.load;
        const targets = { version: 1, data: new Float32Array(4 * 10).fill(3), count: 10 };
        expect(t.update(targets)).toBe(true);
        expect(calls.load).toBe(loads + 1);
        expect(t.state.dim[0] * t.state.dim[1]).toBeGreaterThanOrEqual(10);
        expect(calls.lastLoad.array.length).toBe(4 * t.state.dim[0] * t.state.dim[1]);
        expect(Array.from(calls.lastLoad.array.slice(0, 40))).toEqual(new Array(40).fill(3));
        expect(t.update(targets)).toBe(false);
        expect(t.update(undefined)).toBe(false);
        expect(calls.load).toBe(loads + 1);
    });

    it('frees its texture when the targets are emptied, and hands the 1x1 placeholder back', () => {
        const { t, calls } = make();
        t.update({ version: 1, data: new Float32Array(4 * 5), count: 5 });
        const destroyed = calls.destroy;
        expect(t.update({ version: 2, data: new Float32Array(0), count: 0 })).toBe(true);
        expect(calls.destroy).toBe(destroyed + 1);
        expect(Array.from(t.state.dim)).toEqual([1, 1]);
    });
});
