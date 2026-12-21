/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { BehaviorSubject } from 'rxjs';
import { holdForStemModel, playAfterHold, StartupHoldCapMs, type StartupHoldStatus } from '../startup-hold';

/** the status port and a timer port the test fires by hand */
function setup(initial: StartupHoldStatus) {
    let label = 'HTDemucs';
    const said: string[] = [];
    const status = new BehaviorSubject<StartupHoldStatus>(initial);
    const timers: { ms: number, fire: () => void, cancelled: boolean }[] = [];
    const hold = holdForStemModel({
        status,
        label: () => label,
        say: m => said.push(m),
        setTimer: (ms, fire) => {
            const t = { ms, fire, cancelled: false };
            timers.push(t);
            return () => { t.cancelled = true; };
        },
    });
    let ended: string | undefined;
    void hold.result.then(r => { ended = r; });
    const flush = () => new Promise(r => setTimeout(r, 0));
    return { status, timers, hold, flush, said, setLabel: (l: string) => { label = l; }, ended: () => ended };
}

const loading: StartupHoldStatus = { stemStatus: { state: 'loading' }, playing: false };

describe('the startup hold (Ludo, 2026-12-20: the song waits for the stem model on a first visit)', () => {
    it('holds while the model loads, and ends once it is in (warming), ready to play', async () => {
        const { status, flush, ended } = setup(loading);
        await flush();
        expect(ended()).toBeUndefined();
        status.next({ ...loading });
        await flush();
        expect(ended()).toBeUndefined();
        status.next({ stemStatus: { state: 'warming' }, playing: false });
        await flush();
        expect(ended()).toBe('ready');
    });

    for (const stemState of ['running', 'error', 'off'] as const) {
        it(`does not hold for a model that is ${stemState}: the song plays at once`, async () => {
            const { flush, ended } = setup({ stemStatus: { state: stemState }, playing: false });
            await flush();
            expect(ended()).toBe('ready');
        });
    }

    it('a download that fails ends the hold at once (the Retry badge stays)', async () => {
        const { status, flush, ended } = setup(loading);
        status.next({ stemStatus: { state: 'error' }, playing: false });
        await flush();
        expect(ended()).toBe('ready');
    });

    it('ends by itself at the cap (10 minutes)', async () => {
        const { timers, flush, ended } = setup(loading);
        expect(timers.map(t => t.ms)).toEqual([StartupHoldCapMs]);
        expect(StartupHoldCapMs).toBe(10 * 60 * 1000);
        timers[0].fire();
        await flush();
        expect(ended()).toBe('cap');
    });

    it('Play pressed during the hold: the song plays at once and the hold ends without playing it again', async () => {
        const { status, flush, ended } = setup(loading);
        status.next({ stemStatus: { state: 'loading' }, playing: true });
        await flush();
        expect(ended()).toBe('played');
        // Play then Pause during the hold: the model coming in later does not start the song over the pause
        status.next({ stemStatus: { state: 'loading' }, playing: false });
        status.next({ stemStatus: { state: 'warming' }, playing: false });
        await flush();
        expect(ended()).toBe('played');
    });

    it('ends once: the timer is cancelled and the status no longer read', async () => {
        const { status, timers, flush, ended } = setup(loading);
        status.next({ stemStatus: { state: 'warming' }, playing: false });
        await flush();
        expect(timers[0].cancelled).toBe(true);
        expect(status.observed).toBe(false);
        timers[0].fire();
        await flush();
        expect(ended()).toBe('ready');
    });

    it('cancel (the app disposed) ends it without playing, and lets go of the status and the timer', async () => {
        const { status, timers, hold, flush, ended } = setup(loading);
        hold.cancel();
        await flush();
        expect(ended()).toBe('cancelled');
        expect(status.observed).toBe(false);
        expect(timers[0].cancelled).toBe(true);
    });
});

describe('what the hold says (the plugin log and the console: the log panel is hidden in this app)', () => {
    it('says at the start that the song waits for the model', async () => {
        const { said } = setup(loading);
        expect(said).toEqual(['The song waits for the HTDemucs model to load (a download on a first visit). Play starts it now.']);
    });

    it('says nothing more when the model comes in', async () => {
        const { status, flush, said } = setup(loading);
        status.next({ stemStatus: { state: 'warming' }, playing: false });
        await flush();
        expect(said).toHaveLength(1);
    });

    it('at the cap says how long, with the model label read when it fires (the model may have changed since the start)', async () => {
        const { timers, flush, said, setLabel } = setup(loading);
        setLabel('Other');
        timers[0].fire();
        await flush();
        expect(said).toHaveLength(2);
        expect(said[1]).toBe('The Other model is still loading after 10 minutes: the song starts without it.');
    });
});

describe('playing the loaded song after the hold', () => {
    function run(opts: { before: string, after: string, held: boolean, playRejects?: boolean }) {
        let label = opts.before;
        const calls: string[] = [];
        const done = playAfterHold({
            source: () => label,
            hold: async () => { label = opts.after; return opts.held; },
            play: async () => { calls.push('play'); if (opts.playRejects) throw new Error('NotAllowedError'); },
            blocked: () => calls.push('blocked'),
        }).then(() => calls);
        return done;
    }

    it('plays the song that was loaded before the hold', async () => {
        expect(await run({ before: 'a', after: 'a', held: true })).toEqual(['play']);
    });

    it('a different source loaded during the hold (a shared link, a song pick): it is not played over it', async () => {
        expect(await run({ before: 'a', after: 'b', held: true })).toEqual([]);
    });

    it('the hold said not to play (played already, or cancelled): not played', async () => {
        expect(await run({ before: 'a', after: 'a', held: false })).toEqual([]);
    });

    it('autoplay blocked: told, not thrown', async () => {
        expect(await run({ before: 'a', after: 'a', held: true, playRejects: true })).toEqual(['play', 'blocked']);
    });
});
