/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import type { PluginContext } from '../../../mol-plugin/context';
import { frameCameraOnSphere } from '../camera-frame';

function plugin(set: any[]) {
    return {
        canvas3d: {
            camera: {
                state: { position: Vec3.create(0, 0, 100), target: Vec3.create(0, 0, 0), fov: Math.PI / 4, radiusMax: 40 },
                viewport: { width: 1600, height: 900 },
                setState: (s: any) => { set.push(s); },
            },
            props: { trackball: { maxDistance: 1e6 } },
            setProps: () => { },
        },
    } as unknown as PluginContext;
}

describe('frameCameraOnSphere', () => {
    it('with holdDepth, raises radiusMax to the sphere (the transition clamps the radius to it: near would cut what is framed)', () => {
        const set: any[] = [];
        frameCameraOnSphere(plugin(set), Vec3.create(10, 0, 0), 300, { holdDepth: true });
        expect(set[0].radius).toBe(300);
        expect(set[0].radiusMax).toBeGreaterThanOrEqual(300);
    });

    it('without, leaves radiusMax to the camera (the loop holds its depth with the clip sphere)', () => {
        const set: any[] = [];
        frameCameraOnSphere(plugin(set), Vec3.create(10, 0, 0), 300);
        expect(set[0].radiusMax).toBeUndefined();
    });
});
