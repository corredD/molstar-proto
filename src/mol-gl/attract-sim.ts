/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The Attract loop's simulation (Ludo, 2026-12-01), the stateful one: Mol* is WebGL2, with no compute, so the state of
 * every part (its offset from home and its velocity) lives in float textures that a fragment-shader pass advances once a frame
 * (attract.frag.ts; attract.ts is the TypeScript reference of its step). The vertex shader reads the part's offset from
 * the texture (`applyLoop`, common-animation.glsl.ts). Nothing is read back, nothing is allocated per frame, nothing runs
 * unless the active motion is Attract, and the textures are freed when the chosen loop no longer includes it.
 *
 * One state for the whole scene, not one per render object: all eligible instances (a render object with a slot in the loop's layout,
 * `uOrderLayout.x > 0`) are packed in one texture pair, a render object's `uAttractBase` is the index of its first part
 * (-1: not in the simulation, it stays home). A new state is made, and the simulation starts over, at each round of Attract, and
 * (once) when a render object has appeared that has no part yet.
 */

import { attractorAt, attractStandoff } from '../mol-geo/geometry/attract';
import type { AnimationData } from '../mol-geo/geometry/animation';
import { attractTexturesWanted } from '../mol-geo/geometry/motion-loop';
import type { MotionLoopKind } from '../mol-geo/geometry/motion-loop';
import { Vec2 } from '../mol-math/linear-algebra/3d/vec2';
import { Vec3 } from '../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../mol-math/linear-algebra/3d/vec4';
import { ValueCell } from '../mol-util/value-cell';
import { ComputeRenderable, createComputeRenderable } from './renderable';
import type { GraphicsRenderable } from './renderable';
import { QuadSchema, QuadValues } from './compute/util';
import { TextureSpec, UniformSpec, Values } from './renderable/schema';
import { ShaderCode } from './shader-code';
import { attract_frag } from './shader/attract.frag';
import { quad_vert } from './shader/quad.vert';
import { createComputeRenderItem } from './webgl/render-item';
import type { RenderTarget } from './webgl/render-target';
import type { Texture } from './webgl/texture';
import type { WebGLContext } from './webgl/context';

export { attractTexturesWanted };

/** the pass runs while the motion that runs now is Attract and the loop is up */
export function attractRuns(active: MotionLoopKind, amplitude: number) {
    return active === 'attract' && amplitude > 0;
}

/** the part's pivot (in its own space) through the matrix of instance `i`: the point the shader moves, `home[3] + mat3(home) pivot` */
export function attractHomes(out: Vec3, transforms: ArrayLike<number>, i: number, pivot: Vec3) {
    const o = i * 16;
    const x = pivot[0], y = pivot[1], z = pivot[2];
    out[0] = transforms[o + 12] + transforms[o] * x + transforms[o + 4] * y + transforms[o + 8] * z;
    out[1] = transforms[o + 13] + transforms[o + 1] * x + transforms[o + 5] * y + transforms[o + 9] * z;
    out[2] = transforms[o + 14] + transforms[o + 2] * x + transforms[o + 6] * y + transforms[o + 10] * z;
    return out;
}

/** one render object that takes part */
export type AttractPartInput = {
    /** 16 floats an instance */
    transforms: ArrayLike<number>,
    instanceCount: number,
    pivot: Vec3,
    /** the bounding radius of one instance */
    radius: number,
    /** what the visuals of one part share (the shelf's rank base): they get one shell per instance and count once in the pile's volume; default: its own */
    group?: number,
};

/** a deterministic hash of an index in [0, 1) */
function hash01(k: number) {
    let h = Math.imul(k + 1, 0x9E3779B1) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85EBCA77) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xC2B2AE3D) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export type AttractPacked = {
    /** the first part of each input, in the order of the inputs */
    base: number[],
    /** parts, and the texture's size in parts (the state texture is twice as wide) */
    count: number,
    width: number,
    height: number,
    /** home xyz and the shell's radius, 4 floats a part, width x height parts */
    data: Float32Array,
};

const tmpHome = Vec3();

