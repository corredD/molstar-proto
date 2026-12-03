/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The motion loop's layout (Ludo, 2026-12-01). The loop (tower, vortex or gravity) is the shader's (`applyLoop`,
 * common-animation.glsl.ts) and its clock the manager's (motion-loop.ts); this file is what the shader reads, computed
 * at the departure and again at every wrap of the loop (the parts are home), and while it runs one cheap walk a frame looks for a render object that has no slot:
 *
 * - a part is one symmetry group of a structure (a chain kind and its copies); every representation of it (cartoon,
 *   surface, ...) shares one shelf and one pivot, so they move together;
 * - the tower is laid out at the parts' real size: a slot is the part's bounding diameter and a shelf is `columns`
 *   copies wide; shelves fill stacks (columns of shelves) from the bottom up, largest first, in a block as wide as the
 *   view against its height (see `layoutOrderTower`). It may be many times the scene, so the camera is framed once on
 *   the sphere every loop can reach (`loopReach`), which is also what its near/far and fog hold;
 * - the block stands beside the scene (right of the camera at departure), centred on the scene's height;
 *   the same right and up are the vortex's axis and gravity's direction;
 * - the rank of a copy (shelf, then copy) staggers the loop: the first shelf leaves first.
 *
 * Objects that bake many units into one mesh (complex visuals, uAudioAffectInstances 0) cannot be told apart and stay.
 */

import type { MotionLoopKind } from '../../mol-geo/geometry/motion-loop';
import { AttractReach, LoopFloor, LoopRest, LoopTowerArc, LoopTowerGap, LoopVortexExpand, LoopVortexLift, shapeLoopWanted } from '../../mol-geo/geometry/motion-loop';
import type { OrderBasis } from '../../mol-gl/renderer';
import type { ShapeTargets } from '../../mol-gl/shape-target-texture';
import { attractHomes } from '../../mol-gl/attract-sim';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../../mol-math/linear-algebra/3d/vec4';
import { ValueCell } from '../../mol-util/value-cell';

import { layoutShape, matchAlongCurve, ShapeLayout, ShapeSource, SlotPadding } from './shape-targets';
/** a slot is this much larger than the part's bounding sphere's diameter (shared with the Shape loop) */
export { SlotPadding };

/** a kind of part: what the layout needs to know about one symmetry group */
export type OrderShelfInput = {
    /** copies in the group */
    count: number,
    /** the bounding radius of one copy, in its own space */
    radius: number,
};

/** where one shelf stands in the tower, in the units of the world */
export type OrderShelf = {
    /** copies in a row (at least 1) */
    columns: number,
    /** the width of a slot and the height of a row: the part's real size, padded */
    pitch: number,
    /** where the shelf's first row starts, up from the block's bottom */
    y0: number,
    /** the left edge of the shelf, right of the tower's left edge: shelves wrap into stacks side by side */
    x0: number,
    rankBase: number,
};

/** most stacks (columns of shelves) the layout tries */
const MaxStacks = 32;

/**
 * Packs `inputs` into a tower block at the parts' real size, as wide as the view is wide against its height: the slot of
 * a copy is its bounding diameter (padded); the total slot area S sets the block, `height = 1.1 sqrt(S / aspect)`,
 * `width = aspect x height`; shelves (largest radius first, then the input order) fill a stack from the bottom up to
 * that height and the next one starts a stack to its right; a stack is as wide as its widest shelf, and each shelf holds
 * as many copies per row as fit the stack's nominal width. The stack count (1..MaxStacks) is the one whose block comes out
 * nearest the aspect, so the tower is several columns and several rows, not a single tall column. The result has one
 * shelf per input, in the order of `inputs`. Cost O(shelves x MaxStacks); the copies are never visited.
 */
