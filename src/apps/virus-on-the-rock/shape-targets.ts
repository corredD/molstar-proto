/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The Shape loop's targets (Ludo, 2026-12-02): the scene's own parts, at their real size and never mirrored, settle into
 * a shape (a heart, a face, a word, a picture the user drops). Pure and tested (_spec/shape-loop.spec.ts):
 *
 * - a shape is a density raster (0-1, row 0 at the top): a part goes where it is densest first;
 * - `layoutShape` places every copy of every kind of part in the shape's plane, no two slots overlapping (a slot is the
 *   part's bounding diameter x SlotPadding, as the tower's): the shape is sized from the slots' area, so it grows to hold
 *   the parts; the parts never scale. The free space is a grid; per class of radius one exact Euclidean distance
 *   transform of the taken cells says where a copy fits (a disc footprint: the transform is the fit map, O(cells), where
 *   an FFT correlation in the manner of Katchalski-Katzir 1992 would cost O(cells log cells) and a float threshold), the
 *   copies take the fitting cells densest first, a spatial hash keeps the copies of one class apart;
 * - `matchAlongCurve` says which copy goes to which target: homes and targets sorted along one Hilbert curve and matched
 *   by rank, O(n log n), short paths, no crossing swarm.
 */

/** a slot is this much larger than the part's bounding sphere's diameter (the tower's too) */
export const SlotPadding = 1.15;

/** a density raster: `width` x `height` values 0-1, row 0 at the top */
export type ShapeDensity = { readonly width: number, readonly height: number, readonly data: Float32Array };
/** a shape on offer: its key names it for the layout's cache, `relief` (0-1) lifts its denser parts toward the camera */
export type ShapeSource = { readonly key: string, readonly density: ShapeDensity, readonly relief: number };
/** a kind of part: its copies and its bounding radius (real size) */
export type ShapeKind = { readonly count: number, readonly radius: number };

export type ShapeLayout = {
    /** per kind, x y z per copy in the shape's plane (x right, y up, z toward the camera), world units, about the shape's centre */
    positions: Float32Array[],
    /** per kind, the slot's radius: the part's radius x SlotPadding */
    slots: number[],
    /** the shape's size (the mask's bounding box), world units, and one raster pixel's size */
    width: number,
    height: number,
    pixel: number,
    /** the mask's bounding box in the raster: x0, y0, width, height (pixels) */
    box: [number, number, number, number],
    /** the radius of the sphere about the shape's centre that holds every slot */
    reach: number,
    /** layouts tried (the shape grows by ShapeGrow at each) */
    tries: number,
    /** the most cells a grid or a hash of the layout held (it is bounded by the grid's cap, whatever the parts' sizes) */
    cells: number,
};

/** a raster value above this is in the shape */
export const ShapeMaskLevel = 0.25;
/** the share of the shape's weighted area the slots fill at first; the shape grows by ShapeGrow (area) until every copy fits */
export const ShapeFill = 0.4;
export const ShapeGrow = 1.15;
const MaxTries = 16;
/** the grid has at most this many cells (it coarsens beyond; a coarser grid packs less tight, never overlaps) */
const MaxCells = 1 << 20;
/** radii within this ratio of a class's largest share its fit map and spacing */
const ClassRatio = 1.25;
/** how much a hash mixes the order of cells of equal density (0: by density only) */
const Jitter = 0.3;
const Buckets = 4096;
const Inf = 1e20;

export const ProceduralShapes = ['heart', 'star', 'smiley', 'face'] as const;
export type ProceduralShape = typeof ProceduralShapes[number] | 'disc';