/** packs the parts into one texture: O(parts), once per round (not per frame) */
export function packAttractParts(parts: ReadonlyArray<AttractPartInput>, R: number, maxTextureSize: number): AttractPacked {
    let count = 0, volume = 0;
    const seen = new Set<number>();
    // the visuals of one part have bounding spheres of their own: the part's radius is the largest, so they share one shell
    const radiusOf = new Map<number, number>();
    parts.forEach((p, i) => { const g = p.group ?? -1 - i; radiusOf.set(g, Math.max(radiusOf.get(g) ?? 0, p.radius)); });
    parts.forEach((p, i) => {
        count += p.instanceCount;
        const g = p.group ?? -1 - i;
        if (seen.has(g)) return;
        seen.add(g);
        const r = radiusOf.get(g)!;
        volume += p.instanceCount * (4 / 3) * Math.PI * r * r * r;
    });
    const maxWidth = Math.max(1, maxTextureSize >> 1);
    const width = Math.max(1, Math.min(maxWidth, Math.ceil(Math.sqrt(count))));
    const height = Math.max(1, Math.ceil(count / width));
    const data = new Float32Array(width * height * 4);
    const base: number[] = [];
    let k = 0;
    parts.forEach((p, pi) => {
        const key = Math.imul(Math.round((p.group ?? -1 - pi) * 1e6), 7919);
        base.push(k);
        for (let i = 0; i < p.instanceCount; i++, k++) {
            attractHomes(tmpHome, p.transforms, i, p.pivot);
            data[k * 4] = tmpHome[0];
            data[k * 4 + 1] = tmpHome[1];
            data[k * 4 + 2] = tmpHome[2];
            data[k * 4 + 3] = attractStandoff(hash01(key + i), volume, radiusOf.get(p.group ?? -1 - pi)!, R);
        }
    });
    return { base, count, width, height, data };
}

/** what the sim needs of the frame, once per render */
export type AttractFrame = {
    /** the chosen loop includes Attract */
    wanted: boolean,
    /** the motion that runs now is Attract, and the loop's amplitude */
    active: MotionLoopKind,
    amplitude: number,
    phase: number,
    /** counts the rounds */
    round: number,
    /** the loop's speed, 0.5-2, also the pull's gain */
    gain: number,
    /** the scene's centre and radius, the view's right and up (the loop's basis) */
    center: Vec3,
    radius: number,
    right: Vec3,
    up: Vec3,
};

const StepSchema = {
    ...QuadSchema,
    tState: TextureSpec('texture', 'rgba', 'float', 'nearest'),
    tStatic: TextureSpec('texture', 'rgba', 'float', 'nearest'),
    uLayout: UniformSpec('v2'),
    uCenter: UniformSpec('v4'),
    uAttractor: UniformSpec('v3'),
    uStep: UniformSpec('v4'),
};
type StepValues = Values<typeof StepSchema>;
const StepShaderCode = ShaderCode('attract-step', quad_vert, attract_frag);

type Eligible = { renderable: GraphicsRenderable, values: AnimationData & { uInstanceCount: ValueCell<number>, aTransform: ValueCell<ArrayLike<number>>, uInvariantBoundingSphere?: ValueCell<Vec4> } };

export class AttractSim {
    /** the passes run so far (tests) */
    passes = 0;
    /** builds of the static texture so far (tests) */
    builds = 0;
    /** whether this context can run it: float render targets */
    readonly supported: boolean;

    private readonly placeholder: Texture;
    private targets: [RenderTarget, RenderTarget] | null = null;
    private staticTexture: Texture | null = null;
    private renderable: ComputeRenderable<StepValues> | null = null;
    private read = 0;
    private width = 0;
    private height = 0;
    private count = 0;
    private retry = 0;
    private lastRound = -1;
    private lastPhase = 0;
    private needsReset = true;
    private readonly eligible: Eligible[] = [];
    private readonly bound: Eligible[] = [];
    private readonly attractor = Vec3();
    private readonly toward = Vec3();
    private readonly layout = Vec2();
    /** the texture the vertex shaders read (`tAttractState`) and its size in texels, always valid */
    readonly state: { texture: Texture, dim: Vec2 };