export function layoutOrderTower(inputs: ReadonlyArray<OrderShelfInput>, aspect = 1.5, out: OrderShelf[] = []): { shelves: OrderShelf[], width: number, height: number } {
    const n = inputs.length;
    out.length = n;
    if (n === 0) return { shelves: out, width: 0, height: 0 };
    const order = new Array<number>(n);
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((a, b) => (inputs[b].radius - inputs[a].radius) || (a - b));

    const A = Math.max(0.2, Math.min(5, aspect > 0 ? aspect : 1));
    let area = 0, widest = 0;
    for (let i = 0; i < n; i++) {
        const side = Math.max(1e-6, 2 * inputs[i].radius * SlotPadding);
        area += Math.max(1, inputs[i].count) * side * side;
        widest = Math.max(widest, side);
    }
    const blockWidth = Math.max(widest, Math.sqrt(area * A));
    const limit = Math.max(widest, 1.1 * Math.sqrt(area / A));

    let bestStacks = 1, bestScore = Infinity;
    for (let stacks = 1; stacks <= Math.min(n, MaxStacks); stacks++) {
        const size = pack(inputs, order, Math.max(widest, blockWidth / stacks), limit, undefined);
        const score = Math.abs(Math.log(size.width / size.height / A)) + 1e-3 * size.width * size.height / area;
        if (score < bestScore) { bestScore = score; bestStacks = stacks; }
    }
    const size = pack(inputs, order, Math.max(widest, blockWidth / bestStacks), limit, out);
    return { shelves: out, width: size.width, height: size.height };
}

/** fills stacks of nominal width `stackWidth` up to `limit` high; writes the shelves into `out` when given; returns the block's size */
function pack(inputs: ReadonlyArray<OrderShelfInput>, order: number[], stackWidth: number, limit: number, out: OrderShelf[] | undefined) {
    const n = order.length;
    let x = 0, y = 0, widthOfStack = 0, height = 0;
    for (let k = 0; k < n; k++) {
        const input = inputs[order[k]];
        const count = Math.max(1, input.count);
        const side = Math.max(1e-6, 2 * input.radius * SlotPadding);
        const columns = Math.max(1, Math.min(count, Math.floor(stackWidth / side)));
        const rows = Math.ceil(count / columns);
        const w = columns * side, h = rows * side;
        if (y > 0 && y + h > limit) {
            x += widthOfStack; y = 0; widthOfStack = 0;
        }
        if (out) {
            const shelf = out[order[k]] ?? (out[order[k]] = { columns: 1, pitch: 1, y0: 0, x0: 0, rankBase: 0 });
            shelf.columns = columns;
            shelf.pitch = side;
            shelf.y0 = y;
            shelf.x0 = x;
            shelf.rankBase = k / n;
        }
        y += h;
        if (w > widthOfStack) widthOfStack = w;
        if (y > height) height = y;
    }
    return { width: x + widthOfStack, height };
}

/** the shader's slot of copy `instance` of a shelf, along the tower's right and up, from the block's bottom-left corner */
export function orderSlot(shelf: OrderShelf, instance: number, out: [number, number] = [0, 0]): [number, number] {
    const row = Math.floor((instance + 0.5) / shelf.columns);
    const col = instance - row * shelf.columns;
    out[0] = shelf.x0 + (col + 0.5) * shelf.pitch;
    out[1] = shelf.y0 + (row + 0.5) * shelf.pitch;
    return out;
}

/** the uniforms of a render object the layout writes (AnimationData's) */
export type OrderValues = {
    uOrderLayout: ValueCell<Vec4>,
    uOrderPivot: ValueCell<Vec4>,
    /** the Shape loop: the object's first part in the targets texture (-1: none) */
    uShapeBase?: ValueCell<number>,
};

/** one render object that can fly, as the ports hand it out (the same scratch object for every call) */
export type OrderPart = {
    values: OrderValues,
    /** the object's copies */
    instanceCount: number,
    /** what the object's representations share: one symmetry group of a structure */
    group: object,
    /** the group's bounding sphere in its own space */
    pivot: Vec3,
    radius: number,
    /** the copies' matrices, 16 floats each (the Shape loop reads the homes from them) */
    transforms?: ArrayLike<number>,
};

