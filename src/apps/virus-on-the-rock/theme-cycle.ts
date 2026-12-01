/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

/**
 * The colour theme route (audio-routing-spec, target `colorTheme`). A theme change rebuilds the colours of every
 * representation on the CPU, so it is never driven per frame: it fires on the rising edge of the route's drive, at most
 * once per `minIntervalMs`, and never while the last change is still being applied.
 *
 * Cycle: each rising edge (the drive passes ThemeCycleHigh after dropping under ThemeCycleLow) steps to the next theme
 * of the list, wrapping. Pick: the drive picks the theme, its level (0 to ThemeCyclePickDrive) spread over the list, with
 * a margin so a drive on a boundary does not flip; applied only when the pick changes.
 *
 * The module reads and writes only through its ports; a frame allocates nothing (a change allocates its promise).
 */

export type ThemeCycleMode = 'cycle' | 'pick';

/** Cycle: the drive fires above this after it dropped under ThemeCycleLow */
export const ThemeCycleHigh = 0.5;
export const ThemeCycleLow = 0.25;
/** Pick: the drive at which the last theme of the list is picked */
export const ThemeCyclePickDrive = 1;
/** Pick: the share of a step the drive must go past a boundary before the pick follows */
export const ThemeCyclePickMargin = 0.15;

/** the route's settings, the app's (not saved with the route list) */
export type ThemeRouteSettings = {
    mode: ThemeCycleMode,
    /** built-in colour theme names, in the order Cycle steps and Pick spreads the drive over */
    themes: string[],
    /** the least time between two changes, ms */
    minIntervalMs: number,
};

/** a swap spreads its colour rebuild over frames (chunks of 16 representations, the structure sync held): a frame gap of 50-120 ms on the Machinery of Life scene (measured, progress file); the default leaves it thirty times that */
export const ThemeRouteMinIntervalMs = 3000;
/** the themes the route offers, in this order; the first four are on at first: the ones whose swap leaves the shortest frame gap on the meso scene (50-120 ms; model-index and residue-name 170-230 ms: a shader variant for one flat colour, a larger palette) */
export const ThemeRouteCandidates = ['chain-id', 'hydrophobicity', 'entity-id', 'sequence-id', 'residue-name', 'model-index', 'secondary-structure', 'illustrative'] as const;
export const DefaultThemeRoute: ThemeRouteSettings = {
    mode: 'cycle',
    themes: ['chain-id', 'hydrophobicity', 'entity-id', 'sequence-id'],
    minIntervalMs: ThemeRouteMinIntervalMs,
};

export interface ThemeCyclePorts {
    /** whether the route is on and the sound plays; when it turns false the original theme comes back */
    readonly active: () => boolean,
    /** the route's drive */
    readonly drive: () => number,
    readonly mode: () => ThemeCycleMode,
    readonly themes: () => ReadonlyArray<string>,
    /** the least time between two changes, ms */
    readonly minIntervalMs: () => number,
    /** the clock, ms */
    readonly now: () => number,
    /**
     * change every representation to this theme; resolves when the colours are built: true if it did, false if it could not
     * (a load is running), as when it rejects (the port logs its own failures)
     */
    readonly apply: (theme: string) => Promise<boolean>,
    /** give every representation the theme it had before the first change; true if it did */
    readonly restore: () => Promise<boolean>,
}

/** the index Pick gives a `drive` over `count` themes, keeping `current` (-1: none yet) while the drive stays near it */
export function pickThemeIndex(drive: number, count: number, current: number): number {
    if (count <= 0) return -1;
    // a drive that is not a number reads as 0 (Math.max(0, NaN) is NaN)
    const level = (drive > 0 ? Math.min(1, drive / ThemeCyclePickDrive) : 0) * count;
    const index = Math.min(count - 1, Math.floor(level));
    if (current < 0 || current >= count || current === index) return index;
    const lower = current === 0 ? -Infinity : current - ThemeCyclePickMargin;
    const upper = current === count - 1 ? Infinity : current + 1 + ThemeCyclePickMargin;
    return level > lower && level < upper ? current : index;
}

export class ThemeCycle {
    /** the theme shown now, by name (the list can change under it); undefined while the original is */
    private shown: string | undefined = undefined;
    private picked = -1;
    private armed = true;
    private lastMs = -Infinity;
    private pending = false;
    /** the structures changed under the shown theme: it is applied again */
    private stale = false;
    /** a restore that could not be made is tried again at this time */
    private retryAt = -Infinity;
    /** a change failed or stopped partway: some representations may have the new theme though `shown` says otherwise */
    private dirty = false;

    constructor(private readonly ports: ThemeCyclePorts) { }

    /** one tick: after each draw, and when the route or the playing state changes (a paused scene draws nothing) */
    update() {
        const p = this.ports;
        if (!p.active()) {
            this.armed = true;
            this.picked = -1;
            if ((this.shown !== undefined || this.dirty) && !this.pending && p.now() >= this.retryAt) this.run(undefined, false);
            return;
        }
        const themes = p.themes();
        if (themes.length === 0) return;
        if (this.stale && this.shown !== undefined && !this.pending && p.now() >= this.retryAt) {
            this.stale = false;
            this.lastMs = p.now(); // a heavy commit: the next change waits the interval after it too
            this.run(this.shown, true);
            return;
        }
        const drive = p.drive();
        let next: string | undefined = undefined;
        if (p.mode() === 'cycle') {
            // the edge is tracked even while a change is pending: one that falls inside it is dropped, not kept
            if (this.armed && drive >= ThemeCycleHigh) {
                this.armed = false;
                next = themes[(this.shown === undefined ? 0 : themes.indexOf(this.shown) + 1) % themes.length];
            } else if (!this.armed && drive <= ThemeCycleLow) {
                this.armed = true;
            }
        } else {
            this.picked = pickThemeIndex(drive, themes.length, this.picked);
            if (themes[this.picked] !== this.shown) next = themes[this.picked];
        }
        if (next === undefined || this.pending) return;
        const now = p.now();
        if (now - this.lastMs < p.minIntervalMs()) return;
        this.lastMs = now;
        this.run(next, false);
    }

    /** the structures changed under the route (a new load takes the preset's theme): the shown theme is applied again at the next tick */
    invalidate() {
        this.stale = this.shown !== undefined;
    }

    private run(theme: string | undefined, wasStale: boolean) {
        const p = this.ports;
        const before = this.shown;
        this.pending = true;
        const task = theme !== undefined ? p.apply(theme) : p.restore();
        this.shown = theme;
        task.catch(() => false).then(done => {
            this.pending = false;
            if (done) this.dirty = false;
            else {
                if (theme !== undefined) this.dirty = true;
                // not made: what is shown is what was, a restore or a re-apply waits the interval before it tries again
                this.shown = before;
                this.stale = this.stale || wasStale;
                this.retryAt = p.now() + p.minIntervalMs();
            }
            // the route stopped while this was applying: the original comes back now, not at the next draw
            if (!p.active() && (this.shown !== undefined || this.dirty)) this.update();
        });
    }
}
