/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The ordering animation's tower (Ludo, 2026-11-30): at the audio target `order` the parts of the scene fly to a tower
 * on the right, one shelf per kind of part, the copies side by side, and fly back. The flight is the shader's
 * (`applyOrder`, common-animation.glsl.ts); this file is the layout the shader reads, computed once each time the parts
 * leave, never per frame:
 *
 * - a part is one symmetry group of a structure (a chain kind and its copies); every representation of it (cartoon,
 *   surface, ...) shares one shelf and one pivot, so they fly together;
 * - the shelves stack from the bottom in bands, largest first (bounding radius, then the unit order), each
 *   `columns` copies wide and scaled alone to fit its band;
 * - the tower stands inside the view: on the right of the camera's target, at the target's depth, as high as the view
 *   and 62 % of half its width wide; the parts shrink to fit it (`scale`);
 * - the rank of a copy (shelf, then copy) staggers the departure: the first shelf leaves first.
 *
 * Objects that bake many units into one mesh (complex visuals, uAudioAffectInstances 0) cannot be told apart and stay.
 */

import type { OrderBasis } from '../../mol-gl/renderer';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../../mol-math/linear-algebra/3d/vec4';
import { ValueCell } from '../../mol-util/value-cell';

/** the drive under which the tower is at rest (the renderer's OrderRestDrive) */
const Rest = 1e-3;
/** a slot is this much larger than the part's bounding sphere's diameter */
export const SlotPadding = 1.15;
/** the tower's left edge from the view's centre, its width and its height, as shares of the view's half width and height */
const TowerLeft = 0.3, TowerWidth = 0.62, TowerHeight = 1.7;
/** a flying part arcs toward the camera by this share of the view's half height */
const ArcShare = 0.3;

/** a kind of part: what the layout needs to know about one symmetry group */
export type OrderShelfInput = {
    /** copies in the group */
    count: number,
    /** the bounding radius of one copy, in its own space */
    radius: number,
};

/** where one shelf stands in the tower, in the units of the world */
export type OrderShelf = {
    /** copies in a row; 0: no room, the shelf's parts stay where they are */
    columns: number,
    /** the width of a slot and the height of a row */
    pitch: number,
    /** where the shelf's first row starts, up from the tower's corner */
    y0: number,
    /** how much the parts of the shelf are scaled in the tower */
    scale: number,
    rankBase: number,
};

/**
 * Stacks `inputs` into a tower `width` by `height`, one band per shelf (its height follows the shelf's linear size, the root of the area its copies take), the largest radius at the bottom
 * (then the input order). Each shelf's parts are scaled alone to fit their band, so a shelf of a hundred thousand copies
 * is a band of dots and a shelf of three is a band of parts; the result has one shelf per input, in the order of
 * `inputs`. Cost O(shelves log shelves); the copies are never visited.
 */
export function layoutOrderTower(inputs: ReadonlyArray<OrderShelfInput>, width: number, height: number, out: OrderShelf[] = []): OrderShelf[] {
    const n = inputs.length;
    out.length = n;
    if (n === 0) return out;
    if (!(width > 0) || !(height > 0)) {
        // no room (a collapsed viewport): no columns, which the shader reads as no slot, so the parts stay
        for (let i = 0; i < n; i++) out[i] = { columns: 0, pitch: 1, y0: 0, scale: 1, rankBase: 0 };
        return out;
    }
    const order = new Array<number>(n);
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((a, b) => (inputs[b].radius - inputs[a].radius) || (a - b));

    // a band's height follows the linear size of its shelf (the root of the area its copies take at full size), so a
    // shelf of a few large parts and one of ten thousand small ones both stay readable beside a hundred others
    let total = 0;
    for (let i = 0; i < n; i++) total += Math.sqrt(Math.max(1, inputs[i].count)) * Math.max(1e-6, 2 * inputs[i].radius * SlotPadding);
    let y0 = 0;
    for (let k = 0; k < n; k++) {
        const input = inputs[order[k]];
        const count = Math.max(1, input.count);
        const side = Math.max(1e-6, 2 * input.radius * SlotPadding);
        const band = height * Math.sqrt(count) * side / total;
        // a slot is never wider than the tower, whatever the band: one large part would spill past its edge
        let scale = Math.min(1, width / side, Math.sqrt(0.9 * width * band / (count * side * side)));
        let columns = 1, rows = 1;
        // rows are whole slots, so the shelf can come out higher than the area promised: shrink until it fits the band
        for (let pass = 0; pass < 8; pass++) {
            const pitch = side * scale;
            columns = Math.max(1, Math.min(count, Math.floor(width / pitch)));
            rows = Math.ceil(count / columns);
            if (rows * pitch <= band) break;
            scale *= Math.min(0.98, band / (rows * pitch));
        }
        const shelf = out[order[k]] ?? (out[order[k]] = { columns: 1, pitch: 1, y0: 0, scale: 1, rankBase: 0 });
        shelf.columns = columns;
        shelf.pitch = side * scale;
        shelf.y0 = y0;
        shelf.scale = scale;
        shelf.rankBase = k / n;
        y0 += band;
    }
    return out;
}