/** the camera as the loop reads it when the parts leave: only its directions matter (right and up of the view) */
export interface OrderCamera {
    readonly position: Vec3,
    readonly target: Vec3,
    readonly up: Vec3,
    /** width / height of the viewport */
    readonly aspect: number,
}

/** the scene's bounding sphere */
export interface OrderScene {
    readonly center: Vec3,
    readonly radius: number,
}

export interface OrderTowerPorts {
    /** the loop's amplitude now, 0-1 (0 at rest) */
    drive(): number,
    /** the loop's phase, 0-1: it wraps back to 0 with every part home, where the tower may be placed again */
    phase(): number,
    camera(): OrderCamera,
    scene(): OrderScene,
    /** the loop the user chose (Cycle: all three) */
    kind(): MotionLoopKind,
    /** the render objects that can move, once each; allocates nothing */
    forEachPart(visit: (part: OrderPart) => void): void,
    /** asks for a draw: the layout is written after the frame, and a held amplitude would not draw again */
    requestDraw(): void,
    /** where the loop stands: written here, read by the animation loop */
    readonly basis: OrderBasis,
    /** the sphere (center xyz, radius w) every loop can reach, for the camera's clipping and fog; radius 0 = none */
    setReach(reach: Vec4): void,
    /** frames the camera once on a sphere (the app's choice, see `OrderTower`) */
    frame(center: Vec3, radius: number): void,
    /** the motion that runs this round (with Cycle, one of them); without it, no Shape loop */
    active?(): MotionLoopKind,
    /** the shape of the `index`th round of Shape */
    shape?(index: number): ShapeSource | undefined,
    /** where the Shape loop's targets go: written here once a round of Shape, uploaded by the renderer when its version changes */
    readonly shapeTargets?: ShapeTargets,
}

const tmpRight = Vec3();
const tmpUp = Vec3();
const tmpDir = Vec3();

/**
 * The loop's basis for the camera `cam` and the scene `scene`, written into `basis`: right and up of the view, the
 * scene's centre and radius, the tower block's bottom-left corner beside the scene's sphere, centred on its height
 */
export function placeOrderTower(cam: OrderCamera, scene: OrderScene, basis: OrderBasis, towerHeight = 0) {
    Vec3.sub(tmpDir, cam.target, cam.position);
    if (Vec3.magnitude(tmpDir) < 1e-9) Vec3.set(tmpDir, 0, 0, -1);
    Vec3.normalize(tmpDir, tmpDir);
    // right = direction x up, up = right x direction: a basis that is square whatever the camera's up is
    Vec3.cross(tmpRight, tmpDir, cam.up);
    if (Vec3.magnitude(tmpRight) < 1e-9) {
        // no view direction, or up along it: any axis that is not along the direction
        const ax = Math.abs(tmpDir[0]), ay = Math.abs(tmpDir[1]), az = Math.abs(tmpDir[2]);
        if (ax <= ay && ax <= az) Vec3.set(tmpUp, 1, 0, 0); else if (ay <= az) Vec3.set(tmpUp, 0, 1, 0); else Vec3.set(tmpUp, 0, 0, 1);
        Vec3.cross(tmpRight, tmpDir, tmpUp);
        if (Vec3.magnitude(tmpRight) < 1e-9) Vec3.set(tmpRight, 1, 0, 0);
    }
    Vec3.normalize(tmpRight, tmpRight);
    Vec3.cross(tmpUp, tmpRight, tmpDir);
    Vec3.normalize(tmpUp, tmpUp);

    const R = Math.max(scene.radius, 1e-6);
    Vec3.copy(basis.right, tmpRight);
    Vec3.copy(basis.up, tmpUp);
    Vec3.copy(basis.center, scene.center);
    basis.radius = R;
    Vec3.scaleAndAdd(basis.origin, scene.center, tmpRight, LoopTowerGap * R);
    // the block is centred on the scene's height (no taller than it needs to be), or on the floor without one
    Vec3.scaleAndAdd(basis.origin, basis.origin, tmpUp, towerHeight > 0 ? -towerHeight / 2 : -LoopFloor * R);
    basis.arc = LoopTowerArc * R;
    basis.version++;
}

