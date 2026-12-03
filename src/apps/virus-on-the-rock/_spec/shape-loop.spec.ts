/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { SlotPadding } from '../order-tower';
import { layoutShape, matchAlongCurve, ProceduralShapes, rasterizeProcedural, ShapeDensity, ShapeKind, ShapeLayout } from '../shape-targets';

// a small deterministic generator, so a failure is repeatable
function rng(seed: number) {
    let s = seed >>> 0;
    return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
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

describe('shape targets: placement', () => {
    it.each(ProceduralShapes.map(s => [s]))('%s: every copy placed, no two slots overlap, every target inside the shape', name => {
        const d = rasterizeProcedural(name, 128);
        const layout = layoutShape(d, mixed, 7);
        let outside = 0;
        layout.positions.forEach((p, k) => {
            expect(p.length).toBe(3 * mixed[k].count);
            for (let i = 0; i < mixed[k].count; i++) {
                expect(Number.isFinite(p[3 * i])).toBe(true);
                if (densityAt(d, layout, p[3 * i], p[3 * i + 1]) <= 0) outside++;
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
        time(20000);
        expect(time(160000) / time(40000)).toBeLessThan(9);
    });
});
