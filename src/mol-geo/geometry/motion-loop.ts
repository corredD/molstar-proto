/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The motion loop (Ludo, 2026-12-01): a closed motion applied to every instance of the scene (the parts fly to a tower,
 * swirl in a vortex, fall to a floor and rise) that the audio routes distort. The motion itself is the shader's
 * (`applyLoop`, common-animation.glsl.ts, built from the constants below); this file holds the constants, the settings
 * and the loop's own clock, which runs on the CPU in O(1) per frame without allocating.
 */

export const MotionLoopKindOptions = [
    ['off', 'Off'],
    ['tower', 'Tower'],
    ['vortex', 'Vortex'],
    ['gravity', 'Gravity'],
    ['attract', 'Attract'],
    ['shape', 'Shape'],
    ['cycle', 'Cycle'],
] as const;
export type MotionLoopKind = typeof MotionLoopKindOptions[number][0];
/** the motions Cycle runs through, one per round */
export const MotionLoopCycle: readonly MotionLoopKind[] = ['tower', 'vortex', 'gravity', 'attract', 'shape'];

/** the attract simulation's textures exist while the chosen loop includes Attract (Attract, or Cycle which runs it) */
export function attractTexturesWanted(kind: MotionLoopKind) {
    return kind === 'attract' || kind === 'cycle';
}

/** the state is kept while the chosen loop includes Attract, and while an Attract round still runs (a new choice takes effect at the wrap) */
export function attractStateKept(chosen: MotionLoopKind, active: MotionLoopKind) {
    return attractTexturesWanted(chosen) || active === 'attract';
}

/** the Shape loop's targets are laid out while the chosen loop includes it (Shape, or Cycle which runs it) */
export function shapeLoopWanted(kind: MotionLoopKind) {
    return kind === 'shape' || kind === 'cycle';
}

/** the shader's `uLoopKind` */
export function motionLoopKindId(kind: MotionLoopKind): number {
    switch (kind) {
        case 'off': return 0;
        case 'tower': return 1;
        case 'vortex': return 2;
        case 'gravity': return 3;
        case 'attract': return 4;
        case 'shape': return 5;
        case 'cycle': return 1;
    }
}

export type MotionLoopSettings = {
    /** what runs: always, at full amplitude, from the moment it is chosen (Off: nothing); Cycle runs the motions in turn */
    kind: MotionLoopKind,
    /** seconds for one loop at normal speed; with a locked tempo the nearest whole number of bars */
    periodS: number,
};
/** off in the core (no other Mol* app draws every frame for it); the Virus on the Rock app turns it on */
export const DefaultMotionLoop: Readonly<MotionLoopSettings> = { kind: 'off', periodS: 8 };

/** below this amplitude no part is moved and no culling is relaxed (the shader's LoopRest) */
export const LoopRest = 1e-3;
/** a part with rank r starts r x LoopStagger later: u = clamp(t (1 + s) - s r, 0, 1), so every part is home at t = 0 and t = 1 */
export const LoopStagger = 0.5;
/** the out leg ends at this u and the back leg starts at LoopHoldOut */
export const LoopHoldIn = 0.35;
export const LoopHoldOut = 0.65;
/** vortex: turns of the core at full amplitude, the solid core's radius and the growth in radius and lift (shares of the scene radius R) */
export const LoopVortexTurns = 1.5;
export const LoopVortexCore = 0.35;
export const LoopVortexExpand = 0.5;
export const LoopVortexLift = 0.4;
/** gravity: the floor lies this many R below the scene's centre; the fall ends at LoopFallEnd, the bounce at LoopBounceEnd, the rest at LoopRestEnd */
export const LoopFloor = 1.2;
export const LoopFallEnd = 0.3;
export const LoopBounceEnd = 0.42;
export const LoopRestEnd = 0.58;
export const LoopBounceHeight = 0.12;
/**
 * attract (the WebGPU compute-physics showcase, as a stateful simulation in the shader): a point moving on a closed
 * Lissajous path pulls every part, which accelerates, drags, caps its speed and piles up in a shell around it; the pull lets
 * go, a spring brings every part home, and the display blends to exactly home at the end of the round. Lengths in shares of the
 * scene's radius R, time in rounds (a round is phase 0 to 1), so the loop's speed scales the whole motion. The step is attract.ts's
 * `attractStep`, mirrored in the shader (attract.frag.ts) from these constants.
 */
export const AttractPull = 60;
export const AttractDrag = 3;
export const AttractMaxSpeed = 9;
/** the pull rises over 0 to AttractPullIn, holds, and lets go over AttractLetGoStart to AttractLetGoEnd */
export const AttractPullIn = 0.08;
export const AttractLetGoStart = 0.55;
export const AttractLetGoEnd = 0.65;
/** the outward kick when the pull lets go: the pile scatters */
export const AttractBurst = 40;
/** the spring home rises over AttractSpringStart to AttractSpringEnd to AttractSpring (1/round^2, critically damped) */
export const AttractSpring = 400;
export const AttractSpringStart = 0.55;
export const AttractSpringEnd = 0.8;
/** the display's share of the offset falls from 1 to 0 over AttractBlendStart to 1: every part is home at the round's end */
export const AttractBlendStart = 0.8;
/** the sim keeps every part within this many R of the scene's centre; also the reach of the loop */
export const AttractReach = 1.5;
/** the attractor's path: its amplitude (R) */
export const AttractPath = 0.5;
/** the pile's packing density, and its largest radius (R) */
export const AttractPileDensity = 0.6;
export const AttractPileMax = 0.9;
/** one step is at most this many rounds long (a stalled frame must not blow the integration up) */
export const AttractMaxDt = 0.02;

