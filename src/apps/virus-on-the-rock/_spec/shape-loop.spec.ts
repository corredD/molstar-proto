/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import type { MotionLoopKind } from '../../../mol-geo/geometry/motion-loop';
import type { OrderBasis } from '../../../mol-gl/renderer';
import type { ShapeTargets } from '../../../mol-gl/shape-target-texture';
import { Mat4 } from '../../../mol-math/linear-algebra/3d/mat4';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../../../mol-math/linear-algebra/3d/vec4';
import { ValueCell } from '../../../mol-util/value-cell';
import { loopReach, OrderPart, OrderTower, OrderTowerPorts, SlotPadding } from '../order-tower';
import { pictureDensity, ShapeSources } from '../shape-sources';
import { layoutShape, matchAlongCurve, ProceduralShapes, rasterizeProcedural, ShapeDensity, ShapeKind, ShapeLayout, ShapeMaskLevel, ShapeSource } from '../shape-targets';

// a small deterministic generator, so a failure is repeatable
function rng(seed: number) {
    let s = seed >>> 0;
    return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** the quadratic control (review S5): the same n -> 4n ratio on an O(n^2) loop, which the guards' bound must tell apart */
function quadraticRatio(n: number) {
    const run = (m: number) => {
        const t = performance.now();
        let sum = 0;
        for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) sum += (i ^ j) & 1;
        return performance.now() - t + sum * 0;
    };
    run(n);
    return run(4 * n) / Math.max(run(n), 0.05);
}

/** every pair of slots that overlap, found through a grid of cells of the largest slot diameter: O(n) for spread slots */
function overlaps(layout: ShapeLayout, kinds: ReadonlyArray<ShapeKind>) {
    const xs: number[] = [], ys: number[] = [], rs: number[] = [];
    layout.positions.forEach((p, k) => {
        for (let i = 0; i < kinds[k].count; i++) { xs.push(p[3 * i]); ys.push(p[3 * i + 1]); rs.push(kinds[k].radius * SlotPadding); }
    });
    const rmax = Math.max(...rs), cell = 2 * rmax;
    const grid = new Map<string, number[]>();
    xs.forEach((x, i) => {
        const key = `${Math.floor(x / cell)},${Math.floor(ys[i] / cell)}`;
        (grid.get(key) ?? grid.set(key, []).get(key)!).push(i);
    });
    let bad = 0;
    xs.forEach((x, i) => {
        const cx = Math.floor(x / cell), cy = Math.floor(ys[i] / cell);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            for (const j of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
                if (j <= i) continue;
                if (Math.hypot(x - xs[j], ys[i] - ys[j]) < rs[i] + rs[j] - 1e-6) bad++;
            }
        }
    });
    return bad;
}

/** the quadratic control: every pair */
function overlapsBrute(layout: ShapeLayout, kinds: ReadonlyArray<ShapeKind>) {
    const pts: [number, number, number][] = [];
    layout.positions.forEach((p, k) => { for (let i = 0; i < kinds[k].count; i++) pts.push([p[3 * i], p[3 * i + 1], kinds[k].radius * SlotPadding]); });
    let bad = 0;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < pts[i][2] + pts[j][2] - 1e-6) bad++;
    }
    return bad;
}

/** the density under a shape-local point (the layout centres the mask's bounding box on 0) */
function densityAt(d: ShapeDensity, layout: ShapeLayout, x: number, y: number) {
    const px = Math.floor(layout.box[0] + (x + layout.width / 2) / layout.pixel);
    const py = Math.floor(layout.box[1] + (layout.height / 2 - y) / layout.pixel);
    if (px < 0 || py < 0 || px >= d.width || py >= d.height) return 0;
    return d.data[py * d.width + px];
}

const mixed: ShapeKind[] = [{ count: 60, radius: 30 }, { count: 60, radius: 24 }, { count: 60, radius: 21 }, { count: 300, radius: 8 }];

