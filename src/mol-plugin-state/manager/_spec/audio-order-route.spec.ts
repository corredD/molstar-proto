/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { getAudioReactivePreset } from '../../helpers/audio-reactive-presets';
import { createEmptyAudioReactiveFrame, DefaultAudioBandDefinitions } from '../audio-reactor';
import { AudioRouteTargets, AudioRouter, createAudioRoute, createZeroDrives, draftsFromRoutes, parseAudioRouting, routeHasScope, routesFromDrafts, serializeAudioRouting } from '../audio-routing';

const EmptyFrame = createEmptyAudioReactiveFrame(DefaultAudioBandDefinitions);
const stems = { drums: 0, bass: 0, other: 0, vocals: 0 };

describe('audio target order (the ordering animation)', () => {
    it('is a target with a label and a zero drive, and cannot be narrowed to a part', () => {
        expect(AudioRouteTargets.find(t => t[0] === 'order')?.[1]).toBe('Parts: fly to the tower');
        expect(createZeroDrives().order).toBe(0);
        expect(routeHasScope('order')).toBe(false);
    });

    it('a route to it moves its drive and no other', () => {
        const router = new AudioRouter();
        router.update([createAudioRoute({ enabled: true, source: 'stemDrums', mode: 'level', target: 'order', gain: 2, floor: 0, releaseMs: 0 })], EmptyFrame, { ...stems, drums: 0.3 }, 16);
        expect(router.drives.order).toBeCloseTo(0.6);
        expect(router.drives.object).toBe(0);
        expect(router.scopeCount).toBe(0);
    });

    it('is not ducked: a state, not a hit, so a kick must not pull the parts home', () => {
        const router = new AudioRouter();
        const order = createAudioRoute({ enabled: true, source: 'stemBass', mode: 'level', target: 'order', gain: 1, floor: 0, releaseMs: 0 });
        const axes = createAudioRoute({ enabled: true, source: 'stemBass', mode: 'level', target: 'symAxis', gain: 1, floor: 0, releaseMs: 0 });
        const duck = createAudioRoute({ enabled: true, source: 'stemDrums', mode: 'level', target: 'duck', gain: 1, floor: 0, releaseMs: 0 });
        router.update([order, axes, duck], EmptyFrame, { ...stems, bass: 0.8, drums: 0.75 }, 16);
        expect(router.drives.symAxis).toBeLessThan(0.8);
        expect(router.drives.order).toBeCloseTo(0.8);
    });

    it('routes saved before it existed load unchanged, and one to it is saved and loaded', () => {
        const old = parseAudioRouting(JSON.stringify({ name: 'old', routes: [{ source: 'mids', mode: 'level', target: 'cameraZoom', gain: 1 }, { source: 'bass', mode: 'level', target: 'object', gain: 2, floor: 0.1, releaseMs: 300 }] }));
        expect(old![0].routes.map(r => r.target)).toEqual(['cameraZoom', 'object']);
        const router = new AudioRouter();
        router.update(routesFromDrafts(old![0].routes), { ...EmptyFrame, mids: 0.5 } as typeof EmptyFrame, stems, 16);
        expect(router.drives.order).toBe(0);
        const saved = serializeAudioRouting([{ version: 1, name: 'tower', routes: draftsFromRoutes([createAudioRoute({ enabled: true, source: 'sectionRise', mode: 'level', target: 'order', gain: 3, floor: 0, releaseMs: 6000, attackMs: 700 })]) }]);
        const back = routesFromDrafts(parseAudioRouting(saved)![0].routes);
        expect(back[0]).toMatchObject({ target: 'order', source: 'sectionRise', gain: 3, releaseMs: 6000, attackMs: 700 });
    });

    it('the Parts tower preset sends the section rise to it, slowly, and keeps a beat route', () => {
        const routes = getAudioReactivePreset('parts-tower').routes();
        const order = routes.filter(r => r.target === 'order');
        expect(order).toHaveLength(1);
        expect(order[0]).toMatchObject({ source: 'sectionRise', mode: 'level' });
        expect(order[0].releaseMs).toBeGreaterThanOrEqual(3000);
        expect(order[0].attackMs).toBeGreaterThanOrEqual(300);
        expect(routes.some(r => r.target === 'symAxis')).toBe(true);
    });
});