function hash01(seed: number, k: number) {
    let h = Math.imul(k + 1, 0x9E3779B1) ^ Math.imul(seed + 7, 0x85EBCA77);
    h = Math.imul(h ^ (h >>> 15), 0x85EBCA77);
    h = Math.imul(h ^ (h >>> 13), 0xC2B2AE3D);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const ell = (u: number, v: number, cx: number, cy: number, rx: number, ry: number) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2;

/** the value of a procedural shape at (u, v) in [-1, 1]^2, v up */
function proceduralAt(name: ProceduralShape, u: number, v: number): number {
    switch (name) {
        case 'heart': {
            const x = u * 1.4, y = v * 1.4 + 0.15;
            const a = x * x + y * y - 1;
            return a * a * a - x * x * y * y * y <= 0 ? 1 : 0;
        }
        case 'star': {
            // ten corners, alternately 0.9 and 0.38 from the centre, a point up: inside by crossings
            let inside = false;
            for (let i = 0, j = 9; i < 10; j = i++) {
                const ai = Math.PI / 2 + i * Math.PI / 5, aj = Math.PI / 2 + j * Math.PI / 5;
                const ri = i % 2 ? 0.38 : 0.9, rj = j % 2 ? 0.38 : 0.9;
                const xi = ri * Math.cos(ai), yi = ri * Math.sin(ai) - 0.05, xj = rj * Math.cos(aj), yj = rj * Math.sin(aj) - 0.05;
                if ((yi > v) !== (yj > v) && u < (xj - xi) * (v - yi) / (yj - yi) + xi) inside = !inside;
            }
            return inside ? 1 : 0;
        }
        case 'smiley': {
            const r = Math.hypot(u, v);
            if (r > 0.72 && r < 0.9) return 1;
            if (ell(u, v, -0.3, 0.25, 0.1, 0.17) < 1 || ell(u, v, 0.3, 0.25, 0.1, 0.17) < 1) return 1;
            return r > 0.38 && r < 0.53 && v < -0.12 ? 1 : 0;
        }
        case 'face': {
            // a stylized face drawn as lines (no one's likeness): head outline, hair, brows, eyes, nose, mouth; the skin a light shade
            const head = ell(u, v, 0, -0.08, 0.58, 0.8);
            const hair = ell(u, v, 0, 0.05, 0.7, 0.88) < 1 && v > 0.32 - 0.12 * Math.abs(u) && (head > 0.8 || v > 0.42);
            if (hair) return 1;
            if (head < 1.2 && head > 0.8) return 1;
            if (head >= 1) return 0;
            if (ell(u, v, -0.22, 0.1, 0.11, 0.06) < 1 || ell(u, v, 0.22, 0.1, 0.11, 0.06) < 1) return 1;
            if (Math.abs(v - 0.24) < 0.03 && (Math.abs(u + 0.22) < 0.13 || Math.abs(u - 0.22) < 0.13)) return 1;
            if ((Math.abs(u) < 0.035 && v > -0.2 && v < 0.06) || (Math.abs(v + 0.2) < 0.035 && u > -0.08 && u < 0.05)) return 1;
            const m = Math.hypot(u, v + 0.18);
            if (m > 0.22 && m < 0.29 && v < -0.33) return 1;
            return 0.35;
        }
        case 'disc': return u * u + v * v < 0.81 ? 1 : 0;
    }
}

/** a filled shape's rim (this share of the raster wide) is dense, its inside lighter: parts draw the outline first, so it reads with few of them */
const RimShare = 0.07;
const InsideDensity = 0.45;

/** a procedural shape drawn into a `size` x `size` raster (no download) */
export function rasterizeProcedural(name: ProceduralShape, size = 128): ShapeDensity {
    const data = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
        const v = 1 - 2 * (y + 0.5) / size;
        for (let x = 0; x < size; x++) data[y * size + x] = proceduralAt(name, 2 * (x + 0.5) / size - 1, v);
    }
    if (name === 'heart' || name === 'star') {
        const outside = new Float64Array(size * size), dist = new Float64Array(size * size);
        for (let i = 0; i < data.length; i++) outside[i] = data[i] > 0 ? Inf : 0;
        distanceTransform(outside, size, size, dist);
        const rim = (RimShare * size) ** 2;
        for (let i = 0; i < data.length; i++) if (data[i] > 0 && dist[i] > rim) data[i] = InsideDensity;
    }
    return { width: size, height: size, data };
}

/** squared distance transform of `f` along one line (Felzenszwalb and Huttenlocher's lower envelope of parabolas) */
function dt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
    let k = 0;
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
        let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
        k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++;
        d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
}