describe('shape targets: the shapes', () => {
    it.each(ProceduralShapes.map(s => [s]))('%s is drawn with no download: a raster with something in it and an empty border', name => {
        const d = rasterizeProcedural(name, 96);
        expect(d.width).toBe(96);
        let inside = 0;
        for (let i = 0; i < d.data.length; i++) if (d.data[i] > 0.5) inside++;
        expect(inside).toBeGreaterThan(0.05 * d.data.length);
        for (let x = 0; x < 96; x++) expect(d.data[x]).toBe(0);
    });
});

describe('shape targets: the outline reads with few parts', () => {
    it.each([['heart'], ['star']] as const)('%s: its rim is dense and its inside lighter but still in the shape, so few parts draw the outline first', name => {
        const d = rasterizeProcedural(name, 128);
        let rim = 0, inside = 0;
        for (let i = 0; i < d.data.length; i++) {
            if (d.data[i] === 1) rim++;
            else if (d.data[i] > 0.25) inside++;
        }
        expect(rim).toBeGreaterThan(0);
        expect(inside).toBeGreaterThan(rim / 2);
        // the centre is inside, not rim
        expect(d.data[64 * 128 + 64]).toBeLessThan(1);
        expect(d.data[64 * 128 + 64]).toBeGreaterThan(0.25);
    });
});

describe('shape targets: placement', () => {
    it.each(ProceduralShapes.map(s => [s]))('%s: every copy placed, no two slots overlap, every target inside the shape', name => {
        const d = rasterizeProcedural(name, 128);
        const layout = layoutShape(d, mixed, 7);
        let outside = 0;
        layout.positions.forEach((p, k) => {
            expect(p.length).toBe(3 * mixed[k].count);
            for (let i = 0; i < mixed[k].count; i++) {
                expect(Number.isFinite(p[3 * i])).toBe(true);
                if (densityAt(d, layout, p[3 * i], p[3 * i + 1]) <= ShapeMaskLevel) outside++;
            }
        });
        expect(outside).toBe(0);
        expect(overlaps(layout, mixed)).toBe(0);
    });

    it('a slot is the part\'s real bounding diameter x SlotPadding: the layout grows the shape, never the parts', () => {
        const d = rasterizeProcedural('heart', 96);
        const small = layoutShape(d, [{ count: 100, radius: 10 }], 1);
        const big = layoutShape(d, [{ count: 100, radius: 40 }], 1);
        expect(big.slots[0]).toBeCloseTo(40 * SlotPadding, 9);
        expect(small.slots[0]).toBeCloseTo(10 * SlotPadding, 9);
        // four times the radius, four times the shape
        expect(big.width / small.width).toBeGreaterThan(3);
        expect(big.width / small.width).toBeLessThan(5.5);
        // the shape holds the slots' area and not much more
        const slotArea = 100 * Math.PI * (40 * SlotPadding) ** 2;
        expect(big.width * big.height).toBeGreaterThan(slotArea);
        expect(big.width * big.height).toBeLessThan(10 * slotArea);
    });

    it('agrees with the pairwise (quadratic) control on a small scene', () => {
        const kinds: ShapeKind[] = [{ count: 40, radius: 12 }, { count: 90, radius: 5 }];
        const layout = layoutShape(rasterizeProcedural('star', 96), kinds, 3);
        expect(overlapsBrute(layout, kinds)).toBe(0);
        expect(overlaps(layout, kinds)).toBe(0);
    });

    it('a dense picture draws its dark part: targets land where it is densest first', () => {
        // left half dense, right half light grey
        const w = 64, h = 64, data = new Float32Array(w * h);
        for (let y = 4; y < 60; y++) for (let x = 4; x < 60; x++) data[y * w + x] = x < 32 ? 1 : 0.4;
        const layout = layoutShape({ width: w, height: h, data }, [{ count: 80, radius: 5 }], 2);
        let left = 0;
        for (let i = 0; i < 80; i++) if (layout.positions[0][3 * i] < 0) left++;
        expect(left).toBeGreaterThan(48);
    });

    it('a relief lifts the denser part toward the camera, a flat shape has none', () => {
        const w = 32, h = 32, data = new Float32Array(w * h);
        for (let y = 2; y < 30; y++) for (let x = 2; x < 30; x++) data[y * w + x] = x < 16 ? 1 : 0.5;
        const kinds = [{ count: 30, radius: 3 }];
        const flat = layoutShape({ width: w, height: h, data }, kinds, 1);
        expect(flat.positions[0].filter((_, i) => i % 3 === 2).every(z => z === 0)).toBe(true);
        const lifted = layoutShape({ width: w, height: h, data }, kinds, 1, 0.5);
        expect(Math.max(...lifted.positions[0].filter((_, i) => i % 3 === 2))).toBeGreaterThan(0);
    });

    it('is deterministic for one seed, and another seed gives another arrangement', () => {
        const d = rasterizeProcedural('smiley', 96);
        const a = layoutShape(d, mixed, 5), b = layoutShape(d, mixed, 5), c = layoutShape(d, mixed, 6);
        expect(Array.from(a.positions[3])).toEqual(Array.from(b.positions[3]));
        expect(Array.from(a.positions[3])).not.toEqual(Array.from(c.positions[3]));
    });

    it('the reach holds every slot: a sphere about the shape\'s centre', () => {
        const layout = layoutShape(rasterizeProcedural('face', 128), mixed, 1);
        layout.positions.forEach((p, k) => {
            for (let i = 0; i < mixed[k].count; i++) expect(Math.hypot(p[3 * i], p[3 * i + 1], p[3 * i + 2]) + layout.slots[k]).toBeLessThanOrEqual(layout.reach + 1e-9);
        });
    });

    it('an empty picture or no parts give no NaN', () => {
        const empty = layoutShape({ width: 8, height: 8, data: new Float32Array(64) }, [{ count: 5, radius: 2 }], 1);
        expect(empty.positions[0].every(Number.isFinite)).toBe(true);
        expect(layoutShape(rasterizeProcedural('heart', 32), [], 1).positions).toEqual([]);
    });

    it('scales as n log n: n and 4n copies cost about 4x (a quadratic control costs 16x)', () => {
        const d = rasterizeProcedural('heart', 128);
        const time = (n: number) => {
            const kinds = [{ count: n, radius: 10 }, { count: n, radius: 6 }];
            layoutShape(d, kinds, 1);
            const t0 = performance.now();
            for (let r = 0; r < 3; r++) layoutShape(d, kinds, 1 + r);
            return performance.now() - t0;
        };
        time(500);
        const t1 = time(2000), t4 = time(8000);
        expect(t4 / t1).toBeLessThan(9);
        expect(quadraticRatio(2000)).toBeGreaterThan(9);
    });
});

