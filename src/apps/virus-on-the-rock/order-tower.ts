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
 *   copies wide, the shelves stack from the bottom, largest first, in a tower about as wide as it is tall. It may be
 *   many times the scene; the camera is not moved to fit it;
 * - the tower stands beside the scene (right of the camera at departure), its foot on the floor of the gravity loop;
 *   the same right and up are the vortex's axis and gravity's direction;
 * - the rank of a copy (shelf, then copy) staggers the loop: the first shelf leaves first.
 *
 * Objects that bake many units into one mesh (complex visuals, uAudioAffectInstances 0) cannot be told apart and stay.
 */

import { LoopFloor, LoopRest, LoopTowerArc, LoopTowerGap } from '../../mol-geo/geometry/motion-loop';
import type { OrderBasis } from '../../mol-gl/renderer';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../../mol-math/linear-algebra/3d/vec4';
import { ValueCell } from '../../mol-util/value-cell';

/** a slot is this much larger than the part's bounding sphere's diameter */
export const SlotPadding = 1.15;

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
    /** where the shelf's first row starts, up from the tower's foot */
    y0: number,
    rankBase: number,
};

/**
 * Stacks `inputs` into a tower at the parts' real size: the slot of a copy is its bounding diameter (padded), the tower
 * is as wide as the root of all the slots' area (so it comes out about square, at least one slot of the largest part),
 * each shelf holds as many copies per row as fit, the largest radius at the bottom (then the input order). The result has one shelf per
 * input, in the order of `inputs`. Cost O(shelves log shelves); the copies are never visited. `height` is the tower's.
 */
export function layoutOrderTower(inputs: ReadonlyArray<OrderShelfInput>, out: OrderShelf[] = []): { shelves: OrderShelf[], width: number, height: number } {
    const n = inputs.length;
    out.length = n;
    if (n === 0) return { shelves: out, width: 0, height: 0 };
    const order = new Array<number>(n);
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((a, b) => (inputs[b].radius - inputs[a].radius) || (a - b));

    let area = 0, widest = 0;
    for (let i = 0; i < n; i++) {
        const side = Math.max(1e-6, 2 * inputs[i].radius * SlotPadding);
        area += Math.max(1, inputs[i].count) * side * side;
        widest = Math.max(widest, side);
    }
    const width = Math.max(widest, Math.sqrt(area));
    let y0 = 0;
    for (let k = 0; k < n; k++) {
        const input = inputs[order[k]];
        const count = Math.max(1, input.count);
        const side = Math.max(1e-6, 2 * input.radius * SlotPadding);
        const columns = Math.max(1, Math.min(count, Math.floor(width / side)));
        const shelf = out[order[k]] ?? (out[order[k]] = { columns: 1, pitch: 1, y0: 0, rankBase: 0 });
        shelf.columns = columns;
        shelf.pitch = side;
        shelf.y0 = y0;
        shelf.rankBase = k / n;
        y0 += Math.ceil(count / columns) * side;
    }
    return { shelves: out, width, height: y0 };
}

/** the shader's slot of copy `instance` of a shelf, along the tower's right and up, from its foot */
export function orderSlot(shelf: OrderShelf, instance: number, out: [number, number] = [0, 0]): [number, number] {
    const row = Math.floor((instance + 0.5) / shelf.columns);
    const col = instance - row * shelf.columns;
    out[0] = (col + 0.5) * shelf.pitch;
    out[1] = shelf.y0 + (row + 0.5) * shelf.pitch;
    return out;
}

/** the uniforms of a render object the layout writes (AnimationData's) */
export type OrderValues = {
    uOrderLayout: ValueCell<Vec4>,
    uOrderPivot: ValueCell<Vec4>,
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
};

/** the camera as the loop reads it when the parts leave: only its directions matter (right and up of the view) */
export interface OrderCamera {
    readonly position: Vec3,
    readonly target: Vec3,
    readonly up: Vec3,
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
    /** the render objects that can move, once each; allocates nothing */
    forEachPart(visit: (part: OrderPart) => void): void,
    /** asks for a draw: the layout is written after the frame, and a held amplitude would not draw again */
    requestDraw(): void,
    /** where the loop stands: written here, read by the animation loop */
    readonly basis: OrderBasis,
}

const tmpRight = Vec3();
const tmpUp = Vec3();
const tmpDir = Vec3();

/**
 * The loop's basis for the camera `cam` and the scene `scene`, written into `basis`: right and up of the view, the
 * scene's centre and radius, the tower's foot on the gravity floor, to the right of the scene's sphere
 */
export function placeOrderTower(cam: OrderCamera, scene: OrderScene, basis: OrderBasis) {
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
    Vec3.scaleAndAdd(basis.origin, basis.origin, tmpUp, -LoopFloor * R);
    basis.arc = LoopTowerArc * R;
    basis.version++;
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
    private readonly visitStale = (part: OrderPart) => {
        if (this.laidOut.get(part.values) !== part.instanceCount) this.stale = true;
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
        Vec4.set(v.uOrderLayout.ref.value, shelf.columns, shelf.pitch, shelf.y0, 1);
        Vec4.set(v.uOrderPivot.ref.value, part.pivot[0], part.pivot[1], part.pivot[2], shelf.rankBase);
        ValueCell.update(v.uOrderLayout, v.uOrderLayout.ref.value);
        ValueCell.update(v.uOrderPivot, v.uOrderPivot.ref.value);
        this.laidOut.set(v, part.instanceCount);
    };

    constructor(private readonly ports: OrderTowerPorts) { }

    /** whether the loop runs (its amplitude is up) */
    get isOut() { return this.out; }

    /** called after each draw */
    update() {
        if (!(this.ports.drive() > LoopRest)) {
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

    /** the loop for the camera and the scene as they are now: where it stands, then every part's slot */
    private depart() {
        placeOrderTower(this.ports.camera(), this.ports.scene(), this.ports.basis);
        this.departed = new WeakMap();
        this.departing = true;
        this.shelve(false);
        this.departing = false;
    }

    /** every part's slot in the tower that stands (never moves the tower: the camera may have, since it left) */
    private shelve(readAgain: boolean) {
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
        layoutOrderTower(this.inputs, this.shelves);
        const span = 1 / Math.max(1, this.inputs.length);
        // the departure has bumped the version already; a later layout asks the renderer to read it again only if it changed
        if (readAgain && span !== this.ports.basis.rankSpan) this.ports.basis.version++;
        this.ports.basis.rankSpan = span;
        this.ports.forEachPart(this.visitWrite);
        // the groups hold units and models: not between departures
        this.shelfOfGroup.clear();
        this.ports.requestDraw();
    }
}
