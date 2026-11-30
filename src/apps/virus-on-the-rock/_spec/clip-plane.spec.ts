/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { Sphere3D } from '../../../mol-math/geometry/primitives/sphere3d';
import { Quat } from '../../../mol-math/linear-algebra/3d/quat';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import { degToRad } from '../../../mol-math/misc';
import { getClipPlaneProps, sameClip, type ClipPlane } from '../clip-plane';

/** the normal the shader uses: +y turned by the plane's rotation (common-clip.glsl.ts) */
function normalOf(rotation: { axis: Vec3, angle: number }) {
    const q = Quat.setAxisAngle(Quat(), Vec3.normalize(Vec3(), rotation.axis), degToRad(rotation.angle));
    const n = Vec3.transformQuat(Vec3(), Vec3.create(0, 1, 0), q);
    return Array.from(n).map(x => Math.round(x * 1e6) / 1e6 + 0);
}

const sphere = Sphere3D.create(Vec3.create(10, 20, 30), 100);

describe('clip plane', () => {
    it('off is no clip object', () => {
        expect(getClipPlaneProps({ axis: 'off', offset: 0.5, invert: false }, sphere).objects).toEqual([]);
    });

    for (const [axis, normal] of [['x', [1, 0, 0]], ['y', [0, 1, 0]], ['z', [0, 0, 1]]] as const) {
        it(`${axis}: one plane, instance level, normal along ${axis}, through the centre moved by offset × radius`, () => {
            const plane: ClipPlane = { axis, offset: 0.25, invert: true };
            const props = getClipPlaneProps(plane, sphere);
            expect(props.variant).toBe('instance');
            expect(props.objects.length).toBe(1);
            const [o] = props.objects;
            expect(o.type).toBe('plane');
            expect(o.invert).toBe(true);
            expect(normalOf(o.rotation)).toEqual(normal);
            expect(Array.from(o.position)).toEqual([10 + 25 * normal[0], 20 + 25 * normal[1], 30 + 25 * normal[2]]);
        });
    }

    it('sameClip tells an unchanged plane from a moved one, so an unchanged one commits nothing', () => {
        const a = getClipPlaneProps({ axis: 'z', offset: 0, invert: false }, sphere);
        expect(sameClip(a, getClipPlaneProps({ axis: 'z', offset: 0, invert: false }, sphere))).toBe(true);
        expect(sameClip(a, getClipPlaneProps({ axis: 'z', offset: 0.1, invert: false }, sphere))).toBe(false);
        expect(sameClip(a, getClipPlaneProps({ axis: 'z', offset: 0, invert: true }, sphere))).toBe(false);
        // no plane on either side: equal whatever the variant
        expect(sameClip({ variant: 'pixel', objects: [] }, getClipPlaneProps({ axis: 'off', offset: 0, invert: false }, sphere))).toBe(true);
        expect(sameClip(undefined, getClipPlaneProps({ axis: 'off', offset: 0, invert: false }, sphere))).toBe(true);
    });
});
