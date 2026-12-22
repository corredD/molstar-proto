/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Clip in one click (Ludo, 2026-12-21): the Clip button did nothing until a plane and a clip route were set by hand.
 * Turned on with none, it adds a plane through the middle that cuts the viewer's side, and a route from the bass that
 * moves it; turned off, it takes away what it added. A plane or a clip route the user made is never touched.
 */

import { type AudioRoute, createAudioRoute } from '../../mol-plugin-state/manager/audio-routing';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import type { ClipPlane } from './clip-plane';

/** a plane moves this far per unit of drive (cpu-channels.ts) */
const PlaneStepA = 50;
/** a full bass hit moves the plane by this share of the scene radius: from the middle to the edge, the slice closed (at half, the usual bass moved it 23 A on 2TBV) */
const Travel = 1;
/** the route editor's gain slider */
const MaxGain = 20;

export type AutoClipPorts = {
    plane: () => ClipPlane,
    setPlane: (patch: Partial<ClipPlane>) => void,
    routes: () => AudioRoute[],
    setRoutes: (routes: AudioRoute[]) => void,
    /** the scene's radius, A */
    radius: () => number,
    /** from the scene to the camera */
    towardViewer: () => Vec3,
}

export class AutoClip {
    private on = false;
    private ownPlane = false;
    /** the route this added, and the gain it gave it */
    private own?: { id: number, gain: number };
    /** the ids at the last change: none of them left means the routes were replaced (a preset), not edited */
    private lastIds: number[] = [];

    constructor(private readonly ports: AutoClipPorts) { }

    enable() {
        if (this.on) return;
        this.on = true;
        if (this.ports.plane().axis === 'off') {
            const v = this.ports.towardViewer();
            const i = [0, 1, 2].reduce((a, b) => Math.abs(v[b]) > Math.abs(v[a]) ? b : a);
            // a plane cuts the + side of its axis; inverted, the - side
            this.ports.setPlane({ axis: (['x', 'y', 'z'] as const)[i], offset: 0, invert: v[i] < 0 });
            this.ownPlane = true;
        }
        this.addRoute();
    }

    disable() {
        if (!this.on) return;
        this.on = false;
        const own = this.own;
        this.own = undefined;
        const routes = this.ports.routes();
        if (own && routes.some(r => r.id === own.id && r.target === 'clipPosition')) this.ports.setRoutes(routes.filter(r => r.id !== own.id));
        if (this.ownPlane) this.ports.setPlane({ axis: 'off', offset: 0, invert: false });
        this.ownPlane = false;
    }

    /** the user set the plane in the Clipping card: it is theirs now */
    userPlane() {
        this.ownPlane = false;
    }

    /** call after every change of the routes */
    routesChanged() {
        const ids = this.ports.routes().map(r => r.id), last = this.lastIds;
        this.lastIds = ids;
        const own = this.own;
        if (!own || ids.includes(own.id)) return;
        this.own = undefined;
        const replaced = last.length > 1 && !last.some(id => ids.includes(id));
        // after the change has reached every listener: setting routes within it would hand them the old ones last
        if (replaced) queueMicrotask(() => { if (this.on) this.addRoute(); });
    }

    /** the scene's size changed (another model): the plane moves by the same share of it */
    fit() {
        const own = this.own;
        if (!own) return;
        const routes = this.ports.routes(), gain = this.gain();
        // a gain the user set stays
        if (gain === own.gain || routes.find(r => r.id === own.id)?.gain !== own.gain) return;
        own.gain = gain;
        this.ports.setRoutes(routes.map(r => r.id === own.id ? { ...r, gain } : r));
    }

    private gain() {
        return Math.min(MaxGain, Math.max(0.1, Math.round(Travel * this.ports.radius() / PlaneStepA * 10) / 10));
    }

    private addRoute() {
        const routes = this.ports.routes();
        this.lastIds = routes.map(r => r.id);
        if (this.own || routes.some(r => r.enabled && r.target === 'clipPosition')) return;
        // the hits, not the level: a steady bass line held the slice shut (angine.mp3 at 60 s: open 0 % of the time against 61 %)
        const route = createAudioRoute({ enabled: true, source: 'stemBass', mode: 'onset', target: 'clipPosition', gain: this.gain(), floor: 0, releaseMs: 300 });
        this.own = { id: route.id, gain: route.gain };
        this.ports.setRoutes([...routes, route]);
    }
}