const tmpMerge = Vec3();
const tmpHome = Vec3();
const tmpToward = Vec3();
const tmpDelta = Vec3();

/** the smallest sphere holding the spheres (c1, r1) and (c2, r2), written into `out` (xyz, w) */
export function mergeSpheres(out: Vec4, c1: Vec3, r1: number, c2: Vec3, r2: number) {
    const d = Vec3.distance(c1, c2);
    if (d + r2 <= r1) { Vec4.set(out, c1[0], c1[1], c1[2], r1); return out; }
    if (d + r1 <= r2) { Vec4.set(out, c2[0], c2[1], c2[2], r2); return out; }
    const r = (d + r1 + r2) / 2;
    Vec3.sub(tmpDelta, c2, c1);
    Vec3.scaleAndAdd(tmpMerge, c1, tmpDelta, (r - r1) / d);
    Vec4.set(out, tmpMerge[0], tmpMerge[1], tmpMerge[2], r);
    return out;
}

const tmpTowerC = Vec3();

/**
 * The one sphere that holds everything any loop can reach, for the camera's near/far and fog (computed when the layout is
 * made, not per frame): the scene's sphere, the tower block (`width` x `height` along right and up from the block's bottom-left corner, with
 * the arc toward the camera), the vortex (a part at most R from the axis grows to 1.5 R and lifts 0.4 R) and gravity
 * (parts down to the floor 1.2 R below the centre) and attract (within 1.5 R of the centre), each grown by the largest part radius `rmax` (a part is its centre
 * and its extent) and the shape (its slots within `shapeRadius` of the centre, the Shape loop's layout). `out` = xyz, radius.
 */
export function loopReach(basis: OrderBasis, scene: OrderScene, width: number, height: number, rmax: number, out: Vec4, kind: MotionLoopKind = 'cycle', shapeRadius = 0) {
    const R = Math.max(scene.radius, 1e-6);
    // vortex and gravity are about the scene's centre
    const vortex = Math.hypot((1 + LoopVortexExpand) * R, R + LoopVortexLift * R) + rmax;
    const gravity = Math.hypot(R, LoopFloor * R) + rmax;
    // only what the chosen loop reaches (Cycle and Off: all three)
    const all = kind === 'cycle' || kind === 'off' || kind === 'tower';
    // attract: the simulation keeps every part within AttractReach x R of the centre, a part is its centre and its extent
    const attract = AttractReach * R + rmax;
    // shape: its slots within `shapeRadius` of the centre, in the plane facing the camera, and the arc of the flight toward it
    const shape = shapeLoopWanted(kind) && shapeRadius > 0 ? shapeRadius + basis.arc : 0;
    const around = Math.max(R, kind === 'vortex' || all ? vortex : 0, kind === 'gravity' || all ? gravity : 0, kind === 'attract' || kind === 'cycle' ? attract : 0, shape);
    if (!(width > 0 && height > 0) || !(kind === 'tower' || kind === 'cycle' || kind === 'off')) return Vec4.set(out, scene.center[0], scene.center[1], scene.center[2], around);
    Vec3.scaleAndAdd(tmpTowerC, basis.origin, basis.right, width / 2);
    Vec3.scaleAndAdd(tmpTowerC, tmpTowerC, basis.up, height / 2);
    return mergeSpheres(out, scene.center, around, tmpTowerC, Math.hypot(width / 2, height / 2) + basis.arc + rmax);
}

/**
 * Lays the tower out when the loop starts, and again while it is out if a render object appears that has
 * no slot (a representation rebuilt mid-song would otherwise stay home while the rest fly). At rest it
 * does nothing; while out a frame walks the render objects once and allocates nothing.
 */
