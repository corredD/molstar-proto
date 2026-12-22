/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { type AudioRoute, createAudioRoute } from '../../../mol-plugin-state/manager/audio-routing';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import { AutoClip } from '../auto-clip';
import { type ClipPlane, DefaultClipPlane } from '../clip-plane';

const other = () => createAudioRoute({ enabled: true, source: 'stemDrums', mode: 'onset', target: 'symAxis', gain: 1, floor: 0, releaseMs: 250 });
const clipRoute = () => createAudioRoute({ enabled: true, source: 'stemKick', mode: 'level', target: 'clipPosition', gain: 2, floor: 0, releaseMs: 250 });

function setup(plane: Partial<ClipPlane> = {}, routes: AudioRoute[] = [other()]) {
    const s = { plane: { ...DefaultClipPlane, ...plane }, routes, radius: 200, view: Vec3.create(0.1, 0.2, 1) };
    const auto = new AutoClip({
        plane: () => s.plane, setPlane: p => { s.plane = { ...s.plane, ...p }; },
        routes: () => s.routes, setRoutes: r => { s.routes = r; auto.routesChanged(); },
        radius: () => s.radius, towardViewer: () => s.view,
    });
    /** what a preset or the route editor does */
    const setRoutes = async (r: AudioRoute[]) => { s.routes = r; auto.routesChanged(); await Promise.resolve(); };
    const clips = () => s.routes.filter(r => r.target === 'clipPosition');
    return { s, auto, setRoutes, clips };
}

describe('one-click Clip (Ludo, 2026-12-21)', () => {
    it('on: a plane through the middle, the near side cut, moved by the bass in step with the size; off: both go', () => {
        const { s, auto, clips } = setup();
        const before = s.routes;
        auto.enable();
        expect(s.plane).toEqual({ axis: 'z', offset: 0, invert: false });
        expect(clips()).toHaveLength(1);
        expect(clips()[0]).toMatchObject({ enabled: true, source: 'stemBass', mode: 'onset', gain: 4 }); // 200 A, 50 A a unit
        auto.disable();
        expect(s.plane.axis).toBe('off');
        expect(s.routes).toEqual(before);
    });

    it('cuts the side of the viewer from behind too', () => {
        const { s, auto } = setup();
        s.view = Vec3.create(-1, 0.2, 0.1);
        auto.enable();
        expect(s.plane).toEqual({ axis: 'x', offset: 0, invert: true });
    });

    it('leaves the user\'s own plane and clip route alone, on and off', () => {
        const { s, auto } = setup({ axis: 'y', offset: 0.3 }, [clipRoute()]);
        const plane = s.plane, routes = s.routes;
        auto.enable();
        auto.disable();
        expect(s.plane).toEqual(plane);
        expect(s.routes).toEqual(routes);
    });

    it('a plane the user moved is theirs: off keeps it', () => {
        const { s, auto, clips } = setup();
        auto.enable();
        auto.userPlane();
        s.plane = { ...s.plane, axis: 'y' };
        auto.disable();
        expect(s.plane.axis).toBe('y');
        expect(clips()).toHaveLength(0);
    });

    it('comes back after a preset replaced the routes, not after the user deleted it, nor beside the preset\'s own', async () => {
        const a = setup();
        a.auto.enable();
        await a.setRoutes([other(), other()]);
        expect(a.clips()).toHaveLength(1);
        await a.setRoutes(a.s.routes.filter(r => r.target !== 'clipPosition'));
        expect(a.clips()).toHaveLength(0);
        const b = setup();
        b.auto.enable();
        const own = clipRoute();
        await b.setRoutes([own]);
        expect(b.clips()).toEqual([own]);
        b.auto.disable();
        expect(b.clips()).toEqual([own]);
    });

    it('follows the size of the next model, unless the user set the gain', () => {
        const { s, auto, clips } = setup();
        auto.enable();
        s.radius = 700;
        auto.fit();
        expect(clips()[0].gain).toBe(14);
        s.routes = s.routes.map(r => r.target === 'clipPosition' ? { ...r, gain: 3 } : r);
        s.radius = 100;
        auto.fit();
        expect(clips()[0].gain).toBe(3);
    });
});
