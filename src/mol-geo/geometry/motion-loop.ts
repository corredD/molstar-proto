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
    ['cycle', 'Cycle'],
] as const;
export type MotionLoopKind = typeof MotionLoopKindOptions[number][0];
/** the motions Cycle runs through, one per round */
export const MotionLoopCycle: readonly MotionLoopKind[] = ['tower', 'vortex', 'gravity'];

/** the shader's `uLoopKind` */
export function motionLoopKindId(kind: MotionLoopKind): number {
    switch (kind) {
        case 'off': return 0;
        case 'tower': return 1;
        case 'vortex': return 2;
        case 'gravity': return 3;
        case 'cycle': return 1;
    }
}

export type MotionLoopSettings = {
    /** what runs: always, at full amplitude, from the moment it is chosen (Off: nothing); Cycle runs the three in turn */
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
        }
        if (this.hold !== null) {
            this.phase = this.hold;
            if (this.active === 'off') this.active = s.kind === 'cycle' ? 'tower' : s.kind;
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
        }
        this.amplitude = this.active === 'off' ? 0 : 1;
    }
}
