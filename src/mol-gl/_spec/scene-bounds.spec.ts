/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { Sphere3D } from '../../mol-math/geometry/primitives/sphere3d';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import { ValueCell } from '../../mol-util/value-cell';
import { calculateBoundingSphere } from '../scene';

function renderable(center: Vec3, radius: number, excludeFromBounds?: boolean) {
    return {
        state: { disposed: false, visible: true, alphaFactor: 1, pickable: true, colorOnly: false, opaque: true, writeDepth: true, excludeFromBounds },
        values: { drawCount: ValueCell.create(3), boundingSphere: ValueCell.create(Sphere3D.create(center, radius)) },
    } as unknown as Parameters<typeof calculateBoundingSphere>[0][number];
}

describe('scene bounds', () => {
    it('of the visible scene ignore a render object excluded from bounds', () => {
        const scene = renderable(Vec3.create(0, 0, 0), 10);
        const overlay = renderable(Vec3.create(500, 0, 0), 100, true);
        const s = calculateBoundingSphere([scene, overlay], Sphere3D(), true);
        expect(Vec3.magnitude(s.center)).toBeLessThan(1e-6);
        expect(s.radius).toBeCloseTo(10, 3);
    });

    it('of the whole scene keep it: the camera\'s radiusMax (its near and far) must hold the overlay', () => {
        const s = calculateBoundingSphere([renderable(Vec3.create(0, 0, 0), 10), renderable(Vec3.create(500, 0, 0), 100, true)], Sphere3D(), false);
        expect(s.radius).toBeGreaterThan(300);
    });

    it('still count it when it is not excluded', () => {
        const s = calculateBoundingSphere([renderable(Vec3.create(0, 0, 0), 10), renderable(Vec3.create(500, 0, 0), 100)], Sphere3D(), true);
        expect(s.radius).toBeGreaterThan(300);
    });
});
