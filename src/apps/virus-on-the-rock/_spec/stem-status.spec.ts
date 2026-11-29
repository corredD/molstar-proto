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
});
