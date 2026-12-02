/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { createTransform } from '../../mol-geo/geometry/transform-data';
import type { GraphicsRenderObject } from '../../mol-gl/render-object';
import { Sphere3D } from '../../mol-math/geometry/primitives/sphere3d';
import { Mat4 } from '../../mol-math/linear-algebra/3d/mat4';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import { ValueCell } from '../../mol-util/value-cell';
import { Visual } from '../visual';

describe('Visual.setTransform', () => {
    it('moves the bounding sphere with the matrix (the renderer culls by it)', () => {
        const invariant = Sphere3D.create(Vec3.create(1, 2, 3), 5);
        const values = {
            ...createTransform(Mat4.toArray(Mat4.identity(), new Float32Array(16), 0), 1, invariant, 0, 0),
            invariantBoundingSphere: ValueCell.create(invariant),
            boundingSphere: ValueCell.create(Sphere3D.clone(invariant)),
        };
        Visual.setTransform({ values } as unknown as GraphicsRenderObject, Mat4.fromTranslation(Mat4(), Vec3.create(1000, 0, 0)));
        const s = values.boundingSphere.ref.value;
        expect(Vec3.distance(s.center, Vec3.create(1001, 2, 3))).toBeLessThan(1e-4);
        expect(s.radius).toBeCloseTo(5, 4);
    });
});