export class OrderTower {
    private out = false;
    /** the instance count each render object was laid out for */
    private readonly laidOut = new WeakMap<object, number>();
    private stale = false;
    private lastPhase = 0;
    private readonly inputs: OrderShelfInput[] = [];
    private readonly shelfOfGroup = new Map<object, number>();
    private readonly shelves: OrderShelf[] = [];
    private readonly reach = Vec4();
    /** the radius of the sphere the camera was last framed on: it is framed again only when the reach has grown by a quarter */
    private framedRadius = 0;
    private sceneRadius = 0;
    private readonly sceneCenter = Vec3();
    private aspect = 1.5;
    private size = { width: 0, height: 0, rmax: 0 };
    private readonly visitStale = (part: OrderPart) => {
        if (this.laidOut.get(part.values) !== part.instanceCount) this.stale = true;
        // a round of Shape: an object rebuilt or shown again mid-round takes its group's base of this round (-1: a group that was not here)
        if (this.shapeRoundOn && part.values.uShapeBase) ValueCell.updateIfChanged(part.values.uShapeBase, this.shapeBaseOfGroup.get(part.group) ?? -1);
    };
    /** the copies of each group at the departure (weakly: the groups hold units and models): a group that is not here, or has another count, appeared or changed mid-round */
    private departed = new WeakMap<object, number>();
    private departing = false;
    private changed = false;
    private readonly visitCollect = (part: OrderPart) => {
        if (this.departing) this.departed.set(part.group, Math.max(this.departed.get(part.group) ?? 0, part.instanceCount));
        else if (this.departed.get(part.group) !== part.instanceCount) this.changed = true;
        let i = this.shelfOfGroup.get(part.group);
        if (i === undefined) {
            i = this.inputs.length;
            this.shelfOfGroup.set(part.group, i);
            this.inputs.push({ count: part.instanceCount, radius: part.radius });
        } else {
            const input = this.inputs[i];
            if (part.instanceCount > input.count) input.count = part.instanceCount;
        }
    };
    private readonly visitWrite = (part: OrderPart) => {
        const shelf = this.shelves[this.shelfOfGroup.get(part.group)!];
        const v = part.values;
        Vec4.set(v.uOrderLayout.ref.value, shelf.columns, shelf.pitch, shelf.y0, shelf.x0);
        Vec4.set(v.uOrderPivot.ref.value, part.pivot[0], part.pivot[1], part.pivot[2], shelf.rankBase);
        ValueCell.update(v.uOrderLayout, v.uOrderLayout.ref.value);
        ValueCell.update(v.uOrderPivot, v.uOrderPivot.ref.value);
        this.laidOut.set(v, part.instanceCount);
    };

    /** the Shape loop: rounds of Shape so far (which shape comes next), the 2D layout of the last shape and scene, its radius */
    private shapeRounds = 0;
    private shapeLayout: { key: string, layout: ShapeLayout } | undefined;
    /** the layouts of the shapes seen with this scene (Cycle of shapes: a handful), dropped when the scene changes */
    private readonly shapeCache = new Map<string, ShapeLayout>();
    private shapeScene = '';
    private shapeRadius = 0;
    /** 2D layouts made so far (tests: once per shape and scene, not per round) */
    shapeLayouts = 0;
    private shapeBase: number[] = [];
    /** the round that runs is Shape's: the bases of its groups (weakly: the groups hold units and models), checked by the walk a frame makes */
    private shapeRoundOn = false;
    private shapeBaseOfGroup = new WeakMap<object, number>();
    private shapeDone: boolean[] = [];
    private homes = new Float32Array(0);
    private match = new Int32Array(0);
    private readonly visitShape = (part: OrderPart) => {
        const i = this.shelfOfGroup.get(part.group);
        if (i === undefined) return;
        const base = this.shapeBase[i];
        if (part.values.uShapeBase) ValueCell.updateIfChanged(part.values.uShapeBase, base);
        this.shapeBaseOfGroup.set(part.group, base);
        if (this.shapeDone[i] || !part.transforms || part.instanceCount < this.inputs[i].count) return;
        this.shapeDone[i] = true;
        this.writeTargets(part, base, this.shapeLayout!.layout.positions[i], this.inputs[i].count);
    };

