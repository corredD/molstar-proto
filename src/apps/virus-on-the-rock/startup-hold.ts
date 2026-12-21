/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The startup's hold before the song plays (Ludo, 2026-12-20): on a first visit the stem model downloads (HTDemucs,
 * 126 MB) and a song started at once is heard long before the stems are ready, so the startup waits while the model
 * loads. Only `loading`: the separator turns `running` only once audio plays, so waiting for it would never end.
 */

import { type Observable, Subscription } from 'rxjs';
import type { StemSeparatorStatus } from '../../mol-plugin-state/manager/audio-stems/stem-separator';

/** the hold ends by itself after this, whatever the download */
export const StartupHoldCapMs = 10 * 60 * 1000;

/** the audio manager's status as the hold reads it (passed as it is: nothing made per emission) */
export type StartupHoldStatus = { stemStatus: Pick<StemSeparatorStatus, 'state'>, playing: boolean };

export type StartupHoldPorts = {
    /** the separator's state and whether the song plays (Play pressed during the hold), the current value first */
    status: Observable<StartupHoldStatus>,
    /** the stem model's label now (the cap's message reads it when it fires) */
    label(): string,
    /** a line for the log: the app puts it in the plugin log and the console (this app hides the log panel) */
    say(message: string): void,
    /** calls `fire` after `ms`; returns its cancel */
    setTimer(ms: number, fire: () => void): () => void,
};

/**
 * How the hold ended: `ready` (the model is in, failed or off: play the song), `cap` (too long: play it), `played`
 * (the song was started meanwhile: do not start it again), `cancelled` (the app went away: nothing to play)
 */
export type StartupHoldEnd = 'ready' | 'cap' | 'played' | 'cancelled';

export function holdForStemModel(ports: StartupHoldPorts): { result: Promise<StartupHoldEnd>, cancel(): void } {
    let resolve!: (end: StartupHoldEnd) => void;
    const result = new Promise<StartupHoldEnd>(r => { resolve = r; });
    // closed at the end: a subscription added after (the hold ended on the current value) is let go at once
    const sub = new Subscription();
    let ended = false;
    const end = (how: StartupHoldEnd) => {
        if (ended) return;
        ended = true;
        cancelTimer();
        sub.unsubscribe();
        resolve(how);
    };
    const cancelTimer = ports.setTimer(StartupHoldCapMs, () => {
        if (ended) return;
        ports.say(`The ${ports.label()} model is still loading after ${StartupHoldCapMs / 60000} minutes: the song starts without it.`);
        end('cap');
    });
    sub.add(ports.status.subscribe(s => {
        if (s.playing) end('played');
        else if (s.stemStatus.state !== 'loading') end('ready');
    }));
    if (!ended) ports.say(`The song waits for the ${ports.label()} model to load (a download on a first visit). Play starts it now.`);
    return { result, cancel: () => end('cancelled') };
}

export type PlayAfterHoldPorts = {
    /** the loaded source's label now (undefined: none) */
    source(): string | undefined,
    /** the hold; true: play the song now */
    hold(): Promise<boolean>,
    play(): Promise<unknown>,
    /** play() was refused (the browser's autoplay rule) */
    blocked(): void,
};

/**
 * Holds, then plays the song that was loaded before the hold. Another source loaded meanwhile (a shared link, a song
 * pick) is not played over: the hold's end means nothing for it
 */
export async function playAfterHold(ports: PlayAfterHoldPorts): Promise<void> {
    const before = ports.source();
    if (!await ports.hold()) return;
    if (ports.source() !== before) return;
    try {
        await ports.play();
    } catch {
        ports.blocked();
    }
}
