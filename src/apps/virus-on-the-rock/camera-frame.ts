/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import type { PluginContext } from '../../mol-plugin/context';

/**
 * Frames the camera once on a sphere, from where it looks now, the whole sphere in view in both directions of the
 * viewport (600 ms). The controls keep the camera within the distance a reset set: when the sphere needs farther, the
 * limit is raised, and the limit it had is returned (undefined when it was not raised). The camera's transition clamps
 * its radius (what near and far hold) to radiusMax: `holdDepth` raises radiusMax to the sphere at once, for what the
 * scene's sphere will hold only at the next commit and that has no clip sphere (the name); the next commit sets it again
 */
export function frameCameraOnSphere(plugin: PluginContext, center: Vec3, radius: number, options?: { holdDepth?: boolean }): number | undefined {
    const canvas3d = plugin.canvas3d;
    if (!canvas3d || !(radius > 0)) return;
    const { state, viewport } = canvas3d.camera;
    const aspect = viewport.height > 0 ? viewport.width / viewport.height : 1;
    const half = Math.min(state.fov, 2 * Math.atan(Math.tan(state.fov / 2) * aspect)) / 2;
    const dir = Vec3.sub(Vec3(), state.position, state.target);
    const distance = 1.05 * radius / Math.sin(half);
    Vec3.setMagnitude(dir, dir, distance);
    let previous: number | undefined;
    if (canvas3d.props.trackball.maxDistance < 1.1 * distance) {
        previous = canvas3d.props.trackball.maxDistance;
        canvas3d.setProps({ trackball: { maxDistance: 1.1 * distance } });
    }
    const radiusMax = options?.holdDepth ? Math.max(state.radiusMax, radius) : void 0;
    canvas3d.camera.setState({ target: Vec3.clone(center), position: Vec3.add(Vec3(), center, dir), radius, ...(radiusMax !== void 0 ? { radiusMax } : {}) }, 600);
    return previous;
}
