/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { LoopBounceEnd, LoopBounceHeight, LoopFallEnd, LoopFloor, LoopHoldIn, LoopHoldOut, LoopRest, LoopRestEnd, LoopStagger, LoopVortexCore, LoopVortexExpand, LoopVortexLift, LoopVortexTurns, LoopTowerArc, LoopTowerGap } from '../../../mol-geo/geometry/motion-loop';
import type { OrderBasis } from '../../../mol-gl/renderer';
import { common_animation } from '../../../mol-gl/shader/chunks/common-animation.glsl';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../../../mol-math/linear-algebra/3d/vec4';
import { ValueCell } from '../../../mol-util/value-cell';
import { layoutOrderTower, OrderCamera, OrderPart, OrderScene, OrderShelf, OrderShelfInput, orderSlot, OrderTower, OrderTowerPorts, placeOrderTower, SlotPadding } from '../order-tower';

const inputs = (...spec: [count: number, radius: number][]): OrderShelfInput[] => spec.map(([count, radius]) => ({ count, radius }));
const lay = (list: OrderShelfInput[]) => layoutOrderTower(list);

describe('order tower layout (real size)', () => {
    it('stacks one shelf per input, the largest radius at the bottom, ties in input order', () => {
        const { shelves } = lay(inputs([10, 20], [10, 50], [10, 50], [3, 5]));
        expect(shelves).toHaveLength(4);
        const bottomToTop = [1, 2, 0, 3];
        for (let k = 1; k < 4; k++) expect(shelves[bottomToTop[k]].y0).toBeGreaterThan(shelves[bottomToTop[k - 1]].y0);
        expect(shelves[1].y0).toBe(0);
        expect(shelves[1].rankBase).toBe(0);
        expect(shelves[3].rankBase).toBeCloseTo(3 / 4);
    });

    it('a part keeps its real size: the slot is its bounding diameter, padded, whatever the number of copies and shelves', () => {
        const list = inputs([60, 87], [60, 40], [5, 300], [1, 2000], [100000, 12]);
        const { shelves } = lay(list);
        list.forEach((input, i) => expect(shelves[i].pitch).toBeCloseTo(2 * input.radius * SlotPadding, 9));
        expect('scale' in shelves[0]).toBe(false);
    });

    it('slots are inside the tower, shelves do not overlap, and the tower is about as wide as it is tall', () => {
        const list = inputs([60, 87], [60, 40], [5, 300], [1, 2000], [3000, 12]);
        const { shelves, width, height } = lay(list);
        const spans: [number, number][] = [];
        list.forEach((input, i) => {
            const s = shelves[i];
            const rows = Math.ceil(input.count / s.columns);
            expect(s.columns * s.pitch).toBeLessThanOrEqual(width * (1 + 1e-9));
            // the shelf holds every copy
            expect(rows * s.columns).toBeGreaterThanOrEqual(input.count);
            spans.push([s.y0, s.y0 + rows * s.pitch]);
        });
        spans.sort((a, b) => a[0] - b[0]);
        for (let k = 1; k < spans.length; k++) expect(spans[k][0]).toBeGreaterThanOrEqual(spans[k - 1][1] - 1e-9);
        expect(spans[spans.length - 1][1]).toBeCloseTo(height, 6);
        expect(height / width).toBeGreaterThan(0.3);
        expect(height / width).toBeLessThan(3);
    });

    it('is as large as the parts need: the tower of 100 copies of a 50-radius part is wider than the part, and grows with the copies', () => {
        const small = lay(inputs([100, 50]));
        const big = lay(inputs([400, 50]));
        expect(small.width).toBeGreaterThan(2 * 50);
        expect(big.width).toBeCloseTo(2 * small.width, 6);
    });

    it('the slot of copy i is (i mod columns, i / columns), row by row', () => {
        const s: OrderShelf = { columns: 4, pitch: 10, y0: 100, rankBase: 0 };
        expect(orderSlot(s, 0)).toEqual([5, 105]);
        expect(orderSlot(s, 3)).toEqual([35, 105]);
        expect(orderSlot(s, 4)).toEqual([5, 115]);
        expect(orderSlot(s, 11)).toEqual([35, 125]);
    });

    it('an empty scene or a degenerate part gives no shelves and no NaN', () => {
        expect(lay([]).shelves).toEqual([]);
        for (const s of lay(inputs([0, 0], [5, 1e-12])).shelves) {
            for (const v of [s.columns, s.pitch, s.y0, s.rankBase]) expect(Number.isFinite(v)).toBe(true);
        }
    });

    it('scales with the shelves, not with the copies: n and 4n shelves cost about 4x (a quadratic control costs 16x), a million copies cost nothing', () => {
        const make = (n: number, copies: number) => Array.from({ length: n }, (_, i) => ({ count: copies, radius: 5 + (i % 17) }));
        const time = (n: number, copies = 60, reps = 20) => {
            const list = make(n, copies), out: OrderShelf[] = [];
            layoutOrderTower(list, out);
            const t = performance.now();
            for (let r = 0; r < reps; r++) layoutOrderTower(list, out);
            return (performance.now() - t) / reps;
        };
        const quadratic = (n: number) => {
            const t = performance.now();
            let sum = 0;
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sum += (i ^ j) & 1;
            return performance.now() - t + sum * 0;
        };
        const n = 4000;
        const base = Math.max(time(n), 0.05), big = time(4 * n);
        expect(big / base).toBeLessThan(10);
        // the control: the same measurement on an O(n^2) loop does fail that bound, so the bound can tell them apart
        const q = Math.max(quadratic(n), 0.05), q4 = quadratic(4 * n);
        expect(q4 / q).toBeGreaterThan(10);
        // the copies are never visited
        expect(time(100, 1e6) / Math.max(time(100, 1), 0.01)).toBeLessThan(5);
    });
});

