/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The motion loop's layout (order-tower.ts) on a plugin: which render objects can fly, the camera, the drive.
 */

import type { AnimationData } from '../../mol-geo/geometry/animation';
import { Vec4 } from '../../mol-math/linear-algebra/3d/vec4';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import type { PluginContext } from '../../mol-plugin/context';
import { getAudioAffectBinding } from '../../mol-repr/structure/audio-affect-binding';
import { OrderCamera, OrderPart, OrderScene, OrderTowerPorts } from './order-tower';

/**
 * Ports on `plugin`: every render object of a units visual (a chain kind and its copies; the cartoon and the surface of
 * one are two objects of one group) that moves its instances. A complex visual, or an object whose copies are baked
 * into one mesh (uAudioAffectInstances 0), stays where it is. The walk is the one `syncAudioAffect` makes each frame
 */
export function createOrderTowerPorts(plugin: PluginContext): OrderTowerPorts {
    const audio = plugin.managers.audioReactive;
    const part: OrderPart = { values: undefined as unknown as OrderPart['values'], instanceCount: 0, group: undefined as unknown as object, pivot: Vec3(), radius: 0 };
    const camera: { -readonly [K in keyof OrderCamera]: OrderCamera[K] } = { position: Vec3(), target: Vec3(), up: Vec3(), aspect: 1 };
    const scene: { -readonly [K in keyof OrderScene]: OrderScene[K] } = { center: Vec3(), radius: 1 };
    let savedMaxDistance: number | undefined;
    return {
        drive: () => audio.loopClock.amplitude,
        phase: () => audio.loopClock.phase,
        basis: audio.orderBasis,
        camera: () => {
            const { state, viewport } = plugin.canvas3d!.camera;
            camera.aspect = viewport.height > 0 ? viewport.width / viewport.height : 1;
            Vec3.copy(camera.position, state.position);
            Vec3.copy(camera.target, state.target);
            Vec3.copy(camera.up, state.up);
            return camera;
        },
        scene: () => {
            const sphere = plugin.canvas3d!.boundingSphereVisible;
            Vec3.copy(scene.center, sphere.center);
            scene.radius = sphere.radius;
            return scene;
        },
        kind: () => audio.state.motionLoop.value.kind,
        setReach: reach => {
            const c = plugin.canvas3d?.camera;
            if (!c) return;
            Vec4.copy(c.clipSphere, reach);
            // the loop is off: the controls' distance limit goes back to what the camera reset set
            if (!(reach[3] > 0) && savedMaxDistance !== undefined) {
                plugin.canvas3d!.setProps({ trackball: { maxDistance: savedMaxDistance } });
                savedMaxDistance = undefined;
            }
        },
        frame: (center, radius) => {
            // the whole sphere in view, in both directions of the viewport, from where the camera looks now
            const cam = plugin.canvas3d?.camera;
            if (!cam || !(radius > 0)) return;
            const { state, viewport } = cam;
            const aspect = viewport.height > 0 ? viewport.width / viewport.height : 1;
            const half = Math.min(state.fov, 2 * Math.atan(Math.tan(state.fov / 2) * aspect)) / 2;
            const dir = Vec3.sub(Vec3(), state.position, state.target);
            const distance = 1.05 * radius / Math.sin(half);
            Vec3.setMagnitude(dir, dir, distance);
            // the controls keep the camera within 10 x the scene's radius of it (a reset sets that): the tower may be farther
            const canvas3d = plugin.canvas3d!;
            if (canvas3d.props.trackball.maxDistance < 1.1 * distance) {
                savedMaxDistance ??= canvas3d.props.trackball.maxDistance;
                canvas3d.setProps({ trackball: { maxDistance: 1.1 * distance } });
            }
            cam.setState({ target: Vec3.clone(center), position: Vec3.add(Vec3(), center, dir), radius }, 600);
        },
        requestDraw: () => plugin.canvas3d?.requestDraw(),
        forEachPart: visit => {
            for (const s of plugin.managers.structure.hierarchy.current.structures) {
                for (const component of s.components) {
                    for (const r of component.representations) {
                        const repr = r.cell.obj?.data.repr;
                        if (!repr) continue;
                        for (const ro of repr.renderObjects) {
                            if (!ro.state.visible) continue;
                            const values = ro.values as Partial<AnimationData> & { uInstanceCount?: { ref: { value: number } } };
                            if (!values.uOrderLayout || !values.uInstanceCount || values.uAudioAffectInstances?.ref.value === 0) continue;
                            const binding = getAudioAffectBinding(ro);
                            if (binding?.kind !== 'units') continue;
                            const sphere = binding.group.units[0].boundary.sphere;
                            part.values = values as OrderPart['values'];
                            part.instanceCount = values.uInstanceCount.ref.value;
                            part.group = binding.group;
                            Vec3.copy(part.pivot, sphere.center);
                            part.radius = sphere.radius;
                            visit(part);
                        }
                    }
                }
            }
            // do not keep the last part's group (and its models) alive between walks
            part.values = undefined as unknown as OrderPart['values'];
            part.group = undefined as unknown as object;
        },
    };
}
