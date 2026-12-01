/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { pickThemeIndex, ThemeCycle, ThemeCycleMode, ThemeCyclePickMargin } from '../theme-cycle';

function setup(opts: { mode?: ThemeCycleMode, themes?: string[], minIntervalMs?: number } = {}) {
    const s = {
        active: true, drive: 0, now: 0, mode: opts.mode ?? 'cycle', themes: opts.themes ?? ['a', 'b', 'c'], minIntervalMs: opts.minIntervalMs ?? 1000,
        log: [] as string[], resolvers: [] as (() => void)[], instant: true, result: true,
    };
    const hold = () => new Promise<boolean>(resolve => { if (s.instant) resolve(s.result); else s.resolvers.push(() => resolve(s.result)); });
    const cycle = new ThemeCycle({
        active: () => s.active, drive: () => s.drive, mode: () => s.mode, themes: () => s.themes,
        minIntervalMs: () => s.minIntervalMs, now: () => s.now,
        apply: theme => { s.log.push(theme); return hold(); },
        restore: () => { s.log.push('restore'); return hold(); },
    });
    const tick = (drive: number, dt = 100) => { s.now += dt; s.drive = drive; cycle.update(); };
    const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));
    return { s, cycle, tick, settle };
}

describe('theme route: Cycle', () => {
    it('fires on the rising edge only, and again after the drive dropped under the low level', async () => {
        const { s, tick, settle } = setup();
        tick(0.2); tick(0.6); tick(0.9); tick(0.7);
        expect(s.log).toEqual(['a']);
        await settle();
        tick(0.4); tick(0.7); // not under 0.25 yet: still disarmed
        expect(s.log).toEqual(['a']);
        tick(0.1, 2000); tick(0.8, 2000);
        expect(s.log).toEqual(['a', 'b']);
    });

    it('does not fire on a drive that wobbles between the two levels (hysteresis)', () => {
        const { s, tick } = setup({ minIntervalMs: 0 });
        tick(0.6);
        for (let i = 0; i < 20; i++) { tick(0.3); tick(0.55); }
        expect(s.log).toEqual(['a']);
    });

    it('drops an edge that comes inside the minimum interval and does not keep it for later', async () => {
        const { s, tick, settle } = setup({ minIntervalMs: 1000 });
        tick(0.9, 0);
        await settle();
        tick(0.1, 100); tick(0.9, 100); // 200 ms after the first: refused
        expect(s.log).toEqual(['a']);
        await settle();
        tick(0.9, 2000); // still high, the edge was consumed: nothing
        expect(s.log).toEqual(['a']);
        tick(0.1, 100); tick(0.9, 1000);
        expect(s.log).toEqual(['a', 'b']);
    });

    it('wraps around the list', async () => {
        const { s, tick, settle } = setup({ themes: ['a', 'b'], minIntervalMs: 0 });
        for (let i = 0; i < 3; i++) { tick(0.9); await settle(); tick(0.0); }
        expect(s.log).toEqual(['a', 'b', 'a']);
    });

    it('does not start a change while the last is still being applied, and drops the edge', async () => {
        const { s, tick, settle } = setup({ minIntervalMs: 0 });
        s.instant = false;
        tick(0.9);
        tick(0.0); tick(0.9); // the second edge, the first still pending
        expect(s.log).toEqual(['a']);
        s.resolvers.splice(0).forEach(r => r());
        await settle();
        tick(0.9); // the edge was consumed while pending, the drive never dropped since
        expect(s.log).toEqual(['a']);
        tick(0.0); tick(0.9);
        expect(s.log).toEqual(['a', 'b']);
    });

    it('does nothing for an empty list', () => {
        const { s, tick } = setup({ themes: [] });
        tick(0.9); tick(0.0); tick(0.9);
        expect(s.log).toEqual([]);
    });
});

describe('theme route: Pick', () => {
    it('quantizes the drive over the list', () => {
        expect([0, 0.2, 0.34, 0.5, 0.67, 0.99, 1, 5].map(d => pickThemeIndex(d, 3, -1))).toEqual([0, 0, 1, 1, 2, 2, 2, 2]);
        expect(pickThemeIndex(0.5, 0, -1)).toBe(-1);
        expect(pickThemeIndex(NaN, 3, -1)).toBe(0);
    });

    it('keeps the pick while the drive stays within the margin of its step', () => {
        const edge = 1 / 3;
        expect(pickThemeIndex(edge + 0.01, 3, 0)).toBe(0);
        expect(pickThemeIndex(edge + ThemeCyclePickMargin / 3 + 0.01, 3, 0)).toBe(1);
        expect(pickThemeIndex(edge - 0.01, 3, 1)).toBe(1);
        expect(pickThemeIndex(edge - ThemeCyclePickMargin / 3 - 0.01, 3, 1)).toBe(0);
    });

    it('applies only on a change of pick, within the interval', async () => {
        const { s, tick, settle } = setup({ mode: 'pick', minIntervalMs: 1000 });
        tick(0.0, 0); await settle();
        expect(s.log).toEqual(['a']);
        for (let i = 0; i < 10; i++) tick(0.1);
        expect(s.log).toEqual(['a']);
        tick(0.5, 100); // wants b: 1.1 s since a, over the interval
        await settle();
        expect(s.log).toEqual(['a', 'b']);
        tick(0.95, 100); // wants c, 100 ms after b: held back, applied as soon as the interval allows
        expect(s.log).toEqual(['a', 'b']);
        tick(0.95, 1000);
        expect(s.log).toEqual(['a', 'b', 'c']);
    });

    it('coalesces while pending: the latest pick is applied once, not every pick on the way', async () => {
        const { s, tick, settle } = setup({ mode: 'pick', minIntervalMs: 0 });
        s.instant = false;
        tick(0.0);
        tick(0.5); tick(0.95); tick(0.5); tick(0.95);
        expect(s.log).toEqual(['a']);
        s.resolvers.splice(0).forEach(r => r());
        await settle();
        tick(0.95);
        expect(s.log).toEqual(['a', 'c']);
    });
});

