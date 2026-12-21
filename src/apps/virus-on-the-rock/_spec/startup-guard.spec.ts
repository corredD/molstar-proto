/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { BehaviorSubject } from 'rxjs';
import { guardStemFill, StartupGuardCapMs, StartupGuardLeadMs, StartupGuardWarmMs, type StartupGuardStatus } from '../startup-guard';

type Over = Partial<Omit<StartupGuardStatus, 'stemStatus'>> & { state?: StartupGuardStatus['stemStatus']['state'] };
const st = (o: Over = {}): StartupGuardStatus => ({ stemStatus: { state: o.state ?? 'loading' }, playing: o.playing ?? true, heardInMs: o.heardInMs ?? 24000, sourceLabel: o.sourceLabel ?? 'song' });

/** the ports the test drives by hand: the status, a timer fired by hand, and a log of what the guard did to the audio */
function setup(initial: StartupGuardStatus = st(), opts: { userPaused?: () => boolean, resumeRejects?: boolean } = {}) {
    let label = 'HTDemucs';
    const calls: string[] = [];
    const said: string[] = [];
    const status = new BehaviorSubject<StartupGuardStatus>(initial);
    const timers: { ms: number, fire: () => void, cancelled: boolean }[] = [];
    const guard = guardStemFill({
        status,
        label: () => label,
        say: m => said.push(m),
        setTimer: (ms, fire) => { const t = { ms, fire, cancelled: false }; timers.push(t); return () => { t.cancelled = true; }; },
        userPaused: opts.userPaused ?? (() => false),
        pause: () => { calls.push('pause'); },
        resume: async () => { calls.push('resume'); if (opts.resumeRejects) throw new Error('NotAllowedError'); },
        held: on => calls.push(on ? 'held' : 'released'),
        blocked: () => calls.push('blocked'),
    });
    let ended: string | undefined;
    void guard.ended.then(r => { ended = r; });
    const flush = () => new Promise(r => setTimeout(r, 0));
    return { status, calls, said, timers, guard, flush, ended: () => ended, setLabel: (l: string) => { label = l; } };
}