    constructor(private readonly webgl: WebGLContext) {
        this.supported = webgl.isWebGL2 && !!webgl.extensions.colorBufferFloat;
        this.placeholder = webgl.resources.texture('image-float32', 'rgba', 'float', 'nearest');
        this.placeholder.define(1, 1);
        this.placeholder.load({ array: new Float32Array(4), width: 1, height: 1 });
        this.state = { texture: this.placeholder, dim: Vec2.create(1, 1) };
    }

    /** once per render, before the passes: builds, steps or frees the state as the frame says; allocates nothing in a steady frame */
    update(frame: AttractFrame, renderables: ReadonlyArray<GraphicsRenderable>) {
        if (!this.supported) return;
        if (!frame.wanted) {
            if (this.targets) this.free();
            return;
        }
        if (!attractRuns(frame.active, frame.amplitude)) return;

        const newRound = frame.round !== this.lastRound;
        // a render object that has a slot and no part yet (it was not there at the round's start): it joins at the next round, so
        // none of this walks the objects but at a round's start and while nothing was packed (the layout may come a frame late)
        if (newRound || (this.count === 0 && ++this.retry % 16 === 0)) {
            const changed = this.collect(renderables);
            // nothing has a slot yet (the layout comes a frame late, or the scene has none): look again in a few frames
            if (changed || (!this.targets && this.eligible.length > 0)) this.build(frame);
            this.needsReset = true;
        }
        this.lastRound = frame.round;
        if (!this.targets || this.count === 0) return;
        const dt = newRound || this.needsReset ? 0 : Math.max(0, frame.phase - this.lastPhase);
        this.lastRound = frame.round;
        // the same phase again (a second pass of one frame, a held phase): nothing to integrate, nothing to draw
        this.lastPhase = frame.phase;
        if (dt === 0 && !this.needsReset) return;
        this.step(frame, dt);
    }

    /** the render objects with a slot, in `eligible`; true when they differ from what was packed */
    private collect(renderables: ReadonlyArray<GraphicsRenderable>) {
        const el = this.eligible;
        el.length = 0;
        for (let i = 0, il = renderables.length; i < il; ++i) {
            const r = renderables[i];
            if (r.state.disposed || !r.state.visible) continue;
            const v = r.values as unknown as Partial<Eligible['values']>;
            if (!v.uOrderLayout || !v.uAttractBase || !v.aTransform || !v.uInstanceCount) continue;
            if (!(v.uOrderLayout.ref.value[0] > 0) || v.uAudioAffectInstances?.ref.value === 0) continue;
            el.push({ renderable: r, values: v as Eligible['values'] });
        }
        if (el.length !== this.bound.length) return true;
        for (let i = 0; i < el.length; i++) {
            const a = el[i], b = this.bound[i];
            if (a.renderable !== b.renderable || a.values.uInstanceCount.ref.value !== b.values.uInstanceCount.ref.value || a.values.aTransform.ref.version !== b.values.aTransform.ref.version) return true;
        }
        return false;
    }

