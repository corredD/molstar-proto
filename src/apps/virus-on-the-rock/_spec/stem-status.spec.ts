/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { describeStemStatus, shortStemStatus } from '../ui/cards/stem-status';

describe('stem status line', () => {
    const running = { state: 'running' as const, executionProvider: 'webgpu' as const, loadFactor: 1.27, headroom: 7.4 };

    it('says how much audio the last run lost while the model falls behind, and nothing when it keeps up', () => {
        expect(describeStemStatus({ ...running, lostMs: 1400 }, true)).toContain('behind: 1.4 s lost per run');
        expect(describeStemStatus({ ...running, lostMs: 0 }, true)).not.toContain('lost');
        expect(describeStemStatus(running, true)).not.toContain('lost');
        // a few samples over the window less the hold-back is not a loss worth saying
        expect(describeStemStatus({ ...running, lostMs: 0.4 }, true)).not.toContain('lost');
        // a run that came after its audio was heard says so, with nothing dropped
        expect(describeStemStatus({ ...running, lostMs: 0, lateMs: 2300 }, false)).toContain('came 2.3 s after its audio was heard');
        expect(describeStemStatus({ ...running, lateMs: 0 }, true)).not.toContain('behind');
    });

    it('shortens the same states for the performance HUD', () => {
        expect(shortStemStatus({ state: 'off' })).toBe('Bands');
        expect(shortStemStatus({ state: 'loading' })).toBe('Loading');
        expect(shortStemStatus({ state: 'error' })).toBe('Failed');
        expect(shortStemStatus({ ...running, lostMs: 1400 })).toBe('Behind');
        expect(shortStemStatus({ ...running, lostMs: 0 })).toBe('7.4 s ahead');
        expect(shortStemStatus({ state: 'running' })).toBe('Separating');
    });

    describe('a first visit (Ludo, 2026-12-20: say what it is doing while the model downloads)', () => {
        const total = 125886563, filesTotal = 22;
        const downloading = { model: 'htdemucs' as const, state: 'loading' as const, download: { files: 7, filesTotal, bytes: 42e6, bytesTotal: total, cached: false } };

        it('downloading: the MB so far of the model\'s, once only; the badge the share done', () => {
            expect(describeStemStatus(downloading, false)).toBe('Downloading HTDemucs — 42 of 126 MB (first visit only).');
            expect(shortStemStatus(downloading)).toBe('HTDemucs 33%');
        });

        it('from the browser\'s cache: said briefly, with no share', () => {
            const cached = { ...downloading, download: { ...downloading.download, cached: true } };
            expect(describeStemStatus(cached, false)).toBe('HTDemucs from this browser\'s cache.');
            expect(shortStemStatus(cached)).toBe('From cache');
        });

        it('every file in, the model still starting: no "126 of 126 MB" while it warms up', () => {
            const all = { ...downloading, download: { ...downloading.download, files: filesTotal, bytes: total } };
            expect(describeStemStatus(all, false)).toBe('HTDemucs downloaded: starting the model...');
            expect(shortStemStatus(all)).toBe('Starting');
            const allCached = { ...all, download: { ...all.download, cached: true } };
            expect(describeStemStatus(allCached, false)).toBe('HTDemucs from this browser\'s cache: starting the model...');
        });

        it('before the first file: the worker\'s message (the model alone); error and off as before', () => {
            expect(describeStemStatus({ state: 'loading', model: 'htdemucs', message: 'Loading HTDemucs' }, false)).toBe('Loading HTDemucs');
            expect(shortStemStatus({ state: 'loading', model: 'htdemucs' })).toBe('Loading');
            expect(describeStemStatus({ state: 'error', message: 'Error: HTTP 503' }, false)).toBe('Failed: Error: HTTP 503. The stems come from the bands.');
            expect(describeStemStatus({ state: 'off' }, false)).toBe('Off: the stems come from the frequency bands.');
        });

        it('a size past the stated one never reads more than 100%', () => {
            const over = { ...downloading, download: { ...downloading.download, files: 21, bytes: total + 1e6 } };
            expect(shortStemStatus(over)).toBe('HTDemucs 100%');
        });
    });
});