describe('shape targets: tiny parts beside large ones (review M2, N2)', () => {
    it('a class far smaller than the grid step costs no more than the grid: no hash sized by its own slot', () => {
        const layout = layoutShape(rasterizeProcedural('heart', 96), [{ count: 2000, radius: 60 }, { count: 5, radius: 1 }], 1);
        expect(layout.positions[1].every(Number.isFinite)).toBe(true);
        expect(layout.cells).toBeLessThanOrEqual(1.1 * (1 << 20));
    });

    it('the grid and the hash stay within the cap for a 0.01 Å part beside large ones, and for 20k parts', () => {
        const d = rasterizeProcedural('heart', 64);
        expect(layoutShape(d, [{ count: 500, radius: 60 }, { count: 5, radius: 0.01 }], 1).cells).toBeLessThanOrEqual(1.1 * (1 << 20));
        expect(layoutShape(d, [{ count: 10000, radius: 20 }, { count: 10000, radius: 8 }], 1).cells).toBeLessThanOrEqual(1.1 * (1 << 20));
    });

    it('a part of radius 0 (a single-point unit) is placed, not a RangeError', () => {
        const layout = layoutShape(rasterizeProcedural('star', 64), [{ count: 60, radius: 30 }, { count: 3, radius: 0 }], 1);
        expect(layout.positions[1].every(Number.isFinite)).toBe(true);
    });
});

