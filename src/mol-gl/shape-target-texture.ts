/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The Shape loop's targets (Ludo, 2026-12-02): one world position a part, laid out by the app once per round of Shape
 * (where every part is home) and read by the vertex shaders (`applyLoop`, common-animation.glsl.ts) at texel
 * `uShapeBase + instanceIndex`. A static float texture: uploaded when the targets' version changes, never per frame,
 * no pass, no render target; freed when the targets are emptied.
 */

import { Vec2 } from '../mol-math/linear-algebra/3d/vec2';
import type { Texture } from './webgl/texture';
import type { WebGLContext } from './webgl/context';

/** what the app writes (one object, read by the renderer when `version` changes): x y z w per part, `count` parts */
export type ShapeTargets = {
    version: number,
    data: Float32Array,
    count: number,
};

export class ShapeTargetTexture {
    /** whether this context can sample float textures */
    readonly supported: boolean;
    /** the texture the vertex shaders read (`tShapeTarget`) and its size in texels, always valid */
    readonly state: { texture: Texture, dim: Vec2 };
    private readonly placeholder: Texture;
    private texture: Texture | null = null;
    private padded = new Float32Array(0);
    private version = 0;

    constructor(private readonly webgl: WebGLContext) {
        this.supported = webgl.isWebGL2 || !!webgl.extensions.textureFloat;
        this.placeholder = webgl.resources.texture('image-float32', 'rgba', 'float', 'nearest');
        this.placeholder.define(1, 1);
        this.placeholder.load({ array: new Float32Array(4), width: 1, height: 1 });
        this.state = { texture: this.placeholder, dim: Vec2.create(1, 1) };
    }

    /** once per render: uploads the targets when their version changed; true when the state changed. Allocates only when the parts outgrow the texture */
    update(targets: ShapeTargets | undefined) {
        if (!this.supported || !targets || targets.version === this.version) return false;
        this.version = targets.version;
        const count = Math.min(targets.count, targets.data.length >> 2);
        if (!(count > 0)) {
            this.free();
            return true;
        }
        const width = Math.max(1, Math.min(this.webgl.maxTextureSize, Math.ceil(Math.sqrt(count))));
        const height = Math.ceil(count / width);
        const size = width * height * 4;
        if (this.padded.length !== size) this.padded = new Float32Array(size);
        this.padded.set(targets.data.subarray(0, count * 4));
        if (!this.texture) this.texture = this.webgl.resources.texture('image-float32', 'rgba', 'float', 'nearest');
        if (width !== this.state.dim[0] || height !== this.state.dim[1] || this.state.texture !== this.texture) this.texture.define(width, height);
        this.texture.load({ array: this.padded, width, height });
        this.state.texture = this.texture;
        Vec2.set(this.state.dim, width, height);
        return true;
    }

    private free() {
        this.texture?.destroy();
        this.texture = null;
        this.padded = new Float32Array(0);
        this.state.texture = this.placeholder;
        Vec2.set(this.state.dim, 1, 1);
    }

    getByteCount() {
        return this.texture?.getByteCount() ?? 0;
    }

    dispose() {
        this.free();
        this.placeholder.destroy();
    }
}
