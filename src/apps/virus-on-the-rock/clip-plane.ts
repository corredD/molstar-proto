/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { Sphere3D } from '../../mol-math/geometry/primitives/sphere3d';
import { Mat4 } from '../../mol-math/linear-algebra/3d/mat4';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import { Clip } from '../../mol-util/clip';

export type ClipPlaneAxis = 'off' | 'x' | 'y' | 'z';
/** the clip plane of the Clipping card: its normal axis, where it sits (-1..1 of the scene radius from the centre), which side it keeps */
export type ClipPlane = { axis: ClipPlaneAxis, offset: number, invert: boolean };
export const DefaultClipPlane: ClipPlane = { axis: 'off', offset: 0, invert: false };

/** the shader's plane normal is +y turned by the rotation (common-clip.glsl.ts): these turn +y onto each axis */
const Rotations: Record<Exclude<ClipPlaneAxis, 'off'>, { axis: Vec3, angle: number }> = {
    x: { axis: Vec3.create(0, 0, 1), angle: -90 },
    y: { axis: Vec3.create(1, 0, 0), angle: 0 },
    z: { axis: Vec3.create(1, 0, 0), angle: 90 },
};
const Normals: Record<Exclude<ClipPlaneAxis, 'off'>, Vec3> = {
    x: Vec3.create(1, 0, 0),
    y: Vec3.create(0, 1, 0),
    z: Vec3.create(0, 0, 1),
};

/**
 * The representation clip for the plane: at the instance level (a copy is kept or cut whole by its centre, so a capsid
 * opens without slicing through its proteins)
 */
export function getClipPlaneProps(plane: ClipPlane, sphere: Sphere3D): Clip.Props {
    if (plane.axis === 'off') return { variant: 'instance', objects: [] };
    const position = Vec3.scaleAndAdd(Vec3(), sphere.center, Normals[plane.axis], plane.offset * sphere.radius);
    const rotation = Rotations[plane.axis];
    return {
        variant: 'instance',
        objects: [{
            type: 'plane',
            invert: plane.invert,
            position,
            rotation: { axis: Vec3.clone(rotation.axis), angle: rotation.angle },
            scale: Vec3.create(1, 1, 1),
            transform: Mat4.identity(),
        }],
    };
}

/** whether two clips are the same (no clip object on either side counts as the same, whatever the variant) */
export function sameClip(a: Clip.Props | undefined, b: Clip.Props | undefined) {
    const na = a?.objects.length ?? 0, nb = b?.objects.length ?? 0;
    if (na === 0 && nb === 0) return true;
    if (!a || !b || na !== nb || a.variant !== b.variant) return false;
    for (let i = 0; i < na; i++) {
        const x = a.objects[i], y = b.objects[i];
        if (x.type !== y.type || x.invert !== y.invert || !Vec3.exactEquals(x.position, y.position)
            || !Vec3.exactEquals(x.scale, y.scale) || !Vec3.exactEquals(x.rotation.axis, y.rotation.axis)
            || x.rotation.angle !== y.rotation.angle || !Mat4.areEqual(x.transform, y.transform, 0)) return false;
    }
    return true;
}
