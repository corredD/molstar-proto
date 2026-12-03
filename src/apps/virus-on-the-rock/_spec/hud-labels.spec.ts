/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { versionLabel } from '../version-label';
import { playNudge } from '../state';

describe('the version label (bottom right, Ludo 2026-12-03)', () => {
    it('reads the build date and the commit, the Mol* version and build time in the title', () => {
        const t = new Date(2026, 11, 3, 11, 25).getTime();
        expect(versionLabel({ commit: 'd049bca050', timestamp: t, molstar: '5.11.0' })).toEqual({
            text: 'v2026.12.03 · d049bca',
            title: 'Virus on the Rock d049bca, built 2026-12-03 11:25 on Mol* 5.11.0',
        });
    });

    it('a build without a commit (no git) shows the date alone; a dev build says dev', () => {
        const t = new Date(2026, 0, 9, 8, 5).getTime();
        expect(versionLabel({ commit: '', timestamp: t, molstar: '5.11.0' }).text).toBe('v2026.01.09');
        expect(versionLabel({ commit: 'abc1234', timestamp: t, molstar: '(dev build)' }).text).toBe('dev · abc1234');
    });
});

describe('the play nudge (Ludo, 2026-12-03: when autoplay is blocked, show that Play is needed)', () => {
    it('is on while a song is loaded and not playing, unless the user paused it', () => {
        expect(playNudge({ audioLoaded: true, audioPlaying: false, userPaused: false })).toBe(true);
        expect(playNudge({ audioLoaded: true, audioPlaying: true, userPaused: false })).toBe(false);
        expect(playNudge({ audioLoaded: true, audioPlaying: false, userPaused: true })).toBe(false);
        expect(playNudge({ audioLoaded: false, audioPlaying: false, userPaused: false })).toBe(false);
    });
});