describe('shape targets: which copy goes where', () => {
    it('is a bijection, and its paths are shorter than a random matching\'s', () => {
        const next = rng(11);
        const n = 400;
        const homes = new Float32Array(2 * n), targets = new Float32Array(3 * n);
        for (let i = 0; i < n; i++) {
            // homes on a ring (a capsid seen from the camera), targets in a square
            const a = 2 * Math.PI * next();
            homes[2 * i] = 100 * Math.cos(a); homes[2 * i + 1] = 100 * Math.sin(a);
            targets[3 * i] = 200 * (next() - 0.5); targets[3 * i + 1] = 200 * (next() - 0.5);
        }
        const out = new Int32Array(n);
        matchAlongCurve(homes, targets, n, out);
        expect(Array.from(out).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
        const mean = (m: ArrayLike<number>) => {
            let s = 0;
            for (let i = 0; i < n; i++) s += Math.hypot(homes[2 * i] - targets[3 * m[i]], homes[2 * i + 1] - targets[3 * m[i] + 1]);
            return s / n;
        };
        const random = Array.from({ length: n }, (_, i) => i);
        for (let i = n - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [random[i], random[j]] = [random[j], random[i]]; }
        expect(mean(out)).toBeLessThan(0.75 * mean(random));
    });

    it('scales as n log n (n and 4n), with no allocation that grows per call beyond its keys', () => {
        const make = (n: number) => {
            const next = rng(n);
            const h = new Float32Array(2 * n), t = new Float32Array(3 * n);
            for (let i = 0; i < 2 * n; i++) h[i] = next();
            for (let i = 0; i < 3 * n; i++) t[i] = next();
            return { h, t, out: new Int32Array(n) };
        };
        const time = (n: number) => {
            const { h, t, out } = make(n);
            matchAlongCurve(h, t, n, out);
            const t0 = performance.now();
            for (let r = 0; r < 5; r++) matchAlongCurve(h, t, n, out);
            return performance.now() - t0;
        };
        time(5000);
        expect(time(20000) / time(5000)).toBeLessThan(9);
        expect(quadraticRatio(2000)).toBeGreaterThan(9);
    });
});

/** a fake scene for the loop's layout: groups of copies on a ring (a capsid seen from the camera), one or more objects a group */
function fakeScene(groups: { count: number, radius: number, objects: number }[], shapeIn: ShapeSource | undefined = { key: 'heart', density: rasterizeProcedural('heart', 64), relief: 0 }) {
    let shape = shapeIn, frames = 0;
    const parts: OrderPart[] = [];
    const makeValues = () => ({ uOrderLayout: ValueCell.create(Vec4.zero()), uOrderPivot: ValueCell.create(Vec4.zero()), uShapeBase: ValueCell.create(-1) });
    groups.forEach((g, gi) => {
        const transforms = new Float32Array(16 * g.count);
        for (let i = 0; i < g.count; i++) {
            const a = 2 * Math.PI * i / g.count;
            Mat4.toArray(Mat4.fromTranslation(Mat4(), Vec3.create(400 * Math.cos(a) + gi, 400 * Math.sin(a), 50 * gi)), transforms, 16 * i);
        }
        const group = { gi };
        for (let o = 0; o < g.objects; o++) parts.push({ values: makeValues(), instanceCount: g.count, group, pivot: Vec3.create(1, 2, 3), radius: g.radius, transforms });
    });
    let drive = 0, phase = 0, kind: MotionLoopKind = 'shape', active: MotionLoopKind = 'shape';
    const reach = Vec4();
    const asked: number[] = [];
    const basis: OrderBasis = { version: 0, origin: Vec3(), arc: 0, right: Vec3(), up: Vec3(), rankSpan: 1, center: Vec3(), radius: 1 };
    const shapeTargets: ShapeTargets = { version: 0, data: new Float32Array(0), count: 0 };
    const scratch: OrderPart = { values: undefined as any, instanceCount: 0, group: {}, pivot: Vec3(), radius: 0 };
    const ports: OrderTowerPorts = {
        drive: () => drive,
        phase: () => phase,
        basis,
        requestDraw: () => { },
        camera: () => ({ position: Vec3.create(0, 0, 1000), target: Vec3(), up: Vec3.create(0, 1, 0), aspect: 1.5 }),
        scene: () => ({ center: Vec3(), radius: 420 }),
        kind: () => kind,
        active: () => active,
        shape: i => { asked.push(i); return shape; },
        shapeTargets,
        setReach: (r: Vec4) => { Vec4.copy(reach, r); },
        frame: () => { frames++; },
        forEachPart: visit => { for (const p of parts) { Object.assign(scratch, p); visit(scratch); } },
    };
    return { parts, ports, basis, shapeTargets, reach, asked, setDrive: (d: number) => { drive = d; }, setPhase: (p: number) => { phase = p; }, setKind: (k: MotionLoopKind) => { kind = k; }, setActive: (k: MotionLoopKind) => { active = k; }, setShape: (x: ShapeSource) => { shape = x; }, frames: () => frames };
}

describe('OrderTower, the Shape loop', () => {
    it('lays the shape out when a round of Shape departs: one base a group, shared by its objects, every copy a target in the shape\'s plane', () => {
        const scene = fakeScene([{ count: 60, radius: 30, objects: 2 }, { count: 60, radius: 20, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1); scene.setPhase(0.01);
        tower.update();
        const [a, b, c] = scene.parts.map(p => (p.values as any).uShapeBase.ref.value);
        expect(a).toBe(b);
        expect(new Set([a, c]).size).toBe(2);
        expect(Math.min(a, c)).toBe(0);
        expect(Math.max(a, c)).toBe(60);
        expect(scene.shapeTargets.count).toBe(120);
        expect(scene.shapeTargets.version).toBe(1);
        // the plane faces the camera (z toward it): every target within the shape's reach of the scene's centre, in its plane
        let far = 0;
        for (let i = 0; i < 120; i++) {
            const d = scene.shapeTargets.data;
            expect(Math.abs(d[4 * i + 2])).toBeLessThan(1e-3);
            far = Math.max(far, Math.hypot(d[4 * i], d[4 * i + 1]));
        }
        expect(far).toBeGreaterThan(0);
        // and the camera's clipping holds it
        expect(scene.reach[3]).toBeGreaterThanOrEqual(far);
    });

    it('the targets of one group are a bijection onto its layout, and every two targets are at least two slots apart', () => {
        const scene = fakeScene([{ count: 90, radius: 25, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1); scene.setPhase(0.01);
        tower.update();
        const d = scene.shapeTargets.data, s = 25 * SlotPadding;
        for (let i = 0; i < 90; i++) for (let j = i + 1; j < 90; j++) {
            expect(Math.hypot(d[4 * i] - d[4 * j], d[4 * i + 1] - d[4 * j + 1])).toBeGreaterThanOrEqual(2 * s - 1e-3);
        }
    });

    it('lays nothing out while another motion of the cycle runs, but counts the shape in the reach; the next shape round takes the next shape', () => {
        const scene = fakeScene([{ count: 30, radius: 30, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setKind('cycle'); scene.setActive('tower');
        scene.setDrive(1); scene.setPhase(0.01);
        tower.update();
        expect(scene.shapeTargets.version).toBe(0);
        expect((scene.parts[0].values as any).uShapeBase.ref.value).toBe(-1);
        const withShape = scene.reach[3];
        const plain = loopReach(scene.basis, { center: Vec3(), radius: 420 }, 1, 1, 30, Vec4(), 'cycle');
        expect(withShape).toBeGreaterThanOrEqual(plain[3]);
        scene.setActive('shape'); scene.setPhase(0);
        tower.update();
        expect(scene.shapeTargets.version).toBe(1);
        scene.setPhase(0.5); tower.update();
        scene.setActive('tower'); scene.setPhase(0.01); tower.update();
        scene.setPhase(0.5); tower.update();
        scene.setActive('shape'); scene.setPhase(0.02); tower.update();
        expect(scene.shapeTargets.version).toBe(2);
        // round 0 then round 1 of Shape
        expect(scene.asked.filter((v, i, all) => all.indexOf(v) === i)).toEqual([0, 1]);
    });

    it('frees the targets when the chosen loop no longer has Shape', () => {
        const scene = fakeScene([{ count: 30, radius: 30, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1); scene.setPhase(0.01);
        tower.update();
        expect(scene.shapeTargets.count).toBe(30);
        scene.setKind('tower'); scene.setActive('tower');
        scene.setPhase(0.5); tower.update();
        scene.setPhase(0.01); tower.update();
        expect(scene.shapeTargets.count).toBe(0);
        expect(scene.shapeTargets.version).toBe(2);
    });

    it('lays the 2D shape out once per shape and scene (cached), not at every round: a round costs the projection and the match', () => {
        const scene = fakeScene([{ count: 200, radius: 10, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1); scene.setPhase(0.01);
        tower.update();
        expect(tower.shapeLayouts).toBe(1);
        for (let r = 0; r < 3; r++) { scene.setPhase(0.5); tower.update(); scene.setPhase(0.01); tower.update(); }
        expect(tower.shapeLayouts).toBe(1);
        expect(scene.shapeTargets.version).toBe(4);
    });
});

describe('OrderTower, the Shape loop and objects that change mid-round (review M1, N1)', () => {
    it('a representation rebuilt mid-round takes its group\'s base, as its sibling', () => {
        const scene = fakeScene([{ count: 40, radius: 30, objects: 2 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1); scene.setPhase(0.01);
        tower.update();
        const sibling = (scene.parts[0].values as any).uShapeBase.ref.value;
        expect(sibling).toBe(0);
        scene.parts[1] = { ...scene.parts[1], values: { uOrderLayout: ValueCell.create(Vec4.zero()), uOrderPivot: ValueCell.create(Vec4.zero()), uShapeBase: ValueCell.create(-1) } };
        scene.setPhase(0.3); tower.update();
        expect((scene.parts[1].values as any).uShapeBase.ref.value).toBe(sibling);
    });

    it('an object shown again mid-round with a base from an earlier round takes this round\'s', () => {
        const scene = fakeScene([{ count: 40, radius: 30, objects: 1 }, { count: 20, radius: 20, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1); scene.setPhase(0.01);
        tower.update();
        const right = (scene.parts[1].values as any).uShapeBase.ref.value;
        (scene.parts[1].values as any).uShapeBase.ref.value = 999;
        scene.setPhase(0.3); tower.update();
        expect((scene.parts[1].values as any).uShapeBase.ref.value).toBe(right);
    });
});

describe('OrderTower, the cost of a round of Shape (review S5)', () => {
    it('with the layout cached, a round (projection and match of every copy) costs about 4x for 4x the copies', () => {
        const time = (n: number) => {
            const scene = fakeScene([{ count: n, radius: 10, objects: 1 }]);
            const tower = new OrderTower(scene.ports);
            scene.setDrive(1); scene.setPhase(0.01); tower.update();
            const t0 = performance.now();
            for (let r = 0; r < 5; r++) { scene.setPhase(0.5); tower.update(); scene.setPhase(0.01); tower.update(); }
            expect(tower.shapeLayouts).toBe(1);
            return performance.now() - t0;
        };
        time(500);
        expect(time(8000) / Math.max(time(2000), 0.05)).toBeLessThan(9);
        expect(quadraticRatio(2000)).toBeGreaterThan(9);
    });
});

describe('OrderTower, a cycle of shapes (review S3)', () => {
    it('keeps the layout of each shape: alternating two shapes over six rounds lays out two', () => {
        const scene = fakeScene([{ count: 100, radius: 10, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        const heart: ShapeSource = { key: 'heart', density: rasterizeProcedural('heart', 64), relief: 0 };
        const star: ShapeSource = { key: 'star', density: rasterizeProcedural('star', 64), relief: 0 };
        scene.setDrive(1);
        for (let r = 0; r < 6; r++) {
            scene.setShape(r % 2 ? star : heart);
            scene.setPhase(0.01); tower.update();
            scene.setPhase(0.5); tower.update();
        }
        expect(tower.shapeLayouts).toBe(2);
    });
});

describe('OrderTower, the Shape loop and the camera', () => {
    it('frames again when a round of Shape brings a shape that reaches further than the camera was framed on, even by less than a quarter', () => {
        const scene = fakeScene([{ count: 120, radius: 30, objects: 1 }]);
        const tower = new OrderTower(scene.ports);
        scene.setDrive(1); scene.setPhase(0.01);
        tower.update();
        expect(scene.frames()).toBe(1);
        const before = scene.reach[3];
        // a wider shape: a band a little longer than the heart is wide
        const w = 64, h = 24, data = new Float32Array(w * h).fill(1);
        scene.setShape({ key: 'wide', density: { width: w, height: h, data }, relief: 0 });
        scene.setPhase(0.5); tower.update();
        scene.setPhase(0.01); tower.update();
        expect(scene.reach[3]).toBeGreaterThan(before);
        expect(scene.reach[3]).toBeLessThan(1.25 * before);
        expect(scene.frames()).toBe(2);
        // the same shape again: no new framing
        scene.setPhase(0.5); tower.update();
        scene.setPhase(0.01); tower.update();
        expect(scene.frames()).toBe(2);
    });
});

describe('the shapes on offer', () => {
    it('Cycle goes through the shapes one round of Shape after another; a choice holds one', () => {
        const sources = new ShapeSources(() => ({ width: 4, height: 4, data: new Float32Array(16).fill(1) }));
        const keys = [0, 1, 2, 3, 4, 5, 6].map(i => sources.at(i)!.key);
        expect(keys.slice(0, 6)).toEqual(['heart', 'star', 'smiley', 'face', 'molstar', 'autinlab']);
        expect(keys[6]).toBe('heart');
        sources.setChoice('star');
        expect(sources.at(0)!.key).toBe('star');
        expect(sources.at(5)!.key).toBe('star');
    });

    it('a word with no canvas (the tests) is skipped, not drawn as nothing', () => {
        const sources = new ShapeSources(() => undefined);
        sources.setChoice('molstar');
        expect(sources.at(0)).toBeUndefined();
        sources.setChoice('cycle');
        expect([0, 1, 2, 3, 4, 5].map(i => sources.at(i)?.key)).toEqual(['heart', 'star', 'smiley', 'face', 'heart', 'star']);
    });

    it('a picture is the user\'s, kept in memory: it joins the cycle and is chosen when dropped', () => {
        const sources = new ShapeSources(() => undefined);
        sources.setPicture({ width: 2, height: 2, data: new Float32Array([1, 0, 0, 1]) });
        expect(sources.choice.value).toBe('picture');
        const a = sources.at(0)!;
        expect(a.key.startsWith('picture')).toBe(true);
        sources.setPicture({ width: 2, height: 2, data: new Float32Array([0, 1, 1, 0]) });
        expect(sources.at(0)!.key).not.toBe(a.key);
    });

    it('a picture\'s density is its darkness where it is opaque, stretched to its own contrast', () => {
        // 2 x 2 RGBA: black, white, mid grey, transparent black
        const px = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 128, 128, 128, 255, 0, 0, 0, 0]);
        const d = pictureDensity(px, 2, 2);
        expect(d.data[0]).toBeCloseTo(1, 5);
        expect(d.data[1]).toBeCloseTo(0, 5);
        expect(d.data[2]).toBeGreaterThan(0.4);
        expect(d.data[2]).toBeLessThan(0.6);
        expect(d.data[3]).toBe(0);
    });
});