/** the squared distance (in cells) from every cell to the nearest taken one (`taken` 0, free Inf), into `out` */
function distanceTransform(taken: Float64Array, gw: number, gh: number, out: Float64Array) {
    const n = Math.max(gw, gh);
    const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let x = 0; x < gw; x++) {
        for (let y = 0; y < gh; y++) f[y] = taken[y * gw + x];
        dt1(f, gh, d, v, z);
        for (let y = 0; y < gh; y++) out[y * gw + x] = d[y];
    }
    for (let y = 0; y < gh; y++) {
        const o = y * gw;
        for (let x = 0; x < gw; x++) f[x] = out[o + x];
        dt1(f, gw, d, v, z);
        for (let x = 0; x < gw; x++) out[o + x] = d[x];
    }
}

/** the mask's bounding box and weighted area (pixels) */
function maskOf(density: ShapeDensity) {
    const { width, height, data } = density;
    let x0 = width, y0 = height, x1 = -1, y1 = -1, weight = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const d = data[y * width + x];
        if (!(d > ShapeMaskLevel)) continue;
        weight += Math.min(1, d);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x1 < 0 ? undefined : { box: [x0, y0, x1 - x0 + 1, y1 - y0 + 1] as [number, number, number, number], weight };
}

/**
 * Places every copy of `kinds` in `density`'s shape at real size, no two slots overlapping, every centre in the shape;
 * `relief` (0-1) lifts the denser parts toward the camera (a bas-relief). Deterministic for one `seed`. O(cells x classes
 * + n log n), the cells proportional to the parts' area: run once per shape and scene, not per frame.
 */
export function layoutShape(densityIn: ShapeDensity, kinds: ReadonlyArray<ShapeKind>, seed = 1, relief = 0): ShapeLayout {
    let density = densityIn;
    let mask = maskOf(density);
    if (!mask) { density = rasterizeProcedural('disc', 64); mask = maskOf(density)!; }
    const slots = kinds.map(k => Math.max(1e-6, k.radius) * SlotPadding);
    const order = kinds.map((_, i) => i).sort((a, b) => (slots[b] - slots[a]) || (a - b));
    let slotArea = 0;
    for (let i = 0; i < kinds.length; i++) {
        if (kinds[i].count <= 0) continue;
        slotArea += kinds[i].count * Math.PI * slots[i] * slots[i];
    }
    const positions = kinds.map(k => new Float32Array(3 * Math.max(0, k.count)));
    const result: ShapeLayout = { positions, slots, width: 0, height: 0, pixel: 0, box: mask.box, reach: 0, tries: 0, cells: 0 };
    if (slotArea === 0) return result;

    const [, , bw, bh] = mask.box;
    for (let t = 0; t < MaxTries; t++) {
        result.tries = t + 1;
        const pixel = Math.sqrt(slotArea / (ShapeFill * mask.weight) * Math.pow(ShapeGrow, t));
        if (placeAll(density, kinds, slots, order, pixel, seed, relief, result)) break;
    }
    result.pixel = Math.sqrt(slotArea / (ShapeFill * mask.weight) * Math.pow(ShapeGrow, result.tries - 1));
    result.width = bw * result.pixel;
    result.height = bh * result.pixel;
    let reach = 0;
    for (let k = 0; k < kinds.length; k++) {
        const p = positions[k];
        for (let i = 0; i < kinds[k].count; i++) reach = Math.max(reach, Math.hypot(p[3 * i], p[3 * i + 1], p[3 * i + 2]) + slots[k]);
    }
    result.reach = reach;
    return result;
}