describe('theme route: a change the app could not make (a load is running)', () => {
    it('keeps the old index and tries the same step again at the next edge, as if it had not fired', async () => {
        const { s, tick, settle } = setup({ minIntervalMs: 0 });
        s.result = false;
        tick(0.9); await settle(); tick(0); s.result = true; tick(0.9); await settle();
        expect(s.log).toEqual(['a', 'a']);
    });

    it('a restore that could not be made is tried again after the interval, not every tick', async () => {
        const { s, cycle, tick, settle } = setup({ minIntervalMs: 1000 });
        tick(0.9); await settle();
        s.active = false; s.result = false;
        s.now += 2000; cycle.update(); await settle();
        for (let i = 0; i < 5; i++) { s.now += 100; cycle.update(); }
        expect(s.log).toEqual(['a', 'restore']);
        s.result = true; s.now += 1000; cycle.update(); await settle();
        expect(s.log).toEqual(['a', 'restore', 'restore']);
        s.now += 1000; cycle.update();
        expect(s.log).toEqual(['a', 'restore', 'restore']);
    });
});

describe('theme route: the list changes under the shown theme', () => {
    it('Pick: a theme turned off while shown is replaced by the pick at the same drive', async () => {
        const { s, tick, settle } = setup({ mode: 'pick', minIntervalMs: 0 });
        tick(0.5); await settle();
        s.themes = ['a', 'c'];
        tick(0.5);
        expect(s.log).toEqual(['b', 'c']);
    });

    it('Cycle: steps on from the theme shown, by name, not by its old place in the list', async () => {
        const { s, tick, settle } = setup({ themes: ['a', 'b', 'c', 'd'], minIntervalMs: 0 });
        tick(0.9); await settle(); tick(0); tick(0.9); await settle();
        s.themes = ['b', 'c', 'd'];
        tick(0); tick(0.9);
        expect(s.log).toEqual(['a', 'b', 'c']);
    });

    it('a re-apply after a structure change that is refused is tried again', async () => {
        const { s, cycle, tick, settle } = setup({ mode: 'pick', minIntervalMs: 1000 });
        tick(0.5, 0); await settle();
        cycle.invalidate(); s.result = false;
        tick(0.5, 10); await settle();
        s.result = true;
        tick(0.5, 2000); await settle();
        expect(s.log).toEqual(['b', 'b', 'b']);
    });
});

describe('theme route: a re-apply counts for the interval', () => {
    it('a change right after a re-apply waits the interval', async () => {
        const { s, cycle, tick, settle } = setup({ mode: 'pick', minIntervalMs: 1000 });
        tick(0.0, 0); await settle();
        cycle.invalidate();
        tick(0.0, 2000); await settle(); // the re-apply
        tick(0.5, 100); // wants b, 100 ms after it
        expect(s.log).toEqual(['a', 'a']);
        tick(0.5, 1000);
        expect(s.log).toEqual(['a', 'a', 'b']);
    });
});

describe('theme route: a change that stopped partway', () => {
    it('the original is still given back when the route stops, though the first change never completed', async () => {
        const { s, cycle, tick, settle } = setup();
        s.result = false;
        tick(0.9); await settle();
        s.active = false; s.result = true;
        s.now += 5000; cycle.update(); await settle();
        expect(s.log).toEqual(['a', 'restore']);
        s.now += 5000; cycle.update();
        expect(s.log).toEqual(['a', 'restore']);
    });
});

describe('theme route: restore and invalidate', () => {
    it('gives the original back when the route stops, once', async () => {
        const { s, cycle, tick, settle } = setup();
        tick(0.9); await settle();
        s.active = false;
        cycle.update(); cycle.update();
        await settle();
        cycle.update();
        expect(s.log).toEqual(['a', 'restore']);
    });

    it('restores after a change that was pending when the route stopped, without another tick', async () => {
        const { s, tick, settle } = setup();
        s.instant = false;
        tick(0.9);
        s.active = false;
        s.instant = true;
        s.resolvers.splice(0).forEach(r => r());
        await settle();
        expect(s.log).toEqual(['a', 'restore']);
    });

    it('starts the cycle from the first theme after a restore', async () => {
        const { s, cycle, tick, settle } = setup({ minIntervalMs: 0 });
        tick(0.9); await settle(); tick(0); tick(0.9); await settle();
        s.active = false; cycle.update(); await settle();
        s.active = true; tick(0); tick(0.9);
        expect(s.log).toEqual(['a', 'b', 'restore', 'a']);
    });

    it('applies the shown theme again after the structures changed under it', async () => {
        const { s, cycle, tick, settle } = setup({ mode: 'pick' });
        tick(0.0); await settle();
        cycle.invalidate();
        tick(0.0, 10);
        expect(s.log).toEqual(['a', 'a']);
    });
});
