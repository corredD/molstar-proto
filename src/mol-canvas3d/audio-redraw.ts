/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

/** the part of an audio frame that decides whether the canvas must draw */
export interface AudioRedrawFrame {
    readonly illumination: number
    readonly hue: number
    readonly driveInstanceWave: number
    readonly driveSymAxis?: number
    readonly driveInstanceRandom?: number
    readonly driveInstanceAxis?: number
    readonly driveInstanceNormal?: number
    readonly driveWiggle?: number
    readonly driveObject?: number
    readonly driveOrder?: number
    readonly scopeCount: number
    readonly scopeKind: ArrayLike<number>
    readonly scopeDrive: ArrayLike<number>
}

const MaxScopes = 8;
/** below this a drive moves nothing visible; a release decays toward 0 without reaching it (down to denormals) */
const RestDrive = 1e-6;
/** the motion loop's rest (the shader's LoopRest): an amplitude under it moves no part, so a release's long tail draws nothing */
const OrderRest = 1e-3;

/**
 * Decides per audio frame whether the canvas must draw even if nothing else changed. Illumination and hue (global,
 * and narrowed kinds 8 and 9) repaint the same geometry and have no time term, so they render on change only; a held
 * value does not. The instance wave and the narrowed motion kinds move with `uTime`, so they render while above 0 and
 * once more when they drop to 0. The global motion drives (symmetry axes, instance random/axis/normal, wiggle, object)
 * do the same: every motion in the vertex shader is gated by its drive, so the scene's motion amplitudes alone no
 * longer force a draw per frame (scene.hasAnimation keeps only the time-driven wiggle texture). A drive under
 * RestDrive counts as 0. One instance per canvas; `next` allocates nothing.
 */
export class AudioRedrawTracker {
    private prevIllumination = 0;
    private prevHue = 0;
    private prevMotion = 0;
    private prevOrder = 0;
    private prevCount = 0;
    private readonly prevKind = new Float32Array(MaxScopes);
    private readonly prevDrive = new Float32Array(MaxScopes);

    next(frame: AudioRedrawFrame): boolean {
        let render = false;
        if (frame.illumination !== this.prevIllumination || frame.hue !== this.prevHue) render = true;
        let motion = frame.driveInstanceWave + (frame.driveSymAxis ?? 0) + (frame.driveInstanceRandom ?? 0)
            + (frame.driveInstanceAxis ?? 0) + (frame.driveInstanceNormal ?? 0) + (frame.driveWiggle ?? 0) + (frame.driveObject ?? 0);
        if (!(motion > RestDrive)) motion = 0;
        if (motion > 0 || motion !== this.prevMotion) render = true;
        this.prevIllumination = frame.illumination;
        this.prevHue = frame.hue;
        this.prevMotion = motion;
        // the motion loop has a time term (its phase runs while its amplitude is up): a running loop draws every frame,
        // a resting one only the frame it stops
        let order = frame.driveOrder ?? 0;
        if (!(order > OrderRest)) order = 0;
        if (order > 0 || order !== this.prevOrder) render = true;
        this.prevOrder = order;

        const count = Math.min(frame.scopeCount, MaxScopes);
        const n = Math.max(count, this.prevCount);
        for (let i = 0; i < n; i++) {
            const active = i < count;
            // a disabled route drives nothing; Float32 values compare as stored
            let drive = active ? Math.fround(frame.scopeDrive[i] ?? 0) : 0;
            if (drive < RestDrive && drive > -RestDrive) drive = 0;
            const kind = active ? Math.fround(frame.scopeKind[i] ?? 0) : this.prevKind[i];
            if (kind !== this.prevKind[i] || drive !== this.prevDrive[i]) render = true;
            else if (drive > 0 && kind !== 8 && kind !== 9) render = true;
            this.prevKind[i] = kind;
            this.prevDrive[i] = drive;
        }
        this.prevCount = count;
        return render;
    }
}