    private build(frame: AttractFrame) {
        const { webgl } = this;
        const parts: AttractPartInput[] = [];
        for (const e of this.eligible) {
            const v = e.values;
            const pivot = v.uOrderPivot.ref.value;
            const inv = v.uInvariantBoundingSphere?.ref.value;
            parts.push({ group: pivot[3], transforms: v.aTransform.ref.value, instanceCount: v.uInstanceCount.ref.value, pivot: Vec3.create(pivot[0], pivot[1], pivot[2]), radius: inv ? inv[3] : 1 });
        }
        const packed = packAttractParts(parts, frame.radius, webgl.maxTextureSize);
        // objects that were in and are not now stay home
        for (const b of this.bound) ValueCell.updateIfChanged(b.values.uAttractBase, -1);
        this.bound.length = 0;
        if (packed.count === 0) { this.count = 0; return; }
        this.builds++;
        for (let i = 0; i < this.eligible.length; i++) {
            ValueCell.updateIfChanged(this.eligible[i].values.uAttractBase, packed.base[i]);
            this.bound.push(this.eligible[i]);
        }
        const sizeChanged = packed.width !== this.width || packed.height !== this.height;
        this.width = packed.width; this.height = packed.height; this.count = packed.count;
        if (!this.staticTexture) this.staticTexture = webgl.resources.texture('image-float32', 'rgba', 'float', 'nearest');
        if (sizeChanged || !this.staticTexture.getWidth()) this.staticTexture.define(packed.width, packed.height);
        this.staticTexture.load({ array: packed.data, width: packed.width, height: packed.height }, false);
        if (!this.targets) {
            this.targets = [webgl.createRenderTarget(2 * packed.width, packed.height, false, 'float32'), webgl.createRenderTarget(2 * packed.width, packed.height, false, 'float32')];
        } else if (sizeChanged) {
            this.targets[0].setSize(2 * packed.width, packed.height);
            this.targets[1].setSize(2 * packed.width, packed.height);
        }
        if (!this.renderable) {
            const values: StepValues = {
                ...QuadValues,
                tState: ValueCell.create(this.targets[0].texture),
                tStatic: ValueCell.create(this.staticTexture),
                uLayout: ValueCell.create(Vec2()),
                uCenter: ValueCell.create(Vec4()),
                uAttractor: ValueCell.create(Vec3()),
                uStep: ValueCell.create(Vec4()),
            };
            this.renderable = createComputeRenderable(createComputeRenderItem(webgl, 'triangles', StepShaderCode, StepSchema, values), values);
        } else {
            ValueCell.update(this.renderable.values.tStatic, this.staticTexture);
        }
        Vec2.set(this.state.dim, 2 * packed.width, packed.height);
    }

    private step(frame: AttractFrame, dt: number) {
        const { webgl, renderable, targets } = this;
        if (!renderable || !targets) return;
        const { gl, state } = webgl;
        const v = renderable.values;
        Vec3.cross(this.toward, frame.right, frame.up);
        attractorAt(this.attractor, frame.phase, frame.center, frame.radius, frame.right, frame.up, this.toward);
        ValueCell.update(v.tState, targets[this.read].texture);
        ValueCell.update(v.uLayout, Vec2.set(this.layout, this.width, this.count));
        ValueCell.update(v.uCenter, Vec4.set(v.uCenter.ref.value, frame.center[0], frame.center[1], frame.center[2], frame.radius));
        ValueCell.update(v.uAttractor, this.attractor);
        ValueCell.update(v.uStep, Vec4.set(v.uStep.ref.value, frame.phase, dt, frame.gain, this.needsReset ? 1 : 0));
        this.needsReset = false;

        state.disable(gl.CULL_FACE);
        state.disable(gl.BLEND);
        state.disable(gl.DEPTH_TEST);
        state.disable(gl.SCISSOR_TEST);
        state.depthMask(false);
        state.colorMask(true, true, true, true);
        const write = targets[1 - this.read];
        write.bind();
        state.currentRenderItemId = -1;
        state.viewport(0, 0, write.getWidth(), write.getHeight());
        renderable.update();
        renderable.render();
        this.read = 1 - this.read;
        this.passes++;
        this.state.texture = write.texture;
    }

    /** frees the textures and sends every object home (the loop no longer includes Attract) */
    private free() {
        for (const b of this.bound) ValueCell.updateIfChanged(b.values.uAttractBase, -1);
        this.bound.length = 0;
        this.eligible.length = 0;
        this.targets?.[0].destroy();
        this.targets?.[1].destroy();
        this.targets = null;
        this.staticTexture?.destroy();
        this.staticTexture = null;
        this.renderable?.dispose();
        this.renderable = null;
        this.width = this.height = this.count = 0;
        this.lastRound = -1;
        this.needsReset = true;
        this.state.texture = this.placeholder;
        Vec2.set(this.state.dim, 1, 1);
    }

    getByteCount() {
        return (this.targets ? this.targets[0].getByteCount() * 2 : 0) + (this.staticTexture?.getByteCount() ?? 0);
    }

    dispose() {
        this.free();
        this.placeholder.destroy();
    }
}