describe('the late guard (Ludo, 2026-12-20: the delay line fills during the download; a slow one pauses the music, no hold)', () => {
    it('the lead is 1.5 s and the cap the lane\'s 10 minutes', () => {
        expect(StartupGuardLeadMs).toBe(1500);
        expect(StartupGuardCapMs).toBe(10 * 60 * 1000);
        expect(StartupGuardWarmMs).toBe(15000);
    });

    it('does nothing while the buffer has time left: the song plays on, no timer', async () => {
        const { status, calls, timers, flush } = setup();
        for (const ms of [24000, 12000, 3000, 1500]) status.next(st({ heardInMs: ms }));
        await flush();
        expect(calls).toEqual([]);
        // one timer, for a tab that gets no frames: it is set when the buffer starts to fill, for the lead before the music
        expect(timers.map(t => t.ms)).toEqual([24000 - StartupGuardLeadMs]);
    });

    it('a frame stall or a hidden tab (no status for a while): the timer pauses it when the model is still loading', async () => {
        const { status, calls, timers } = setup();
        status.next(st({ heardInMs: 24000 }));
        expect(calls).toEqual([]);
        timers[0].fire();
        expect(calls).toEqual(['pause', 'held']);
    });

    it('the timer does nothing once the model is in or the guard ended', async () => {
        const { status, calls, timers } = setup();
        status.next(st({ heardInMs: 24000 }));
        status.next(st({ heardInMs: 20000, state: 'warming' }));
        expect(timers[0].cancelled).toBe(true);
        timers[0].fire();
        expect(calls).toEqual([]);
    });

    it('the buffer nearly drained (under 1.5 s) while the model still loads: pauses, says so, holds the cap', async () => {
        const { status, calls, said, timers } = setup();
        status.next(st({ heardInMs: 1400 }));
        expect(calls).toEqual(['pause', 'held']);
        expect(said).toHaveLength(1);
        expect(said[0]).toMatch(/paused/);
        expect(said[0]).toMatch(/HTDemucs/);
        expect(timers.map(t => t.ms)).toEqual([24000 - StartupGuardLeadMs, StartupGuardCapMs]);
        expect(timers[0].cancelled).toBe(true);
    });

    it('the model in (warming) before that: ends, never pauses', async () => {
        const { status, calls, flush, ended } = setup();
        status.next(st({ heardInMs: 5000, state: 'warming' }));
        status.next(st({ heardInMs: 800, state: 'warming' }));
        await flush();
        expect(ended()).toBe('model');
        expect(calls).toEqual([]);
    });

    it('a model that failed before that: ends, never pauses (the Retry badge stays)', async () => {
        const { status, calls, flush, ended } = setup();
        status.next(st({ heardInMs: 5000, state: 'error' }));
        await flush();
        expect(ended()).toBe('model');
        expect(calls).toEqual([]);
    });

    it('a model that is off: ends', async () => {
        const { flush, ended } = setup(st({ state: 'off' }));
        await flush();
        expect(ended()).toBe('model');
    });

    it('the music already heard (the buffer ran out with the model loading): too late to pause, ends', async () => {
        const { status, calls, flush, ended } = setup();
        status.next(st({ heardInMs: 2000 }));
        status.next(st({ heardInMs: 0 }));
        status.next(st({ heardInMs: 1000 }));
        await flush();
        expect(ended()).toBe('heard');
        expect(calls).toEqual([]);
    });

    it('the first status of a play (heardInMs still 0 before the first tick) is not "heard"', async () => {
        const { status, calls, ended, flush } = setup(st({ heardInMs: 0 }));
        status.next(st({ heardInMs: 24000 }));
        status.next(st({ heardInMs: 1400 }));
        await flush();
        expect(ended()).toBeUndefined();
        expect(calls).toEqual(['pause', 'held']);
    });

    describe('while paused by the guard', () => {
        function paused() {
            const h = setup();
            h.status.next(st({ heardInMs: 1400 }));
            h.status.next(st({ heardInMs: 0, playing: false }));
            h.calls.length = 0;
            h.said.length = 0;
            return Object.assign(h, { cap: () => h.timers.find(t => t.ms === StartupGuardCapMs)! });
        }

        it('stays paused while the model loads', async () => {
            const { status, calls, flush } = paused();
            status.next(st({ heardInMs: 0, playing: false }));
            await flush();
            expect(calls).toEqual([]);
        });

        it('the model made (warming) is not enough: the first run has to land with the audio kept, or the stems still start late', async () => {
            const { status, calls, flush } = paused();
            status.next(st({ heardInMs: 0, playing: false, state: 'warming' }));
            await flush();
            expect(calls).toEqual([]);
        });

        it('resumes once the model separates (running), and says so', async () => {
            const { status, calls, said, cap, flush, ended } = paused();
            status.next(st({ heardInMs: 0, playing: false, state: 'warming' }));
            status.next(st({ heardInMs: 0, playing: false, state: 'running' }));
            await flush();
            expect(calls).toEqual(['resume', 'released']);
            expect(ended()).toBe('resumed');
            expect(said).toEqual(['The HTDemucs model is separating: the song resumes with its stems.']);
            expect(cap().cancelled).toBe(true);
        });

        it('warming for more than 15 s (no run lands): resumes anyway, saying so', async () => {
            const { status, calls, said, timers, flush } = paused();
            status.next(st({ heardInMs: 0, playing: false, state: 'warming' }));
            const warm = timers.find(t => t.ms === StartupGuardWarmMs)!;
            expect(warm).toBeDefined();
            warm.fire();
            await flush();
            expect(calls).toEqual(['resume', 'released']);
            expect(said[0]).toMatch(/15 s/);
        });

        it('resumes at once on an error or Off (the stems come from the bands, the music goes on), saying it failed', async () => {
            for (const state of ['error', 'off'] as const) {
                const { status, calls, said, flush } = paused();
                status.next(st({ heardInMs: 0, playing: false, state }));
                await flush();
                expect(calls).toEqual(['resume', 'released']);
                expect(said).toEqual(['The HTDemucs model did not load: the song resumes without it.']);
            }
        });

        it('resumes at the cap, and says how long', async () => {
            const { cap, said, calls, flush, ended, setLabel } = paused();
            setLabel('Other');
            cap().fire();
            await flush();
            expect(calls).toEqual(['resume', 'released']);
            expect(ended()).toBe('cap');
            expect(said[said.length - 1]).toBe('The Other model is still loading after 10 minutes: the song resumes without it.');
        });

        it('Play pressed by the user: the guard lets go (no second resume), cap cancelled', async () => {
            const { status, calls, cap, flush, ended } = paused();
            status.next(st({ heardInMs: 24000, playing: true }));
            await flush();
            expect(calls).toEqual(['released']);
            expect(ended()).toBe('user');
            expect(cap().cancelled).toBe(true);
            status.next(st({ heardInMs: 800, playing: true }));
            expect(calls).toEqual(['released']);
        });

        it('at most once: after the resume a low buffer with the model loading does not pause again', async () => {
            const { status, calls, flush } = paused();
            status.next(st({ heardInMs: 0, playing: false, state: 'running' }));
            await flush();
            calls.length = 0;
            status.next(st({ heardInMs: 800, state: 'loading' }));
            expect(calls).toEqual([]);
        });

        it('the user paused it meanwhile (userPaused): not resumed over the pause', async () => {
            let up = false;
            const h = setup(st(), { userPaused: () => up });
            h.status.next(st({ heardInMs: 1400 }));
            h.status.next(st({ heardInMs: 0, playing: false }));
            h.calls.length = 0;
            up = true;
            h.status.next(st({ heardInMs: 0, playing: false, state: 'running' }));
            await h.flush();
            expect(h.calls).toEqual(['released']);
            expect(h.ended()).toBe('user');
        });

        it('resume refused by the browser: told, not thrown', async () => {
            const h = setup(st(), { resumeRejects: true });
            h.status.next(st({ heardInMs: 1400 }));
            h.status.next(st({ heardInMs: 0, playing: false }));
            h.status.next(st({ heardInMs: 0, playing: false, state: 'running' }));
            await h.flush();
            expect(h.calls).toEqual(['pause', 'held', 'resume', 'released', 'blocked']);
        });
    });

    it('a status of the moment before the pause settled (playing still true) is not the user\'s Play', async () => {
        const { status, calls, flush, ended } = setup();
        status.next(st({ heardInMs: 1400 }));
        status.next(st({ heardInMs: 1300, playing: true }));
        await flush();
        expect(ended()).toBeUndefined();
        expect(calls).toEqual(['pause', 'held']);
    });

    it('never when the user paused it (userPaused at the time)', async () => {
        const { status, calls, flush, ended } = setup(st(), { userPaused: () => true });
        status.next(st({ heardInMs: 1400 }));
        await flush();
        expect(ended()).toBe('user');
        expect(calls).toEqual([]);
    });

    it('never after the user paused it before (playing went false on its own), even if they play again', async () => {
        const { status, calls, flush, ended } = setup();
        status.next(st({ heardInMs: 20000 }));
        status.next(st({ heardInMs: 0, playing: false }));
        status.next(st({ heardInMs: 800, playing: true }));
        await flush();
        expect(ended()).toBe('user');
        expect(calls).toEqual([]);
    });

    it('another source loaded: not this song\'s guard any more', async () => {
        const { status, calls, flush, ended } = setup();
        status.next(st({ heardInMs: 800, sourceLabel: 'other song' }));
        await flush();
        expect(ended()).toBe('source');
        expect(calls).toEqual([]);
    });

    it('cancel (the app disposed) lets go of the status and the timer, and releases a hold', async () => {
        const h = setup();
        h.status.next(st({ heardInMs: 1400 }));
        h.calls.length = 0;
        h.guard.cancel();
        await h.flush();
        expect(h.ended()).toBe('cancelled');
        expect(h.status.observed).toBe(false);
        expect(h.timers.every(t => t.cancelled)).toBe(true);
        expect(h.calls).toEqual(['released']);
    });
});