/**
 * The shader's `applyLoop` in TypeScript (the constants are motion-loop.ts's, the GLSL is built from them; the string
 * checks below pin the structure). `home` is the incoming transform, `t` the distorted one (the other routes' output)
 */
type Mat = { x: Vec3, y: Vec3, z: Vec3, p: Vec3 };
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const progress = (phase: number, rank: number) => Math.min(1, Math.max(0, phase * (1 + LoopStagger) - rank * LoopStagger));
const ease = (u: number) => smooth(0, LoopHoldIn, u) * (1 - smooth(LoopHoldOut, 1, u));
const fall = (u: number) => u < LoopFallEnd ? (u / LoopFallEnd) ** 2 : u < LoopRestEnd ? 1 : 1 - smooth(LoopRestEnd, 1, u);
const hop = (u: number) => (u < LoopFallEnd || u >= LoopBounceEnd) ? 0 : 4 * ((u - LoopFallEnd) / (LoopBounceEnd - LoopFallEnd)) * (1 - (u - LoopFallEnd) / (LoopBounceEnd - LoopFallEnd));
type LoopWorld = { kind: 1 | 2 | 3, A: number, center: Vec3, R: number, up: Vec3, right: Vec3, origin: Vec3, arc: number, shelf: OrderShelf, instance: number };
const clone = (m: Mat): Mat => ({ x: Vec3.clone(m.x), y: Vec3.clone(m.y), z: Vec3.clone(m.z), p: Vec3.clone(m.p) });
function rotate(k: Vec3, th: number, v: Vec3) {
    // Rodrigues
    const c = Math.cos(th), s = Math.sin(th);
    const cr = Vec3.cross(Vec3(), k, v);
    const out = Vec3.scale(Vec3(), v, c);
    Vec3.scaleAndAdd(out, out, cr, s);
    Vec3.scaleAndAdd(out, out, k, Vec3.dot(k, v) * (1 - c));
    return out;
}
function applyLoop(w: LoopWorld, t: Mat, home: Mat, phase: number, rank: number): Mat {
    const u = progress(phase, rank);
    if (u <= 0 || u >= 1 || w.A <= LoopRest) return t;
    const out = clone(t);
    const from = home.p; // a pivot at the origin of the part
    if (w.kind === 1) {
        const e = ease(u) * w.A;
        const [sx, sy] = orderSlot(w.shelf, w.instance);
        const slot = Vec3.scaleAndAdd(Vec3(), Vec3.scaleAndAdd(Vec3(), w.origin, w.right, sx), w.up, sy);
        const toward = Vec3.cross(Vec3(), w.right, w.up);
        Vec3.scaleAndAdd(out.p, out.p, Vec3.sub(Vec3(), slot, from), e);
        Vec3.scaleAndAdd(out.p, out.p, toward, w.arc * Math.sin(Math.PI * e));
        return out;
    }
    if (w.kind === 2) {
        const d = Vec3.sub(Vec3(), from, w.center);
        const rho = Vec3.scaleAndAdd(Vec3(), d, w.up, -Vec3.dot(d, w.up));
        const r = Vec3.magnitude(rho);
        const x = (r / (LoopVortexCore * w.R)) ** 2;
        const om = x < 1e-4 ? 1 : (1 - Math.exp(-x)) / x;
        const e = ease(u) * w.A;
        const th = 2 * Math.PI * LoopVortexTurns * om * e;
        out.x = rotate(w.up, th, t.x); out.y = rotate(w.up, th, t.y); out.z = rotate(w.up, th, t.z);
        const lift = LoopVortexLift * w.R * e * (1 - 0.5 * Math.min(1, Math.max(0, r / w.R)));
        const q = rotate(w.up, th, Vec3.sub(Vec3(), t.p, w.center));
        Vec3.add(out.p, w.center, q);
        Vec3.scaleAndAdd(out.p, out.p, rotate(w.up, th, rho), LoopVortexExpand * e);
        Vec3.scaleAndAdd(out.p, out.p, w.up, lift);
        return out;
    }
    const D = Math.max(Vec3.dot(Vec3.sub(Vec3(), from, w.center), w.up) + LoopFloor * w.R, 0);
    Vec3.scaleAndAdd(out.p, out.p, w.up, -D * w.A * (fall(u) - LoopBounceHeight * hop(u)));
    return out;
}

