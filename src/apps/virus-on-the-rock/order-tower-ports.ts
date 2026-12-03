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
import { frameCameraOnSphere } from './camera-frame';
import { getAudioAffectBinding } from '../../mol-repr/structure/audio-affect-binding';
import { mergeSpheres, OrderCamera, OrderPart, OrderScene, OrderTowerPorts } from './order-tower';
import type { ShapeSource } from './shape-targets';

/**
 * Ports on `plugin`: every render object of a units visual (a chain kind and its copies; the cartoon and the surface of
 * one are two objects of one group) that moves its instances. A complex visual, or an object whose copies are baked
 * into one mesh (uAudioAffectInstances 0), stays where it is. The walk is the one `syncAudioAffect` makes each frame.
 * `alsoFrame`: a sphere the loop's framing keeps in view too (the name, name-flight.ts), when there is one;
 * `shape`: the shape of the index-th round of Shape (shape-sources.ts)
 */
export function createOrderTowerPorts(plugin: PluginContext, alsoFrame?: () => { center: Vec3, radius: number } | undefined, shape?: (index: number) => ShapeSource | undefined): OrderTowerPorts {
    const audio = plugin.managers.audioReactive;
    const part: OrderPart = { values: undefined as unknown as OrderPart['values'], instanceCount: 0, group: undefined as unknown as object, pivot: Vec3(), radius: 0 };
    const camera: { -readonly [K in keyof OrderCamera]: OrderCamera[K] } = { position: Vec3(), target: Vec3(), up: Vec3(), aspect: 1 };
    const scene: { -readonly [K in keyof OrderScene]: OrderScene[K] } = { center: Vec3(), radius: 1 };
    let savedMaxDistance: number | undefined;
    const merged = Vec4();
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
        active: () => audio.loopClock.active,
        shape: index => shape?.(index),
        shapeTargets: audio.shapeTargets,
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
            // a sphere the camera must keep in view as well (the model's name beside a small scene): framed with the loop's
            const also = alsoFrame?.();
            if (also) {
                mergeSpheres(merged, center, radius, also.center, also.radius);
                center = Vec3.create(merged[0], merged[1], merged[2]);
                radius = merged[3];
            }
            // the controls' distance limit a reset set is given back when the loop is off (setReach)
            const previous = frameCameraOnSphere(plugin, center, radius, { holdDepth: !!also });
            if (previous !== void 0) savedMaxDistance ??= previous;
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
                            const values = ro.values as Partial<AnimationData> & { uInstanceCount?: { ref: { value: number } }, aTransform?: { ref: { value: ArrayLike<number> } } };
                            if (!values.uOrderLayout || !values.uInstanceCount || values.uAudioAffectInstances?.ref.value === 0) continue;
                            const binding = getAudioAffectBinding(ro);
                            if (binding?.kind !== 'units') continue;
                            const sphere = binding.group.units[0].boundary.sphere;
                            part.values = values as OrderPart['values'];
                            part.instanceCount = values.uInstanceCount.ref.value;
                            part.group = binding.group;
                            Vec3.copy(part.pivot, sphere.center);
                            part.radius = sphere.radius;
                            part.transforms = values.aTransform?.ref.value;
                            visit(part);
                        }
                    }
                }
            }
            // do not keep the last part's group (and its models) alive between walks
            part.values = undefined as unknown as OrderPart['values'];
            part.group = undefined as unknown as object;
            part.transforms = undefined;
        },
    };
}