/** one try at `pixel` world units a raster pixel: true when every copy found a place (written into `out.positions`) */
function placeAll(density: ShapeDensity, kinds: ReadonlyArray<ShapeKind>, slots: number[], order: number[], pixel: number, seed: number, relief: number, out: ShapeLayout) {
    const [bx, by, bw, bh] = out.box;
    const W = bw * pixel, H = bh * pixel;
    let sMin = Infinity;
    for (const k of order) if (kinds[k].count > 0) sMin = Math.min(sMin, slots[k]);
    const h = Math.max(sMin / 2, Math.sqrt(W * H / MaxCells));
    const gw = Math.max(1, Math.ceil(W / h)), gh = Math.max(1, Math.ceil(H / h)), cells = gw * gh;
    if (cells > 2 * MaxCells) throw new Error(`shape layout: a grid of ${cells} cells is past the cap`);
    const half = h * Math.SQRT1_2;
    out.cells = Math.max(out.cells, cells);
    const lift = relief * 0.2 * Math.max(W, H);

    // the cells in the shape, densest first (a counting sort of the density, mixed by a hash): O(cells)
    const value = new Float32Array(cells);
    const count = new Int32Array(Buckets + 1);
    for (let gy = 0; gy < gh; gy++) {
        const py = by + Math.floor((gy + 0.5) * h / pixel);
        for (let gx = 0; gx < gw; gx++) {
            const px = bx + Math.floor((gx + 0.5) * h / pixel);
            const d = px < bx + bw && py < by + bh ? density.data[py * density.width + px] : 0;
            const c = gy * gw + gx;
            if (!(d > ShapeMaskLevel)) { value[c] = -1; continue; }
            value[c] = d;
            const key = Math.min(1, d) * (1 - Jitter) + Jitter * hash01(seed, c);
            count[Buckets - 1 - Math.min(Buckets - 1, Math.floor(key * Buckets))]++;
        }
    }
    const start = new Int32Array(Buckets + 1);
    for (let b = 0; b < Buckets; b++) start[b + 1] = start[b] + count[b];
    const sorted = new Int32Array(start[Buckets]);
    for (let c = 0; c < cells; c++) {
        if (value[c] < 0) continue;
        const key = Math.min(1, value[c]) * (1 - Jitter) + Jitter * hash01(seed, c);
        sorted[start[Buckets - 1 - Math.min(Buckets - 1, Math.floor(key * Buckets))]++] = c;
    }

    const taken = new Float64Array(cells).fill(Inf);
    const dist = new Float64Array(cells);
    let anyTaken = false;
    for (let ci = 0; ci < order.length;) {
        // a class: the largest radius left and those within ClassRatio of it share its spacing and fit map
        const s = slots[order[ci]];
        let cj = ci, total = 0;
        while (cj < order.length && slots[order[cj]] * ClassRatio >= s) total += Math.max(0, kinds[order[cj++]].count);
        if (total > 0) {
            if (anyTaken) distanceTransform(taken, gw, gh, dist); else dist.fill(Inf);
            const fit = (s + half) / h, fit2 = fit * fit;
            // the copies of the class apart: a hash of cells 2s wide, never finer than the grid (copies sit on distinct grid
            // cells, so two copies within 2s are still in neighbouring buckets): a class far smaller than the grid step costs no
            // more than the grid (review M2: a 2s hash of a tiny part beside large ones took gigabytes)
            const hc = Math.max(2 * s, h), hw = Math.ceil(W / hc) + 2, hh = Math.ceil(H / hc) + 2;
            if (hw * hh > 4 * MaxCells) throw new Error(`shape layout: a hash of ${hw * hh} cells is past the cap`);
            out.cells = Math.max(out.cells, hw * hh);
            const head = new Int32Array(hw * hh).fill(-1), next = new Int32Array(total), placed = new Int32Array(total);
            let n = 0;
            for (let i = 0; i < sorted.length && n < total; i++) {
                const c = sorted[i];
                if (dist[c] <= fit2) continue;
                const gx = c % gw, gy = (c - gx) / gw;
                const x = (gx + 0.5) * h, y = (gy + 0.5) * h;
                const hx = Math.floor(x / hc), hy = Math.floor(y / hc);
                let free = true;
                for (let dy = -1; dy <= 1 && free; dy++) for (let dx = -1; dx <= 1 && free; dx++) {
                    const qx = hx + dx, qy = hy + dy;
                    if (qx < 0 || qy < 0 || qx >= hw || qy >= hh) continue;
                    for (let j = head[qy * hw + qx]; j >= 0; j = next[j]) {
                        const o = placed[j], ox = (o % gw + 0.5) * h, oy = ((o - o % gw) / gw + 0.5) * h;
                        if ((ox - x) * (ox - x) + (oy - y) * (oy - y) <= 4 * s * s * (1 + 1e-4)) { free = false; break; }
                    }
                }
                if (!free) continue;
                placed[n] = c;
                next[n] = head[hy * hw + hx];
                head[hy * hw + hx] = n++;
            }
            if (n < total) return false;
            // take the class's cells: every cell whose centre is within s + half a cell diagonal of a copy (conservative)
            const reach = Math.ceil(fit), reach2 = fit2;
            for (let j = 0; j < n; j++) {
                const c = placed[j], gx = c % gw, gy = (c - gx) / gw;
                for (let dy = -reach; dy <= reach; dy++) {
                    const y = gy + dy;
                    if (y < 0 || y >= gh) continue;
                    for (let dx = -reach; dx <= reach; dx++) {
                        const x = gx + dx;
                        if (x < 0 || x >= gw || dx * dx + dy * dy > reach2) continue;
                        taken[y * gw + x] = 0;
                    }
                }
            }
            anyTaken = true;
            // deal the places (densest first) to the class's kinds interleaved: copy i of a kind of c copies at rank (i + 0.5) / c, so each kind spans the shape
            const dealKey = new Float64Array(total), dealKind = new Int32Array(total);
            for (let k = ci, e = 0; k < cj; k++) {
                for (let i = 0, c = kinds[order[k]].count; i < c; i++, e++) { dealKey[e] = (i + 0.5) / c; dealKind[e] = order[k]; }
            }
            const rank = Array.from({ length: total }, (_, i) => i).sort((a, b) => dealKey[a] - dealKey[b] || a - b);
            const next0 = new Int32Array(kinds.length);
            for (let j = 0; j < n; j++) {
                const k = dealKind[rank[j]], i = next0[k]++;
                const c = placed[j], gx = c % gw, gy = (c - gx) / gw;
                const p = out.positions[k];
                p[3 * i] = (gx + 0.5) * h - W / 2;
                p[3 * i + 1] = H / 2 - (gy + 0.5) * h;
                p[3 * i + 2] = lift > 0 ? lift * (Math.min(1, value[c]) - 0.5) : 0;
            }
        }
        ci = cj;
    }
    return true;
}

