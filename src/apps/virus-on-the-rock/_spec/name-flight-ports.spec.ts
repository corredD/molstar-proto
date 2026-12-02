/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as fs from 'fs';
import { BehaviorSubject } from 'rxjs';
import * as path from 'path';
import type { AnimationData } from '../../../mol-geo/geometry/animation';
import { getAnimationParam } from '../../../mol-geo/geometry/animation';
import { Sphere3D } from '../../../mol-math/geometry/primitives/sphere3d';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import type { PluginContext } from '../../../mol-plugin/context';
import type { Representation } from '../../../mol-repr/representation';
import { ColorTheme } from '../../../mol-theme/color';
import { SizeTheme } from '../../../mol-theme/size';
import { AssetManager } from '../../../mol-util/assets';
import { ParamDefinition as PD } from '../../../mol-util/param-definition';
import { NameFlight, NameNotYet, planName } from '../name-flight';
import { createNameFlightPorts } from '../name-flight-ports';

/**
 * A plugin with only what the name may use: the canvas, the asset manager, the theme registries, the animation options
 * and the tempo. Anything else it reads (the state tree, the hierarchy, the selection, the component manager's
 * structures) throws: so the name never enters what Random, Clear scene, the grid, the presets, the loop's ranks, the
 * theme route and the selection sync walk
 */
function makePlugin(added: Representation.Any[], removed: Representation.Any[]) {
    const strict = <T extends object>(name: string, o: T): T => new Proxy(o, {
        get(target, key) {
            if (typeof key === 'symbol' || key === 'then') return (target as any)[key];
            if (!(key in target)) throw new Error(`the name read ${name}.${String(key)}`);
            return (target as any)[key];
        },
    });
    const didDraw = new BehaviorSubject(0);
    const canvas3d = strict('canvas3d', {
        webgl: undefined,
        boundingSphereVisible: Sphere3D.create(Vec3.create(0, 0, 0), 200),
        camera: { state: { position: Vec3.create(0, 0, 1000), target: Vec3.create(0, 0, 0), up: Vec3.create(0, 1, 0) }, viewport: { width: 1600, height: 800 } },
        add: (r: Representation.Any) => { added.push(r); },
        remove: (r: Representation.Any) => { removed.push(r); },
        didDraw,
        requestDraw: () => { setTimeout(() => didDraw.next(didDraw.value + 16), 0); },
    });
    return strict('plugin', {
        canvas3d,
        managers: strict('managers', {
            asset: new AssetManager(),
            audioReactive: strict('audioReactive', { tempoValues: { bpm: 0, locked: false } }),
            structure: strict('structure', { component: strict('component', { state: { options: { animation: PD.getDefaultValues({ a: getAnimationParam() }).a } } }) }),
        }),
        representation: strict('representation', { structure: strict('structure', { themes: { colorThemeRegistry: ColorTheme.createRegistry(), sizeThemeRegistry: SizeTheme.createRegistry() } }) }),
    }) as unknown as PluginContext;
}

describe('the name on a plugin', () => {
    const alphabet = fs.readFileSync(path.join(__dirname, '../alphabet/protein-alphabet.json'), 'utf8');
    const realFetch = (globalThis as any).fetch;
    beforeAll(() => { (globalThis as any).fetch = async () => ({ ok: true, json: async () => JSON.parse(alphabet) }); });
    afterAll(() => { (globalThis as any).fetch = realFetch; });

    it('is one cartoon a letter on the canvas, out of the bounds and the loop, at its slot, off the frame until it flies', async () => {
        const added: Representation.Any[] = [], removed: Representation.Any[] = [];
        const plugin = makePlugin(added, removed);
        const flight = new NameFlight(createNameFlightPorts(plugin, r => 1.3 * r));
        await flight.show('Li');
        expect(added.length).toBe(2);
        for (const repr of added) {
            expect(repr.renderObjects.length).toBeGreaterThan(0);
            for (const ro of repr.renderObjects) {
                const v = ro.values as unknown as AnimationData & { boundingSphere: { ref: { value: Sphere3D } } };
                // the camera reset, the loop's scene sphere and the auto reset skip it
                expect(ro.state.excludeFromBounds).toBe(true);
                // never one of the loop's parts (nor attract's): no slot in the tower
                expect(v.uOrderLayout.ref.value[0]).toBe(0);
                // waiting at its start until the flight is written
                expect(v.uFlyLeg.ref.value).toBeGreaterThan(0);
                expect(v.uFlyFrom.ref.value[3]).toBe(NameNotYet);
                // its bounds are at its slot, right of the scene (the renderer culls by them)
                expect(v.boundingSphere.ref.value.center[0]).toBeGreaterThan(200);
            }
        }
        flight.update(5);
        for (const ro of added[1].renderObjects) {
            const v = ro.values as unknown as AnimationData;
            expect(v.uFlyFrom.ref.value[3]).toBeGreaterThan(5);
            expect(v.uFlyFrom.ref.value[3]).toBeLessThan(NameNotYet);
            expect(Math.hypot(v.uFlyTo.ref.value[0], v.uFlyTo.ref.value[1], v.uFlyTo.ref.value[2])).toBeGreaterThan(0);
        }
        flight.clear();
        expect(removed).toEqual(added);
    }, 30000);

    it('stops building the letters once the name is no longer current', async () => {
        const added: Representation.Any[] = [], removed: Representation.Any[] = [];
        const ports = createNameFlightPorts(makePlugin(added, removed), r => 1.3 * r);
        const stage = ports.stage()!;
        const flight = new NameFlight({ ...ports, stage: () => stage });
        let built = 0;
        const letters = await ports.show(planName(['L', 'I', 'L'], k => ({ width: k === 'I' ? 17 : 55, height: 80 }), stage, 2)!.letters, () => ++built < 2);
        // two letters built (one check each), the third never; one last check before adding
        expect(built).toBe(3);
        letters.remove();
        expect(added.length).toBe(0);
        expect(flight.isShown).toBe(false);
    }, 30000);
});