/**
 * shape (Ludo, 2026-12-02): every part flies from home to its target in a shape facing the camera (shape-targets.ts in the
 * app lays the targets out), holds while the routes shake it, and flies home. A small stagger, so that every rank holds on
 * its target together (`ShapeHoldIn + ShapeStagger <= ShapeHoldOut`): the shape is whole over `shapeHoldWindow()`.
 * A part leaves at ShapeLeave and is home at ShapeHome, so it is away and on its target as long as a tower part
 * (Ludo, 2026-12-03: Shape stayed longer than the other motions): away 1 / (1 + LoopStagger) of the round, held
 * (LoopHoldOut - LoopHoldIn) / (1 + LoopStagger), each leg LoopHoldIn / (1 + LoopStagger).
 */
export const ShapeStagger = 0.05;
export const ShapeLeave = 0.15;
export const ShapeHoldIn = 0.395;
export const ShapeHoldOut = 0.605;
export const ShapeHome = 0.85;

/** the share of the way to its target of a part of rank `rank` (0-1) at `phase`: 0 at home (phase 0 and 1), 1 on the target; the shader's, mirrored */
export function shapeShare(phase: number, rank: number) {
    const u = Math.min(1, Math.max(0, phase * (1 + ShapeStagger) - rank * ShapeStagger));
    return smooth01(ShapeLeave, ShapeHoldIn, u) * (1 - smooth01(ShapeHoldOut, ShapeHome, u));
}

/** the phases over which every part, whatever its rank, is on its target */
export function shapeHoldWindow(): [number, number] {
    return [(ShapeHoldIn + ShapeStagger) / (1 + ShapeStagger), ShapeHoldOut / (1 + ShapeStagger)];
}

function smooth01(a: number, b: number, x: number) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}

/** the tower stands this many R right of the centre */
export const LoopTowerGap = 1.25;
/** how far a flying part arcs toward the camera, shares of R */
export const LoopTowerArc = 0.3;

/**
 * The route's drive d (0-1) sets the speed of the loop, both ways, never a stop or a reverse:
 * `2^(2 (d - 0.5))`, so d = 0 runs at 0.5x, d = 0.5 at normal speed and d = 1 at 2x. The clock follows it with
 * LoopSpeedTauS so the phase never jumps.
 */
export const LoopSpeedMin = 0.5;
export const LoopSpeedMax = 2;
export const LoopSpeedTauS = 0.3;
export function loopSpeed(drive: number) {
    const d = Math.min(1, Math.max(0, drive));
    return Math.min(LoopSpeedMax, Math.max(LoopSpeedMin, Math.pow(2, 2 * (d - 0.5))));
}
const MaxStepS = 0.25;

/** the loop's period in seconds: `periodS`, or with a locked tempo the nearest whole number of bars of 4 beats */
export function loopPeriodS(periodS: number, bpm: number, locked: boolean) {
    const p = Math.max(0.5, periodS);
    if (!locked || !(bpm > 0)) return p;
    const bar = 240 / bpm;
    return Math.max(1, Math.round(p / bar)) * bar;
}

/** what comes after a round of `active` when the user asks for `kind`: Cycle goes on to the next motion, anything else is what was asked */
export function nextLoopKind(kind: MotionLoopKind, active: MotionLoopKind): MotionLoopKind {
    if (kind !== 'cycle') return kind;
    const i = MotionLoopCycle.indexOf(active);
    return MotionLoopCycle[(i + 1) % MotionLoopCycle.length];
}

/**
 * The loop's clock: its phase (0-1), the motion that runs now (`active`) and the amplitude it asks of the shader (1
 * while a motion runs, 0 for Off). The loop is always on: the phase advances every frame, with or without sound, at
 * `loopSpeed(drive) / period`. The motion changes (a new kind chosen, the next one of Cycle, Off) only where the phase
 * wraps, when every part is home, so nothing jumps.
 */
export class MotionLoopClock {
    phase = 0;
    amplitude = 0;
    speed = 1;
    active: MotionLoopKind = 'off';
    /** counts the rounds (every wrap, and the start from rest): a stateful motion resets when it changes */
    round = 0;
    private lastT = -1;
    /** a phase to hold instead of running (measurement and screenshots), or null */
    hold: number | null = null;

    /** one frame at time `tMs`: the route's drive and the tempo; O(1), allocates nothing */
    step(tMs: number, s: Readonly<MotionLoopSettings>, drive: number, bpm: number, locked: boolean) {
        const dt = this.lastT < 0 ? 0 : Math.min(MaxStepS, Math.max(0, (tMs - this.lastT) / 1000));
        this.lastT = tMs;
        if (this.active === 'off') {
            // starting from rest: at home, so the motion may begin at once
            this.phase = 0;
            this.active = s.kind === 'off' ? 'off' : nextLoopKind(s.kind, MotionLoopCycle[MotionLoopCycle.length - 1]);
            if (this.active !== 'off') this.round++;
        }
        if (this.hold !== null) {
            this.phase = this.hold;
            this.amplitude = this.active === 'off' ? 0 : 1;
            return;
        }
        if (this.active === 'off') {
            this.amplitude = 0;
            return;
        }
        this.speed += (loopSpeed(drive) - this.speed) * (1 - Math.exp(-dt / LoopSpeedTauS));
        this.phase += dt * this.speed / loopPeriodS(s.periodS, bpm, locked);
        if (this.phase >= 1) {
            this.phase %= 1;
            this.active = nextLoopKind(s.kind, this.active);
            if (this.active === 'off') this.phase = 0;
            else this.round++;
        }
        this.amplitude = this.active === 'off' ? 0 : 1;
    }
}
