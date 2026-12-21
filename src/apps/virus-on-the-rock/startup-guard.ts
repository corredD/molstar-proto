/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The late guard of the startup song (Ludo, 2026-12-20: "can we do the 25 sec caching while downloading the model?").
 * The song starts at once and the 25 s delay line fills while the stem model downloads (the separator keeps the audio
 * it is given before the model arrives), so a first visit waits max(25 s, download), not their sum. The guard keeps that
 * promise on a slow connection: if the model still loads when the buffer is nearly drained and the music has not been
 * heard yet, it pauses the song (a pause freezes the delay line, the buffered audio is kept) and resumes it once the model
 * separates (its first run lands on the audio kept while paused), failed, or at the cap. Only `loading` counts as still coming before the pause; after it the guard waits for `running`, which the worker reaches on the kept backlog even while paused.
 */

import { type Observable, Subscription } from 'rxjs';
import type { StemSeparatorStatus } from '../../mol-plugin-state/manager/audio-stems/stem-separator';

/** the pause ends by itself after this, whatever the download */
export const StartupGuardCapMs = 10 * 60 * 1000;

/** once the model is made (`warming`), the guard waits this long for its first run to land, then resumes anyway */
export const StartupGuardWarmMs = 15000;

/** the buffer is nearly drained when the music is heard in less than this */
export const StartupGuardLeadMs = 1500;

/** the audio manager's status as the guard reads it (passed as it is: nothing made per emission) */
export type StartupGuardStatus = { stemStatus: Pick<StemSeparatorStatus, 'state'>, playing: boolean, heardInMs: number, sourceLabel?: string };

export type StartupGuardPorts = {
    /** the audio manager's status, the current value first */
    status: Observable<StartupGuardStatus>,
    /** the stem model's label now (the cap's message reads it when it fires) */
    label(): string,
    /** a line for the log: the app puts it in the plugin log and the console (this app hides the log panel) */
    say(message: string): void,
    /** calls `fire` after `ms`; returns its cancel */
    setTimer(ms: number, fire: () => void): () => void,
    /** the user paused the song (the app's own flag) */
    userPaused(): boolean,
    /** pauses the song without marking it the user's pause */
    pause(): void,
    resume(): Promise<unknown>,
    /** the guard holds the song (true) or let go (false): the play button's title says why it waits */
    held(on: boolean): void,
    /** resume() was refused (the browser's autoplay rule) */
    blocked(): void,
};

/**
 * How the guard ended: `model` (the model is in, failed or off before it was needed), `heard` (the music started before
 * the model: too late to pause), `resumed` (paused, then the model came), `cap`, `user` (the user paused or pressed Play:
 * theirs from then on), `source` (another song loaded), `cancelled` (the app went away)
 */
export type StartupGuardEnd = 'model' | 'heard' | 'resumed' | 'cap' | 'user' | 'source' | 'cancelled';

export function guardStemFill(ports: StartupGuardPorts): { ended: Promise<StartupGuardEnd>, cancel(): void } {
    let resolve!: (end: StartupGuardEnd) => void;
    const ended = new Promise<StartupGuardEnd>(r => { resolve = r; });
    // closed at the end: a subscription added after (the guard ended on the current value) is let go at once
    const sub = new Subscription();
    let over = false, held = false;
    const cancels: (() => void)[] = [];
    /** the song was seen playing, the buffer still filling (a 0 before is the first status, not the music heard) */
    let playedBefore = false, priming = false, lateTimerSet = false, warmTimerSet = false;
    let cancelLate: (() => void) | undefined;
    let label: string | undefined, labelSet = false;
    /** the status after our pause was seen (the one right at the pause may still read playing) */
    let pausedSeen = false;
    /** the last state read: a timer acts on it */
    let state: StemSeparatorStatus['state'] = 'loading';
    const end = (how: StartupGuardEnd) => {
        if (over) return;
        over = true;
        for (const c of cancels) c();
        sub.unsubscribe();
        if (held) { held = false; ports.held(false); }
        resolve(how);
    };
    const resume = (how: 'resumed' | 'cap' | 'warm', message?: string) => {
        if (over) return;
        // the user paused while we held: theirs
        if (ports.userPaused()) { end('user'); return; }
        if (message) ports.say(message);
        // resumed before the hold is let go: the play button does not pulse in between
        const resumed = ports.resume();
        end(how === 'cap' || how === 'warm' ? 'cap' : 'resumed');
        resumed.catch(() => ports.blocked());
    };
    const pause = () => {
        if (ports.userPaused()) { end('user'); return; }
        held = true;
        cancelLate?.();
        ports.pause();
        ports.held(true);
        ports.say(`The ${ports.label()} model is still loading and the music is about to be heard: the song is paused until it is in, so the stems start with the music.`);
        cancels.push(ports.setTimer(StartupGuardCapMs, () => {
            resume('cap', `The ${ports.label()} model is still loading after ${StartupGuardCapMs / 60000} minutes: the song resumes without it.`);
        }));
    };
    sub.add(ports.status.subscribe(s => {
        if (over) return;
        state = s.stemStatus.state;
        if (!labelSet) {
            label = s.sourceLabel;
            labelSet = true;
        } else if (s.sourceLabel !== label) {
            end('source');
            return;
        }
        const loading = state === 'loading';
        if (held) {
            if (state === 'running') resume('resumed', `The ${ports.label()} model is separating: the song resumes with its stems.`);
            else if (state === 'error' || state === 'off') resume('resumed', `The ${ports.label()} model did not load: the song resumes without it.`);
            else if (state === 'warming') {
                // the model is made; its first run lands on the audio kept while paused
                if (!warmTimerSet) {
                    warmTimerSet = true;
                    cancels.push(ports.setTimer(StartupGuardWarmMs, () => resume('warm', `The ${ports.label()} model is ready but its first run took over ${StartupGuardWarmMs / 1000} s: the song resumes.`)));
                }
            }
            if (over) return;
            if (!s.playing) pausedSeen = true;
            else if (pausedSeen) end('user');
            return;
        }
        if (!loading) { end('model'); return; }
        if (!s.playing) {
            // paused before the guard did it: the user's, whatever follows
            if (playedBefore) end('user');
            return;
        }
        playedBefore = true;
        if (s.heardInMs > 0) priming = true;
        else if (priming) { end('heard'); return; }
        // a hidden tab or a stalled frame sends no status for a while, and the music goes on: a timer for the moment the
        // buffer will be nearly drained
        if (s.heardInMs > 0 && !lateTimerSet) {
            lateTimerSet = true;
            cancelLate = ports.setTimer(Math.max(0, s.heardInMs - StartupGuardLeadMs), () => {
                if (!over && !held && state === 'loading') pause();
            });
            cancels.push(cancelLate);
        }
        if (s.heardInMs > 0 && s.heardInMs < StartupGuardLeadMs) pause();
    }));
    return { ended, cancel: () => end('cancelled') };
}