    constructor(private readonly ports: OrderTowerPorts) { }

    /** whether the loop runs (its amplitude is up) */
    get isOut() { return this.out; }

    /** called after each draw */
    update() {
        if (!(this.ports.drive() > LoopRest)) {
            if (this.out) {
                this.ports.setReach(Vec4.zero());
                this.framedRadius = 0;
            }
            this.out = false;
            return;
        }
        if (!this.out) {
            this.out = true;
            this.lastPhase = this.ports.phase();
            this.depart();
            return;
        }
        // the loop came back round (every part is home): the scene or the camera may have changed, stand the loop again
        const phase = this.ports.phase();
        const wrapped = phase < this.lastPhase;
        this.lastPhase = phase;
        if (wrapped) {
            this.depart();
            return;
        }
        this.stale = false;
        this.ports.forEachPart(this.visitStale);
        if (this.stale) this.shelve(true);
    }

    /** the reach of the loop that was chosen, for the camera's clipping and fog */
    private reachNow(scene: OrderScene) {
        loopReach(this.ports.basis, scene, this.size.width, this.size.height, this.size.rmax, this.reach, this.ports.kind(), this.shapeRadius);
        this.ports.setReach(this.reach);
    }

    /** the loop for the camera and the scene as they are now: where it stands, then every part's slot */
    private depart() {
        const camera = this.ports.camera(), scene = this.ports.scene();
        this.departed = new WeakMap();
        this.departing = true;
        this.shelve(false, camera.aspect, true);
        this.departing = false;
        placeOrderTower(camera, scene, this.ports.basis, this.size.height);
        this.layShape();
        this.shelfOfGroup.clear();
        // the camera's near/far and fog hold one sphere for every loop, so they do not change during a round
        this.reachNow(scene);
        // the scene changed (another structure): the camera and the controls were reset with it, frame again
        if (Math.abs(scene.radius - this.sceneRadius) > 0.01 * this.sceneRadius || Vec3.distance(scene.center, this.sceneCenter) > 0.01 * this.sceneRadius) {
            this.framedRadius = 0;
            this.sceneRadius = scene.radius;
            Vec3.copy(this.sceneCenter, scene.center);
        }
        // the parts keep their size, so the tower and the vortex can be several times the scene: frame the camera on what the
        // loop reaches when parts first appear and when the reach has grown by a quarter (a bigger scene) or a round of Shape reaches past it, never otherwise
        // a round of Shape brings its own shape: framed again as soon as it reaches past what the camera holds, so the shape is whole
        const grown = this.ports.active?.() === 'shape' && this.shapeRadius > 0 ? 1.0001 : 1.25;
        if (this.size.width > 0 && this.reach[3] > this.framedRadius * grown) {
            this.framedRadius = this.reach[3];
            this.ports.frame(Vec3.create(this.reach[0], this.reach[1], this.reach[2]), this.reach[3]);
        }
    }