describe('the motion loop (the shader\'s math, mirrored)', () => {
    const shelf: OrderShelf = { columns: 5, pitch: 40, y0: 0, rankBase: 0 };
    const world = (kind: 1 | 2 | 3, A = 1): LoopWorld => ({
        kind, A, center: Vec3.create(10, 20, 30), R: 200, up: Vec3.create(0, 1, 0), right: Vec3.create(1, 0, 0),
        origin: Vec3.create(10 + LoopTowerGap * 200, 20 - LoopFloor * 200, 30), arc: LoopTowerArc * 200, shelf, instance: 7,
    });
    const home = (): Mat => ({ x: Vec3.create(1, 0, 0), y: Vec3.create(0, 1, 0), z: Vec3.create(0, 0, 1), p: Vec3.create(60, 90, -20) });
    const same = (a: Mat, b: Mat) => (['x', 'y', 'z', 'p'] as const).every(k => Vec3.distance(a[k], b[k]) < 1e-9);
    const kinds: [string, 1 | 2 | 3][] = [['tower', 1], ['vortex', 2], ['gravity', 3]];

    it.each(kinds)('%s: every part is home at phase 0 and at phase 1, whatever its rank', (_n, kind) => {
        for (const rank of [0, 0.3, 0.99]) {
            const h = home();
            expect(same(applyLoop(world(kind), h, h, 0, rank), h)).toBe(true);
            expect(same(applyLoop(world(kind), h, h, 1, rank), h)).toBe(true);
        }
    });

    it.each(kinds)('%s: a part never changes size, at any phase, amplitude or rank', (_n, kind) => {
        for (const A of [0.3, 1]) {
            for (let phase = 0; phase <= 1.0001; phase += 0.02) {
                const h = home();
                const m = applyLoop(world(kind, A), h, h, phase, 0.4);
                for (const c of ['x', 'y', 'z'] as const) expect(Vec3.magnitude(m[c])).toBeCloseTo(1, 9);
                // and the matrix stays a rotation
                expect(Vec3.dot(m.x, m.y)).toBeCloseTo(0, 9);
            }
        }
    });

    it.each(kinds)('%s: continuous in the phase (no jump from one frame to the next) and leaves home', (_n, kind) => {
        let last = home().p, far = 0;
        for (let phase = 0; phase <= 1.0001; phase += 0.002) {
            const h = home();
            const m = applyLoop(world(kind), h, h, phase, 0.2);
            expect(Vec3.distance(m.p, last)).toBeLessThan(40);
            last = m.p;
            far = Math.max(far, Vec3.distance(m.p, h.p));
        }
        expect(far).toBeGreaterThan(50);
    });

    it('tower: at its hold a part is on its slot, at half amplitude halfway, at real size', () => {
        const w = world(1);
        const h = home();
        // rank 0: u = phase (1 + s), the hold is u in [LoopHoldIn, LoopHoldOut], the arc is zero at e = 1
        const phase = 0.5 / (1 + LoopStagger);
        const [sx, sy] = orderSlot(shelf, 7);
        const slot = Vec3.create(w.origin[0] + sx, w.origin[1] + sy, w.origin[2]);
        expect(Vec3.distance(applyLoop(w, h, h, phase, 0).p, slot)).toBeLessThan(1e-6);
        const half = applyLoop(world(1, 0.5), h, h, phase, 0).p;
        expect(Vec3.distance(half, Vec3.scaleAndAdd(Vec3(), Vec3.scale(Vec3(), h.p, 0.5), slot, 0.5))).toBeLessThan(w.arc + 1e-6);
    });

    it('vortex: the core turns more than the outside, a part keeps going round the axis and unwinds home', () => {
        const w = world(2);
        const at = (px: number) => { const h = home(); h.p = Vec3.create(10 + px, 20, 30); return h; };
        const turn = (px: number) => { const h = at(px); const m = applyLoop(w, h, h, 0.5 / (1 + LoopStagger), 0); return Math.abs(Math.atan2(m.x[2], m.x[0])); };
        expect(turn(5)).toBeGreaterThan(turn(300));
        // 1.5 turns at the core: the part ends up facing the other way
        const core = at(5);
        expect(applyLoop(w, core, core, 0.5 / (1 + LoopStagger), 0).x[0]).toBeLessThan(-0.99);
        // the swirl stays about the axis: the height changes only by the lift, the distance from the axis only by the growth
        const h = at(100);
        const m = applyLoop(w, h, h, 0.5 / (1 + LoopStagger), 0);
        expect(Math.hypot(m.p[0] - 10, m.p[2] - 30)).toBeCloseTo(100 * (1 + LoopVortexExpand), 6);
        expect(m.p[1] - 20).toBeGreaterThan(0);
    });

    it('gravity: a part falls to the floor below the scene, bounces, rests on it and rises back, the higher ones falling further', () => {
        const w = world(3);
        const floorY = 20 - LoopFloor * 200;
        const h = home();
        const y = (phase: number) => applyLoop(w, h, h, phase, 0).p[1];
        const u = (v: number) => v / (1 + LoopStagger);
        expect(y(u(LoopFallEnd * 0.5))).toBeLessThan(h.p[1]);
        expect(y(u((LoopFallEnd + LoopBounceEnd) / 2))).toBeGreaterThan(floorY + 1e-6);
        expect(y(u((LoopBounceEnd + LoopRestEnd) / 2))).toBeCloseTo(floorY, 6);
        expect(y(u(0.8))).toBeGreaterThan(floorY);
        const high = { ...home(), p: Vec3.create(60, 190, -20) };
        const rest = u((LoopBounceEnd + LoopRestEnd) / 2);
        expect(applyLoop(w, high, high, rest, 0).p[1]).toBeCloseTo(floorY, 6);
        expect(high.p[1] - floorY).toBeGreaterThan(h.p[1] - floorY);
    });

    it('is added to what the other routes did, not instead of it: a shake of the transform survives the flight', () => {
        for (const kind of [1, 2, 3] as const) {
            const w = world(kind);
            const h = home();
            const shaken = clone(h);
            Vec3.add(shaken.p, shaken.p, Vec3.create(3, -2, 5));
            const phase = 0.5 / (1 + LoopStagger);
            const a = applyLoop(w, h, h, phase, 0).p, b = applyLoop(w, shaken, h, phase, 0).p;
            // the tower and the fall carry the shake as it is, the vortex swirls it with the part: never lost, never scaled
            if (kind === 2) expect(Vec3.distance(b, a)).toBeCloseTo(Vec3.magnitude(Vec3.create(3, -2, 5)), 9);
            else expect(Vec3.distance(b, Vec3.add(Vec3(), a, Vec3.create(3, -2, 5)))).toBeLessThan(1e-9);
        }
    });

    it('is the same arithmetic in the shader: the constants are the TypeScript ones, the loop is added after the other routes and nothing scales a part', () => {
        for (const [name, v] of Object.entries({ LoopRest, LoopStagger, LoopHoldIn, LoopHoldOut, LoopVortexTurns, LoopVortexCore, LoopVortexExpand, LoopVortexLift, LoopFloor, LoopFallEnd, LoopBounceEnd, LoopRestEnd, LoopBounceHeight })) {
            expect(common_animation).toContain(`#define ${name} ${v}`);
        }
        expect(common_animation).toContain('clamp(uLoopPhase * (1.0 + LoopStagger) - rank * LoopStagger, 0.0, 1.0)');
        expect(common_animation).toContain('return applyLoop(applyObjectTransform(applyTumble(transform, instanceIndex, uObjectId), instanceIndex, uObjectId), transform, instanceIndex);');
        // an object with no slot is untouched, and so is every object at rest
        expect(common_animation).toMatch(/if \(uOrderDrive <= LoopRest \|\| uOrderLayout\.x <= 0\.0\) return transform;/);
        // the rotation about the axis, column by column (Rodrigues, column-major mat3): a transposed matrix turns the other way
        expect(common_animation).toContain('cs + k.x * k.x * (1.0 - cs), k.y * k.x * (1.0 - cs) + k.z * sn, k.z * k.x * (1.0 - cs) - k.y * sn,');
        expect(common_animation).toContain('k.x * k.y * (1.0 - cs) - k.z * sn, cs + k.y * k.y * (1.0 - cs), k.z * k.y * (1.0 - cs) + k.x * sn,');
        expect(common_animation).toContain('k.x * k.z * (1.0 - cs) + k.y * sn, k.y * k.z * (1.0 - cs) - k.x * sn, cs + k.z * k.z * (1.0 - cs)');
        // the part's pivot is part of the home position
        expect(common_animation).toContain('home[3].xyz + mat3(home) * uOrderPivot.xyz');
        // every constant is a float literal (GLSL ES does not convert an int)
        for (const m of common_animation.matchAll(/#define Loop\w+ (\S+)/g)) expect(m[1]).toMatch(/^\d*\.?\d+(e-?\d+)?$/);
        expect(common_animation).not.toMatch(/#define Loop\w+ \d+\n/);
        // no scaling: no scale of the matrix columns by a factor, no impostor radius factor
        expect(common_animation).not.toMatch(/\[[012]\]\.xyz \*= k;/);
        expect(common_animation).not.toContain('orderScale');
    });
});

describe('order tower placement', () => {
    const camera = (): OrderCamera => ({ position: Vec3.create(0, 0, 1000), target: Vec3.create(0, 0, 0), up: Vec3.create(0, 1, 0) });
    const scene = (): OrderScene => ({ center: Vec3.create(5, 6, 7), radius: 300 });
    const basis = (): OrderBasis => ({ version: 0, origin: Vec3(), arc: 0, right: Vec3(), up: Vec3(), rankSpan: 1, center: Vec3(), radius: 1 });

    it('stands beside the scene on the camera\'s right, its foot on the gravity floor, and bumps the version', () => {
        const b = basis();
        placeOrderTower(camera(), scene(), b);
        expect(Vec3.distance(b.right, Vec3.create(1, 0, 0))).toBeCloseTo(0);
        expect(Vec3.distance(b.up, Vec3.create(0, 1, 0))).toBeCloseTo(0);
        expect(b.origin[0]).toBeCloseTo(5 + LoopTowerGap * 300);
        expect(b.origin[1]).toBeCloseTo(6 - LoopFloor * 300);
        expect(b.origin[2]).toBeCloseTo(7);
        expect(b.arc).toBeCloseTo(LoopTowerArc * 300);
        expect(Array.from(b.center)).toEqual([5, 6, 7]);
        expect(b.radius).toBe(300);
        expect(b.version).toBe(1);
    });

    it('does not depend on the camera\'s field of view or distance, only on its directions', () => {
        const a = basis(), c = basis();
        placeOrderTower(camera(), scene(), a);
        placeOrderTower({ ...camera(), position: Vec3.create(0, 0, 50) }, scene(), c);
        expect(Array.from(a.origin)).toEqual(Array.from(c.origin));
    });

    it('a degenerate camera (up along the view, or standing on its target) still gives a unit, square basis', () => {
        for (const cam of [
            { position: Vec3.create(10, 0, 0), target: Vec3(), up: Vec3.create(1, 0, 0) },
            { position: Vec3(), target: Vec3(), up: Vec3.create(0, 1, 0) },
            { position: Vec3.create(0, 5, 0), target: Vec3(), up: Vec3.create(0, 1, 0) },
        ]) {
            const b = basis();
            placeOrderTower(cam, scene(), b);
            expect(Vec3.magnitude(b.right)).toBeCloseTo(1);
            expect(Vec3.magnitude(b.up)).toBeCloseTo(1);
            expect(Vec3.dot(b.right, b.up)).toBeCloseTo(0);
        }
    });

    it('follows a camera that has turned: right is its right whichever way it looks', () => {
        const cam = { ...camera(), position: Vec3.create(1000, 0, 0), up: Vec3.create(0, 1, 0) };
        const b = basis();
        placeOrderTower(cam, scene(), b);
        // viewed from +x with up y, right = dir x up = (-1,0,0)x(0,1,0) = (0,0,-1)
        expect(b.right[0]).toBeCloseTo(0);
        expect(b.right[2]).toBeCloseTo(-1);
        expect(Vec3.dot(b.right, b.up)).toBeCloseTo(0);
    });
});

/** a fake scene: parts that share groups, a camera, a drive */
function fakeScene(groups: { count: number, radius: number, objects: number }[]) {
    const parts: OrderPart[] = [];
    const makeValues = () => ({ uOrderLayout: ValueCell.create(Vec4.zero()), uOrderPivot: ValueCell.create(Vec4.zero()) });
    groups.forEach((g, gi) => {
        const group = { gi };
        for (let o = 0; o < g.objects; o++) {
            parts.push({ values: makeValues(), instanceCount: g.count, group, pivot: Vec3.create(gi, 2 * gi, 3 * gi), radius: g.radius });
        }
    });
    let drive = 0, phase = 0;
    let walks = 0, cameraReads = 0, draws = 0, radius = 300;
    const basis: OrderBasis = { version: 0, origin: Vec3(), arc: 0, right: Vec3(), up: Vec3(), rankSpan: 1, center: Vec3(), radius: 1 };
    const scratch: OrderPart = { values: undefined as any, instanceCount: 0, group: {}, pivot: Vec3(), radius: 0 };
    const ports: OrderTowerPorts = {
        drive: () => drive,
        phase: () => phase,
        basis,
        requestDraw: () => { draws++; },
        camera: () => { cameraReads++; return { position: Vec3.create(0, 0, 1000), target: Vec3(), up: Vec3.create(0, 1, 0) }; },
        scene: () => ({ center: Vec3(), radius }),
        forEachPart: visit => {
            walks++;
            for (const p of parts) { Object.assign(scratch, p); visit(scratch); }
        },
    };
    return { parts, ports, basis, setDrive: (d: number) => { drive = d; }, setPhase: (p: number) => { phase = p; }, setRadius: (r: number) => { radius = r; }, counts: () => ({ walks, cameraReads }), draws: () => draws, makeValues };
}

describe('OrderTower, a scene that changes while the loop runs', () => {
    it('a group that appears mid-round stays home and joins at the next wrap; the parts in flight keep their slots and ranks', () => {
        const scene = fakeScene([{ count: 8, radius: 30, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1); scene.setPhase(0.05);
        tower.update();
        scene.setPhase(0.4);
        const before = Array.from(scene.parts[0].values.uOrderLayout.ref.value).concat(Array.from(scene.parts[0].values.uOrderPivot.ref.value));
        const late = { values: scene.makeValues(), instanceCount: 60, group: { late: 1 }, pivot: Vec3(), radius: 90 };
        scene.parts.push(late);
        tower.update();
        expect(late.values.uOrderLayout.ref.value[0]).toBe(0);
        expect(Array.from(scene.parts[0].values.uOrderLayout.ref.value).concat(Array.from(scene.parts[0].values.uOrderPivot.ref.value))).toEqual(before);
        scene.setPhase(0.01);
        tower.update();
        expect(late.values.uOrderLayout.ref.value[0]).toBeGreaterThan(0);
    });

    it('a loop that started on an empty scene lays the parts out at the next wrap, not when they appear', () => {
        const scene = fakeScene([]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1); scene.setPhase(0.02);
        tower.update();
        scene.setPhase(0.5);
        const part = { values: scene.makeValues(), instanceCount: 10, group: {}, pivot: Vec3(), radius: 30 };
        scene.parts.push(part);
        tower.update();
        expect(part.values.uOrderLayout.ref.value[0]).toBe(0);
        scene.setPhase(0.03);
        tower.update();
        expect(part.values.uOrderLayout.ref.value[0]).toBeGreaterThan(0);
    });
});

describe('OrderTower, while the loop stays out', () => {
    it('stands the loop again where it wraps (every part is home), from the scene and camera of that moment, and not before', () => {
        const scene = fakeScene([{ count: 8, radius: 30, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(0.5);
        scene.setPhase(0.1);
        tower.update();
        scene.setRadius(2000);
        for (const p of [0.3, 0.6, 0.9]) { scene.setPhase(p); tower.update(); }
        expect(scene.counts().cameraReads).toBe(1);
        expect(scene.basis.radius).toBe(300);
        scene.setPhase(0.02);
        tower.update();
        expect(scene.counts().cameraReads).toBe(2);
        expect(scene.basis.radius).toBe(2000);
    });
});

describe('OrderTower', () => {
    it('does nothing at rest: no walk, no camera read', () => {
        const scene = fakeScene([{ count: 60, radius: 30, objects: 2 }]);
        const tower = new OrderTower(scene.ports);
        for (let i = 0; i < 5; i++) tower.update();
        expect(scene.counts()).toEqual({ walks: 0, cameraReads: 0 });
        expect(scene.parts[0].values.uOrderLayout.ref.value[0]).toBe(0);
        expect(tower.isOut).toBe(false);
    });

    it('lays the tower out once when the drive leaves rest, the representations of one group sharing one shelf and one pivot', () => {
        const scene = fakeScene([{ count: 60, radius: 30, objects: 3 }, { count: 4, radius: 90, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(0.2);
        tower.update();
        expect(tower.isOut).toBe(true);
        expect(scene.counts().cameraReads).toBe(1);
        const [a, b, c, d] = scene.parts.map(p => ({ layout: Array.from(p.values.uOrderLayout.ref.value), pivot: Array.from(p.values.uOrderPivot.ref.value) }));
        expect(a).toEqual(b);
        expect(b).toEqual(c);
        expect(a.layout[0]).toBeGreaterThan(0);
        expect(d.layout[0]).toBeGreaterThan(0);
        expect(d.layout).not.toEqual(a.layout);
        expect(a.pivot.slice(0, 3)).toEqual([0, 0, 0]);
        expect(d.pivot.slice(0, 3)).toEqual([1, 2, 3]);
        // the larger part's shelf is the bottom one, so it leaves first
        expect(d.pivot[3]).toBe(0);
        expect(a.pivot[3]).toBeCloseTo(0.5);
        expect(scene.basis.version).toBe(1);
        expect(scene.basis.rankSpan).toBeCloseTo(0.5);
        // a steady frame while out: one walk, no new layout, no camera read, no uniform write
        const walks = scene.counts().walks;
        const versions = scene.parts.map(p => p.values.uOrderLayout.ref.version);
        for (let i = 0; i < 10; i++) tower.update();
        expect(scene.counts()).toEqual({ walks: walks + 10, cameraReads: 1 });
        expect(scene.parts.map(p => p.values.uOrderLayout.ref.version)).toEqual(versions);
        expect(scene.basis.version).toBe(1);
    });

    it('a render object rebuilt while the parts are out gets its slot, the tower does not move', () => {
        const scene = fakeScene([{ count: 60, radius: 30, objects: 2 }, { count: 10, radius: 50, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1);
        tower.update();
        const before = Array.from(scene.parts[1].values.uOrderLayout.ref.value);
        const origin = Array.from(scene.basis.origin);
        // the scene has changed since; a rebuild must not move the tower
        scene.setRadius(100);
        // the second representation of the first group is rebuilt: new values, no slot yet
        scene.parts[1] = { ...scene.parts[1], values: scene.makeValues() };
        expect(scene.parts[1].values.uOrderLayout.ref.value[0]).toBe(0);
        tower.update();
        expect(Array.from(scene.parts[1].values.uOrderLayout.ref.value)).toEqual(before);
        expect(scene.basis.version).toBe(1);
        expect(Array.from(scene.basis.origin)).toEqual(origin);
        expect(scene.counts().cameraReads).toBe(1);
        // the same rebuild of an object whose copies changed
        const pitch = scene.parts[0].values.uOrderLayout.ref.value[1];
        scene.parts[0].instanceCount = 8000;
        tower.update();
        // a part keeps its size: more copies change the columns, never the pitch
        expect(scene.parts[0].values.uOrderLayout.ref.value[1]).toBe(pitch);
        expect(scene.parts[0].values.uOrderLayout.ref.value[3]).toBe(1);
    });

    it('asks for a draw after each layout, since a held drive would not draw again, and keeps no group between departures', () => {
        const scene = fakeScene([{ count: 8, radius: 30, objects: 2 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1);
        tower.update();
        expect(scene.draws()).toBe(1);
        tower.update();
        expect(scene.draws()).toBe(1);
        scene.parts[1] = { ...scene.parts[1], values: scene.makeValues() };
        tower.update();
        expect(scene.draws()).toBe(2);
        expect((tower as any).shelfOfGroup.size).toBe(0);
    });

    it('lays out again at the next departure, from the camera of that moment', () => {
        const scene = fakeScene([{ count: 8, radius: 30, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1);
        tower.update();
        scene.setDrive(0);
        tower.update();
        expect(tower.isOut).toBe(false);
        scene.setDrive(0.5);
        tower.update();
        expect(scene.counts().cameraReads).toBe(2);
        expect(scene.basis.version).toBe(2);
    });

    it('scales with the render objects: a walk of n and of 4n objects costs about 4x', () => {
        const run = (n: number) => {
            const scene = fakeScene([{ count: 60, radius: 30, objects: n }]);
            const tower = new OrderTower(scene.ports);
            scene.setDrive(1);
            tower.update();
            const t = performance.now();
            for (let i = 0; i < 50; i++) tower.update();
            return performance.now() - t;
        };
        const n = 2000;
        expect(run(4 * n) / Math.max(run(n), 0.05)).toBeLessThan(10);
        // the control: an O(n^2) walk fails the same bound
        const quad = (m: number) => { const t = performance.now(); let x = 0; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) x += (i ^ j) & 1; return performance.now() - t + x * 0; };
        expect(quad(4 * n) / Math.max(quad(n), 0.05)).toBeGreaterThan(10);
    });
});
