/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import type { OrderBasis } from '../../../mol-gl/renderer';
import { common_animation } from '../../../mol-gl/shader/chunks/common-animation.glsl';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../../../mol-math/linear-algebra/3d/vec4';
import { ValueCell } from '../../../mol-util/value-cell';
import { layoutOrderTower, OrderCamera, OrderPart, OrderShelf, OrderShelfInput, OrderStagger, orderProgress, orderSlot, OrderTower, OrderTowerPorts, placeOrderTower, SlotPadding } from '../order-tower';

const inputs = (...spec: [count: number, radius: number][]): OrderShelfInput[] => spec.map(([count, radius]) => ({ count, radius }));
const W = 600, H = 1000;

function slotRect(shelf: OrderShelf, instance: number, input: OrderShelfInput) {
    const [x, y] = orderSlot(shelf, instance);
    const half = input.radius * shelf.scale;
    return { x0: x - half, x1: x + half, y0: y - half + shelf.y0 * 0, y1: y + half };
}

describe('order tower layout', () => {
    it('stacks one shelf per input, the largest radius at the bottom, ties in input order', () => {
        const shelves = layoutOrderTower(inputs([10, 20], [10, 50], [10, 50], [3, 5]), W, H);
        expect(shelves).toHaveLength(4);
        const bottomToTop = [1, 2, 0, 3];
        for (let k = 1; k < 4; k++) expect(shelves[bottomToTop[k]].y0).toBeGreaterThan(shelves[bottomToTop[k - 1]].y0);
        expect(shelves[1].y0).toBe(0);
        expect(shelves[1].rankBase).toBe(0);
        expect(shelves[3].rankBase).toBeCloseTo(3 / 4);
    });

    it('a shelf is never wider than the tower, even for one large part among small ones', () => {
        for (const w of [300, 410.9, 583.5]) {
            const list = inputs([1, 500], [60, 30]);
            for (const s of layoutOrderTower(list, w, 704)) expect(s.columns * s.pitch).toBeLessThanOrEqual(w * (1 + 1e-9));
        }
    });

    it('every slot is inside the tower, inside its shelf and clear of every other slot of the shelf', () => {
        const list = inputs([60, 87], [60, 40], [5, 300], [1, 2000], [100000, 12]);
        const shelves = layoutOrderTower(list, W, H);
        let top = 0;
        list.forEach((input, i) => {
            const s = shelves[i];
            const rows = Math.ceil(input.count / s.columns);
            expect(s.columns).toBeGreaterThanOrEqual(1);
            expect(s.columns * s.pitch).toBeLessThanOrEqual(W * (1 + 1e-9));
            expect(s.pitch).toBeCloseTo(2 * input.radius * SlotPadding * s.scale, 9);
            expect(s.scale).toBeLessThanOrEqual(1);
            top = Math.max(top, s.y0 + rows * s.pitch);
            // slots of one shelf do not overlap: the last copy's cell is the row below or the column beside the first's
            const a = slotRect(s, 0, input), b = slotRect(s, input.count - 1, input);
            if (input.count > 1) expect(a.x0 !== b.x0 || a.y1 <= b.y0 || b.y1 <= a.y0).toBe(true);
        });
        expect(top).toBeLessThanOrEqual(H * (1 + 1e-9));
    });

    it('a shelf of many small copies is a band of small parts, a shelf of a few large ones is not shrunk below its band', () => {
        const shelves = layoutOrderTower(inputs([100000, 10], [3, 100]), W, H);
        expect(shelves[0].scale).toBeLessThan(shelves[1].scale);
        expect(shelves[0].scale).toBeLessThan(0.2);
    });

    it('the slot of copy i is (i mod columns, i / columns), row by row', () => {
        const s: OrderShelf = { columns: 4, pitch: 10, y0: 100, scale: 1, rankBase: 0 };
        expect(orderSlot(s, 0)).toEqual([5, 105]);
        expect(orderSlot(s, 3)).toEqual([35, 105]);
        expect(orderSlot(s, 4)).toEqual([5, 115]);
        expect(orderSlot(s, 11)).toEqual([35, 125]);
    });

    it('an empty scene or a degenerate tower gives no shelves and no NaN', () => {
        expect(layoutOrderTower([], W, H)).toEqual([]);
        for (const s of layoutOrderTower(inputs([0, 0], [5, 1e-12]), W, H)) {
            for (const v of [s.columns, s.pitch, s.y0, s.scale, s.rankBase]) expect(Number.isFinite(v)).toBe(true);
        }
        // no room: no columns, which the shader reads as no slot (the part stays)
        expect(layoutOrderTower(inputs([3, 5], [1, 1]), 0, H).map(s => s.columns)).toEqual([0, 0]);
    });

    it('scales with the shelves, not with the copies: n and 4n shelves cost about 4x (a quadratic control costs 16x), a million copies cost nothing', () => {
        const make = (n: number, copies: number) => Array.from({ length: n }, (_, i) => ({ count: copies, radius: 5 + (i % 17) }));
        const time = (n: number, copies = 60, reps = 20) => {
            const list = make(n, copies), out: OrderShelf[] = [];
            layoutOrderTower(list, W, H, out);
            const t = performance.now();
            for (let r = 0; r < reps; r++) layoutOrderTower(list, W, H, out);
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

describe('order flight', () => {
    it('is the assembly at drive 0 and every part on its slot at drive 1, whatever its rank', () => {
        for (const rank of [0, 0.3, 0.99]) {
            for (let i = 0; i < 5; i++) {
                expect(orderProgress(0, rank, 0.01, i, 5)).toBe(0);
                expect(orderProgress(1, rank, 0.01, i, 5)).toBe(1);
            }
        }
    });

    it('is monotone in the drive, staggered by rank (a lower rank leaves first), and eased', () => {
        let last = 0;
        for (let d = 0; d <= 1.0001; d += 0.01) {
            const p = orderProgress(d, 0.5, 0.1, 3, 10);
            expect(p).toBeGreaterThanOrEqual(last - 1e-12);
            last = p;
        }
        for (const d of [0.2, 0.4, 0.6, 0.8]) {
            expect(orderProgress(d, 0, 0.05, 0, 10)).toBeGreaterThanOrEqual(orderProgress(d, 0.9, 0.05, 0, 10));
        }
        // a part with the lowest rank starts moving as soon as the drive does, the last one after OrderStagger/(1+OrderStagger)
        expect(orderProgress(0.01, 0, 0.1, 0, 10)).toBeGreaterThan(0);
        expect(orderProgress(OrderStagger / (1 + OrderStagger) - 1e-6, 1, 0, 0, 10)).toBe(0);
        // ease: slower than linear at the ends
        expect(orderProgress(0.1 / 1.5, 0, 0, 0, 1)).toBeLessThan(0.1);
    });

    it('is the same arithmetic in the shader: its stagger and rest constants are the TypeScript ones', () => {
        expect(common_animation).toContain(`#define OrderStagger ${OrderStagger}`);
        expect(common_animation).toContain('#define OrderRest 0.001');
        expect(common_animation).toContain('clamp(uOrderDrive * (1.0 + OrderStagger) - rank * OrderStagger, 0.0, 1.0)');
        expect(common_animation).toContain('p * p * (3.0 - 2.0 * p)');
        // an object with no slot is untouched, and so is every object at rest
        expect(common_animation).toMatch(/if \(uOrderDrive <= OrderRest \|\| uOrderLayout\.x <= 0\.0\) return transform;/);
    });
});

describe('order tower placement', () => {
    const camera = (): OrderCamera => ({ position: Vec3.create(0, 0, 1000), target: Vec3.create(0, 0, 0), up: Vec3.create(0, 1, 0), fov: Math.PI / 2, halfHeight: 1, aspect: 2 });
    const basis = (): OrderBasis => ({ version: 0, origin: Vec3(), arc: 0, right: Vec3(), up: Vec3(), rankSpan: 1 });

    it('stands on the camera\'s right, inside the view, at the target\'s depth, and bumps the version', () => {
        const b = basis();
        const { width, height } = placeOrderTower(camera(), b);
        expect(Vec3.distance(b.right, Vec3.create(1, 0, 0))).toBeCloseTo(0);
        expect(Vec3.distance(b.up, Vec3.create(0, 1, 0))).toBeCloseTo(0);
        // half height 1000, half width 2000: the corner at 0.3 of the half width to the right, 0.85 of the half height down
        expect(b.origin[0]).toBeCloseTo(600);
        expect(b.origin[1]).toBeCloseTo(-850);
        expect(b.origin[2]).toBeCloseTo(0);
        expect(width).toBeCloseTo(0.62 * 2000);
        expect(height).toBeCloseTo(1700);
        expect(b.origin[0] + width).toBeLessThan(2000);
        expect(b.version).toBe(1);
    });

    it('follows a camera that has turned: right is its right whichever way it looks', () => {
        const cam = { ...camera(), position: Vec3.create(1000, 0, 0), up: Vec3.create(0, 1, 0) };
        const b = basis();
        placeOrderTower(cam, b);
        // looking along -x, the right hand is +z... viewed from +x with up y, right = dir x up = (-1,0,0)x(0,1,0) = (0,0,-1)
        expect(b.right[0]).toBeCloseTo(0);
        expect(b.right[2]).toBeCloseTo(-1);
        expect(Vec3.dot(b.right, b.up)).toBeCloseTo(0);
    });

    it('an orthographic camera is sized like a perspective one: by its field of view and distance', () => {
        // the ports pass state.fov in both projections (camera.ts derives the ortho zoom from them)
        const b = basis();
        const { height } = placeOrderTower({ ...camera(), position: Vec3.create(0, 0, 100) }, b);
        expect(height).toBeCloseTo(1.7 * 100 * Math.tan(Math.PI / 4));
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
    let drive = 0;
    let walks = 0, cameraReads = 0, draws = 0, fov = Math.PI / 3;
    const basis: OrderBasis = { version: 0, origin: Vec3(), arc: 0, right: Vec3(), up: Vec3(), rankSpan: 1 };
    const scratch: OrderPart = { values: undefined as any, instanceCount: 0, group: {}, pivot: Vec3(), radius: 0 };
    const ports: OrderTowerPorts = {
        drive: () => drive,
        basis,
        requestDraw: () => { draws++; },
        camera: () => { cameraReads++; return { position: Vec3.create(0, 0, 1000), target: Vec3(), up: Vec3.create(0, 1, 0), fov, halfHeight: 1, aspect: 1.5 }; },
        forEachPart: visit => {
            walks++;
            for (const p of parts) { Object.assign(scratch, p); visit(scratch); }
        },
    };
    return { parts, ports, basis, setDrive: (d: number) => { drive = d; }, setFov: (f: number) => { fov = f; }, counts: () => ({ walks, cameraReads }), draws: () => draws, makeValues };
}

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
        // the camera has moved since (the preset's zoom narrows the field of view); a rebuild must not move the tower
        scene.setFov(Math.PI / 5);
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
        expect(scene.parts[0].values.uOrderLayout.ref.value[1]).toBeLessThan(pitch);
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