/** the index of (x, y), each 0-32767, along a Hilbert curve */
function hilbert(x: number, y: number) {
    const N = 32768;
    let d = 0;
    for (let s = N >> 1; s > 0; s >>= 1) {
        const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
        d += s * s * ((3 * rx) ^ ry);
        if (ry === 0) {
            if (rx === 1) { x = N - 1 - x; y = N - 1 - y; }
            const t = x; x = y; y = t;
        }
    }
    return d;
}

/** the points (`stride` floats each, x y first) sorted along a Hilbert curve over their own bounding box: their indices, into `out` */
function curveOrder(points: ArrayLike<number>, stride: number, n: number, keys: Float64Array, out: Int32Array) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
        const x = points[stride * i], y = points[stride * i + 1];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const sx = 32767 / Math.max(x1 - x0, 1e-9), sy = 32767 / Math.max(y1 - y0, 1e-9);
    // key x 2^21 + index is exact in a double (2^30 x 2^21 = 2^51): one numeric sort, no comparator
    const packed = n < (1 << 21);
    for (let i = 0; i < n; i++) {
        const k = hilbert(Math.round((points[stride * i] - x0) * sx), Math.round((points[stride * i + 1] - y0) * sy));
        keys[i] = packed ? k * 2097152 + i : k;
    }
    if (packed) {
        keys.subarray(0, n).sort();
        for (let i = 0; i < n; i++) out[i] = keys[i] % 2097152;
    } else {
        const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => keys[a] - keys[b] || a - b);
        for (let i = 0; i < n; i++) out[i] = idx[i];
    }
}

/**
 * Which target each home takes: `homes` (x y per copy, the view's right and up) and `targets` (x y z per copy) sorted
 * along one Hilbert curve, each over its own bounding box, and matched by rank, so `out[home] = target` is a bijection
 * with short paths that do not cross much. O(n log n).
 */
export function matchAlongCurve(homes: ArrayLike<number>, targets: ArrayLike<number>, n: number, out: Int32Array) {
    const keys = new Float64Array(n);
    const a = new Int32Array(n), b = new Int32Array(n);
    curveOrder(homes, 2, n, keys, a);
    curveOrder(targets, 3, n, keys, b);
    for (let r = 0; r < n; r++) out[a[r]] = b[r];
    return out;
}