    /**
     * The Shape loop at a departure (every part is home): with Shape in the chosen loop, the shape's 2D layout (cached per
     * shape and scene) and its radius for the reach; when the round that starts is Shape's, every copy's target, written
     * once into the targets the renderer uploads. The cost of a round is the projection and the match, O(n log n).
     */
    private layShape() {
        const { ports } = this;
        const targets = ports.shapeTargets;
        if (!targets || !ports.active || !ports.shape) return;
        const active = ports.active();
        this.shapeRoundOn = false;
        if (!shapeLoopWanted(ports.kind()) && active !== 'shape') {
            this.shapeRadius = 0;
            if (targets.count > 0) { targets.count = 0; targets.version++; }
            return;
        }
        const source = ports.shape(this.shapeRounds);
        if (!source || this.inputs.length === 0) { this.shapeRadius = 0; return; }
        let sceneKey = '';
        for (const input of this.inputs) sceneKey += `|${input.count}:${input.radius}`;
        if (sceneKey !== this.shapeScene) { this.shapeCache.clear(); this.shapeScene = sceneKey; }
        const key = source.key + sceneKey;
        if (this.shapeLayout?.key !== key) {
            let layout = this.shapeCache.get(source.key);
            if (!layout) {
                layout = layoutShape(source.density, this.inputs, 1, source.relief);
                this.shapeLayouts++;
                // a user may load picture after picture: keep a few
                if (this.shapeCache.size >= 8) this.shapeCache.clear();
                this.shapeCache.set(source.key, layout);
            }
            this.shapeLayout = { key, layout };
        }
        this.shapeRadius = this.shapeLayout.layout.reach;
        if (active !== 'shape') return;
        this.shapeRounds++;
        this.shapeRoundOn = true;
        this.shapeBaseOfGroup = new WeakMap();
        let total = 0;
        this.shapeBase.length = this.shapeDone.length = this.inputs.length;
        for (let i = 0; i < this.inputs.length; i++) {
            this.shapeBase[i] = total;
            this.shapeDone[i] = false;
            total += this.inputs[i].count;
        }
        if (targets.data.length < 4 * total) targets.data = new Float32Array(4 * total);
        ports.forEachPart(this.visitShape);
        targets.count = total;
        targets.version++;
    }

    /** the targets of one group's copies: homes seen along the view's right and up, matched to the layout's places along one curve, in world space */
    private writeTargets(part: OrderPart, base: number, places: Float32Array, count: number) {
        const { basis, shapeTargets } = this.ports;
        const data = shapeTargets!.data;
        if (this.homes.length < 2 * count) { this.homes = new Float32Array(2 * count); this.match = new Int32Array(count); }
        const home = tmpHome;
        for (let i = 0; i < count; i++) {
            attractHomes(home, part.transforms!, i, part.pivot);
            Vec3.sub(home, home, basis.center);
            this.homes[2 * i] = Vec3.dot(home, basis.right);
            this.homes[2 * i + 1] = Vec3.dot(home, basis.up);
        }
        matchAlongCurve(this.homes, places, count, this.match);
        Vec3.cross(tmpToward, basis.right, basis.up);
        for (let i = 0; i < count; i++) {
            const t = this.match[i], x = places[3 * t], y = places[3 * t + 1], z = places[3 * t + 2], o = 4 * (base + i);
            for (let c = 0; c < 3; c++) data[o + c] = basis.center[c] + basis.right[c] * x + basis.up[c] * y + tmpToward[c] * z;
            data[o + 3] = 1;
        }
    }

    /** every part's slot in the tower that stands (never moves the tower: the camera may have, since it left) */
    private shelve(readAgain: boolean, aspectIn?: number, keepGroups = false) {
        const aspect = aspectIn ?? this.aspect;
        this.aspect = aspect;
        this.inputs.length = 0;
        this.shelfOfGroup.clear();
        this.changed = false;
        this.ports.forEachPart(this.visitCollect);
        if (this.changed) {
            // a group appeared, or its copies changed, mid-round: laying the tower out again would move every part in
            // flight. The new parts stay home and join at the next wrap, when every part is home
            this.shelfOfGroup.clear();
            return;
        }
        let rmax = 0;
        for (let i = 0; i < this.inputs.length; i++) rmax = Math.max(rmax, this.inputs[i].radius);
        const size = layoutOrderTower(this.inputs, aspect, this.shelves);
        this.size.width = size.width; this.size.height = size.height; this.size.rmax = rmax;
        const span = 1 / Math.max(1, this.inputs.length);
        // the departure has bumped the version already; a later layout asks the renderer to read it again only if it changed
        if (readAgain && span !== this.ports.basis.rankSpan) this.ports.basis.version++;
        this.ports.basis.rankSpan = span;
        this.ports.forEachPart(this.visitWrite);
        if (readAgain) this.reachNow(this.ports.scene());
        // the groups hold units and models: not between departures
        if (!keepGroups) this.shelfOfGroup.clear();
        this.ports.requestDraw();
    }
}
