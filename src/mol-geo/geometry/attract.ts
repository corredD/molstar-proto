/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The reference of the Attract loop's simulation (Ludo, 2026-12-01): the step the GPU pass runs for every part
 * (attract-sim.ts, the fragment shader in common-attract.glsl.ts), written once in TypeScript so the tests can check the
 * integration, the return to home and the containment. All lengths are in the scene's radius `R`, time in rounds.
 */

import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import {
    AttractBlendStart, AttractBurst, AttractDrag, AttractLetGoEnd, AttractLetGoStart, AttractMaxDt, AttractMaxSpeed, AttractPath, AttractPileDensity,
    AttractPileMax, AttractPull, AttractPullIn, AttractReach, AttractSpring, AttractSpringEnd, AttractSpringStart
} from './motion-loop';

function smoothstep(a: number, b: number, x: number) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}

/** the pull's envelope over a round: rises, holds, lets go (0-1) */
export function attractPullEnvelope(phase: number) {
    return smoothstep(0, AttractPullIn, phase) * (1 - smoothstep(AttractLetGoStart, AttractLetGoEnd, phase));
}

/** the burst's envelope: a bump while the pull lets go */
export function attractBurstEnvelope(phase: number) {
    const mid = (AttractLetGoStart + AttractLetGoEnd) / 2;
    return smoothstep(AttractLetGoStart, mid, phase) * (1 - smoothstep(mid, AttractLetGoEnd, phase));
}

/** the spring home's stiffness over a round (1/round^2) */
export function attractSpringStiffness(phase: number) {
    return AttractSpring * smoothstep(AttractSpringStart, AttractSpringEnd, phase);
}

/** the share of the sim's offset the display shows: 1 until AttractBlendStart, 0 at the round's end (every part exactly home) */
export function attractBlend(phase: number) {
    return 1 - smoothstep(AttractBlendStart, 1, phase);
}

/** the attractor's place at `phase`: a closed Lissajous path about `center` along the view's right, up and toward-camera axes, in world units */
export function attractorAt(out: Vec3, phase: number, center: Vec3, R: number, right: Vec3, up: Vec3, toward: Vec3) {
    const a = AttractPath * R;
    const tau = 2 * Math.PI * phase;
    const x = a * Math.sin(tau), y = a * 0.6 * Math.sin(2 * tau + 0.6), z = a * 0.4 * Math.sin(3 * tau);
    for (let i = 0; i < 3; i++) out[i] = center[i] + right[i] * x + up[i] * y + toward[i] * z;
    return out;
}

/**
 * The radius of the shell a part settles in around the attractor, in world units: parts are placed in a ball at the
 * packing density, `u` (0-1, a hash of the part) says how deep in the ball, so the pile has no two parts on one shell and needs no
 * neighbour search. `totalVolume` is the parts' volume, `radius` the part's own.
 */
export function attractStandoff(u: number, totalVolume: number, radius: number, R: number) {
    const ball = Math.cbrt((totalVolume / AttractPileDensity) * u * 3 / (4 * Math.PI));
    return Math.min(AttractPileMax * R, ball) + radius;
}

/** what a step needs besides the part's own state */
export type AttractWorld = {
    /** the scene's centre and radius R */
    center: Vec3,
    R: number,
    /** the attractor now */
    attractor: Vec3,
    /** the clock's phase now, and the length of the step in rounds */
    phase: number,
    dt: number,
    /** the pull's gain: the loop's speed, 0.5-2 */
    gain: number,
};

const _d = Vec3();
const _n = Vec3();

/**
 * One step of one part, in place: `offset` (position - home) and `velocity`. Semi-implicit Euler: the pull (toward the attractor, as the
 * showcase's `normalize(center - p)`), the spring home and the burst accelerate it, the drag (critically damping the spring) slows it, the
 * speed is capped, then it moves; a part inside its `standoff` shell is put back on it and loses its inward speed
 * (weighted by the pull, so the shell is gone when the part must come home); at last it is held within `AttractReach` x R of the centre.
 */
export function attractStep(offset: Vec3, velocity: Vec3, home: Vec3, standoff: number, w: AttractWorld) {
    const dt = Math.min(AttractMaxDt, Math.max(0, w.dt));
    const R = w.R;
    const pull = attractPullEnvelope(w.phase);
    const k = attractSpringStiffness(w.phase);
    const burst = attractBurstEnvelope(w.phase);
    // the position now
    const x = Vec3.add(Vec3(), home, offset);
    Vec3.sub(_d, w.attractor, x);
    const len = Vec3.magnitude(_d);
    const inv = 1 / Math.max(len, 1e-6);
    const pullAcc = AttractPull * R * pull * w.gain;
    // outward from the attractor (the burst), the pull's opposite
    const burstAcc = AttractBurst * R * burst;
    for (let i = 0; i < 3; i++) {
        const dir = _d[i] * inv;
        velocity[i] += (dir * (pullAcc - burstAcc) + (home[i] - x[i]) * k) * dt;
    }
    const drag = Math.exp(-(AttractDrag + 2 * Math.sqrt(k)) * dt);
    Vec3.scale(velocity, velocity, drag);
    const speed = Vec3.magnitude(velocity);
    const cap = AttractMaxSpeed * R;
    if (speed > cap) Vec3.scale(velocity, velocity, cap / speed);
    Vec3.scaleAndAdd(x, x, velocity, dt);

    // the shell
    if (pull > 0) {
        Vec3.sub(_n, x, w.attractor);
        const dist = Vec3.magnitude(_n);
        if (dist < standoff) {
            if (dist > 1e-6) Vec3.scale(_n, _n, 1 / dist); else Vec3.set(_n, 0, 1, 0);
            for (let i = 0; i < 3; i++) x[i] += (w.attractor[i] + _n[i] * standoff - x[i]) * pull;
            const vn = Vec3.dot(velocity, _n);
            if (vn < 0) Vec3.scaleAndAdd(velocity, velocity, _n, -vn * pull);
        }
    }

    // the reach
    Vec3.sub(_n, x, w.center);
    const out = Vec3.magnitude(_n);
    const reach = AttractReach * R;
    if (out > reach) {
        Vec3.scale(_n, _n, 1 / out);
        for (let i = 0; i < 3; i++) x[i] = w.center[i] + _n[i] * reach;
        const vn = Vec3.dot(velocity, _n);
        if (vn > 0) Vec3.scaleAndAdd(velocity, velocity, _n, -vn);
    }
    Vec3.sub(offset, x, home);
}