/** the shader's progress of a copy: rank 0..1 staggers the departure (the same constants as `orderProgress` in GLSL) */
export const OrderStagger = 0.5;
export function orderProgress(drive: number, rankBase: number, rankSpan: number, instance: number, instanceCount: number) {
    const rank = rankBase + rankSpan * (instance / Math.max(instanceCount - 1, 1));
    const p = Math.min(1, Math.max(0, drive * (1 + OrderStagger) - rank * OrderStagger));
    return p * p * (3 - 2 * p);
}

/** the shader's slot of copy `instance` of a shelf, along the tower's right and up, from its corner */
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

/** the camera as the tower reads it when the parts leave */
export interface OrderCamera {
    readonly position: Vec3,
    readonly target: Vec3,
    readonly up: Vec3,
    /** vertical field of view, radians; 0 for an orthographic camera */
    readonly fov: number,
    /** the half height of an orthographic view, in the world */
    readonly halfHeight: number,
    /** width / height of the viewport */
    readonly aspect: number,
}

export interface OrderTowerPorts {
    /** the order drive now, 0-1 */
    drive(): number,
    camera(): OrderCamera,
    /** the render objects that can fly, once each; allocates nothing */
    forEachPart(visit: (part: OrderPart) => void): void,
    /** asks for a draw: the layout is written after the frame, and a held drive would not draw again */
    requestDraw(): void,
    /** where the tower stands: written here, read by the animation loop */
    readonly basis: OrderBasis,
}

const tmpRight = Vec3();
const tmpUp = Vec3();
const tmpDir = Vec3();

/** the tower's basis for the camera `cam`, and its width and height, written into `basis` */
export function placeOrderTower(cam: OrderCamera, basis: OrderBasis): { width: number, height: number } {
    Vec3.sub(tmpDir, cam.target, cam.position);
    const distance = Math.max(Vec3.magnitude(tmpDir), 1e-6);
    Vec3.scale(tmpDir, tmpDir, 1 / distance);
    // right = direction x up, up = right x direction: a basis that is square whatever the camera's up is
    Vec3.cross(tmpRight, tmpDir, cam.up);
    if (Vec3.magnitude(tmpRight) < 1e-9) Vec3.set(tmpRight, 1, 0, 0);
    Vec3.normalize(tmpRight, tmpRight);
    Vec3.cross(tmpUp, tmpRight, tmpDir);
    Vec3.normalize(tmpUp, tmpUp);

    const halfHeight = cam.fov > 0 ? distance * Math.tan(cam.fov / 2) : cam.halfHeight;
    const halfWidth = halfHeight * cam.aspect;
    Vec3.copy(basis.right, tmpRight);
    Vec3.copy(basis.up, tmpUp);
    Vec3.scaleAndAdd(basis.origin, cam.target, tmpRight, TowerLeft * halfWidth);
    Vec3.scaleAndAdd(basis.origin, basis.origin, tmpUp, -TowerHeight * halfHeight / 2);
    basis.arc = ArcShare * halfHeight;
    basis.version++;
    return { width: TowerWidth * halfWidth, height: TowerHeight * halfHeight };
}

/**
 * Lays the tower out when the order drive leaves rest, and again while it is out if a render object appears that has
 * no slot (a representation rebuilt mid-song would otherwise fall home while the rest stay in the tower). At rest it
 * does nothing; while out a frame walks the render objects once and allocates nothing.
 */
export class OrderTower {
    private out = false;
    /** the instance count each render object was laid out for */
    private readonly laidOut = new WeakMap<object, number>();
    private stale = false;
    private readonly inputs: OrderShelfInput[] = [];
    private readonly shelfOfGroup = new Map<object, number>();
    private readonly shelves: OrderShelf[] = [];
    private readonly visitStale = (part: OrderPart) => {
        if (this.laidOut.get(part.values) !== part.instanceCount) this.stale = true;
    };
    private readonly visitCollect = (part: OrderPart) => {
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
        Vec4.set(v.uOrderLayout.ref.value, shelf.columns, shelf.pitch, shelf.y0, shelf.scale);
        Vec4.set(v.uOrderPivot.ref.value, part.pivot[0], part.pivot[1], part.pivot[2], shelf.rankBase);
        ValueCell.update(v.uOrderLayout, v.uOrderLayout.ref.value);
        ValueCell.update(v.uOrderPivot, v.uOrderPivot.ref.value);
        this.laidOut.set(v, part.instanceCount);
    };

    constructor(private readonly ports: OrderTowerPorts) { }

    /** whether the parts are out (the drive is up) */
    get isOut() { return this.out; }

    /** called after each draw */
    update() {
        if (!(this.ports.drive() > Rest)) {
            this.out = false;
            return;
        }
        if (!this.out) {
            this.out = true;
            this.depart();
            return;
        }
        this.stale = false;
        this.ports.forEachPart(this.visitStale);
        if (this.stale) this.shelve(true);
    }

    /** the size of the tower, kept from the departure: a part that appears later is laid out into the same tower */
    private width = 0;
    private height = 0;

    /** the tower for the camera as it is now: where it stands, then every part's slot */
    private depart() {
        const size = placeOrderTower(this.ports.camera(), this.ports.basis);
        this.width = size.width;
        this.height = size.height;
        this.shelve(false);
    }

    /** every part's slot in the tower that stands (never moves the tower: the camera may have, since it left) */
    private shelve(readAgain: boolean) {
        this.inputs.length = 0;
        this.shelfOfGroup.clear();
        this.ports.forEachPart(this.visitCollect);
        layoutOrderTower(this.inputs, this.width, this.height, this.shelves);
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
