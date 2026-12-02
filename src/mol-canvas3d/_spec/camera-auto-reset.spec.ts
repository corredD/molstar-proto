/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { Sphere3D } from '../../mol-math/geometry/primitives/sphere3d';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import { ValueCell } from '../../mol-util/value-cell';
import { renderablesNeedCameraReset } from '../canvas3d';

function renderable(center: Vec3, radius: number, excludeFromBounds?: boolean) {
    return {
        state: { disposed: false, visible: true, alphaFactor: 1, pickable: true, colorOnly: false, opaque: true, writeDepth: true, excludeFromBounds },
        values: { boundingSphere: ValueCell.create(Sphere3D.create(center, radius)) },
    } as unknown as Parameters<typeof renderablesNeedCameraReset>[0][number];
}

describe('the camera\'s automatic reset after a commit', () => {
    const camera = Sphere3D.create(Vec3.create(0, 0, 0), 100);
    const old = Sphere3D.create(Vec3.create(0, 0, 0), 100);
    const scene = renderable(Vec3.create(0, 0, 0), 90);

    it('ignores a render object excluded from bounds, far outside the old sphere', () => {
        expect(renderablesNeedCameraReset([scene, renderable(Vec3.create(5000, 0, 0), 50, true)], camera, old, 100)).toBe(false);
    });

    it('still resets for the same object when it counts', () => {
        expect(renderablesNeedCameraReset([scene, renderable(Vec3.create(5000, 0, 0), 50)], camera, old, 100)).toBe(true);
    });

    it('an overlay alone is an empty scene for it: no overlap, so a reset (as with nothing drawn)', () => {
        expect(renderablesNeedCameraReset([renderable(Vec3.create(0, 0, 0), 50, true)], camera, old, 100)).toBe(true);
    });
});
