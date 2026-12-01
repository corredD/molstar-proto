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
] as const;
export type MotionLoopKind = typeof MotionLoopKindOptions[number][0];

/** the shader's `uLoopKind` */
export function motionLoopKindId(kind: MotionLoopKind): number {
    switch (kind) {
        case 'off': return 0;
        case 'tower': return 1;
        case 'vortex': return 2;
        case 'gravity': return 3;
    }
}

export const MotionLoopClockOptions = [
    ['continuous', 'Continuous'],
    ['rise', 'On rise'],
] as const;
export type MotionLoopClockName = typeof MotionLoopClockOptions[number][0];

export type MotionLoopSettings = {
    kind: MotionLoopKind,
    clock: MotionLoopClockName,
    /** seconds for one loop; with a locked tempo the nearest whole number of bars */
    periodS: number,
    /** the amplitude with no route driving the loop (0-1) */
    strength: number,
};
export const DefaultMotionLoop: Readonly<MotionLoopSettings> = { kind: 'tower', clock: 'continuous', periodS: 8, strength: 0 };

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

/** the route drive d (0-1) speeds the phase up by 1 + LoopSpeedGain d */
export const LoopSpeedGain = 1;
/** On rise: the drive crossing RiseOn upward starts a run, it re-arms below RiseOff */
export const LoopRiseOn = 0.5;
export const LoopRiseOff = 0.2;
const MaxStepS = 0.25;

/** the amplitude: how far along the loop parts go */
export function loopAmplitude(strength: number, drive: number) {
    return Math.min(1, Math.max(0, strength + Math.min(1, Math.max(0, drive))));
}

/** the loop's period in seconds: `periodS`, or with a locked tempo the nearest whole number of bars of 4 beats */
export function loopPeriodS(periodS: number, bpm: number, locked: boolean) {
    const p = Math.max(0.5, periodS);
    if (!locked || !(bpm > 0)) return p;
    const bar = 240 / bpm;
    return Math.max(1, Math.round(p / bar)) * bar;
}

/** the loop's clock: its phase (0-1), whether a run is on, the amplitude it asks of the shader (0 at rest) */
export class MotionLoopClock {
    phase = 0;
    amplitude = 0;
    running = false;
    private armed = true;
    private lastT = -1;
    /** a phase to hold instead of running (measurement and screenshots), or null */
    hold: number | null = null;

    /** one frame at time `tMs`: the route's drive and the tempo; O(1), allocates nothing */
    step(tMs: number, s: Readonly<MotionLoopSettings>, drive: number, bpm: number, locked: boolean) {
        const dt = this.lastT < 0 ? 0 : Math.min(MaxStepS, Math.max(0, (tMs - this.lastT) / 1000));
        this.lastT = tMs;
        const d = Math.min(1, Math.max(0, drive));
        if (s.kind === 'off') {
            this.phase = 0; this.amplitude = 0; this.running = false; this.armed = true;
            return;
        }
        const amp = loopAmplitude(s.strength, d);
        if (this.hold !== null) {
            this.phase = this.hold; this.amplitude = amp > LoopRest ? amp : 0;
            return;
        }
        const advance = dt * (1 + LoopSpeedGain * d) / loopPeriodS(s.periodS, bpm, locked);
        if (s.clock === 'continuous') {
            this.running = false;
            if (amp > LoopRest) {
                this.phase = (this.phase + advance) % 1;
                this.amplitude = amp;
            } else {
                this.phase = 0; this.amplitude = 0;
            }
            return;
        }
        // on rise: one run per upward crossing of the drive; a loop switched to it mid-phase finishes its round (no snap home)
        if (!this.running && this.phase > 0) this.running = true;
        if (!this.running) {
            if (drive < LoopRiseOff) this.armed = true;
            else if (this.armed && drive >= LoopRiseOn) { this.running = true; this.armed = false; this.phase = 0; }
        } else {
            this.phase += advance;
            if (this.phase >= 1) { this.running = false; this.phase = 0; }
        }
        if (drive < LoopRiseOff && !this.running) this.armed = true;
        this.amplitude = this.running && amp > LoopRest ? amp : 0;
    }
}
