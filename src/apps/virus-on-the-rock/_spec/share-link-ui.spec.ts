/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { copyShareLink } from '../ui/share-copy';
import type { VirusOnTheRockApp } from '../app';


const fakeApp = { shareLink: async () => ({ url: 'https://x/#p=abc', notes: ['The structure is a local file: it was not shared.'] }), viewer: { plugin: { commands: { dispatch: jest.fn() } } } } as unknown as VirusOnTheRockApp;

describe('copyShareLink', () => {
    afterEach(() => { delete (globalThis as any).navigator; });

    it('copies the link and returns it with its notes', async () => {
        const writeText = jest.fn(async () => { });
        Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText } }, configurable: true });
        const r = await copyShareLink(fakeApp);
        expect(writeText).toHaveBeenCalledWith('https://x/#p=abc');
        expect(r).toEqual({ url: 'https://x/#p=abc', notes: ['The structure is a local file: it was not shared.'], copied: true });
    });

    it('a refused clipboard still returns the link, not copied', async () => {
        Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async () => { throw new Error('denied'); } } }, configurable: true });
        const r = await copyShareLink(fakeApp);
        expect(r.copied).toBe(false);
        expect(r.url).toBe('https://x/#p=abc');
    });

    it('no clipboard at all still returns the link', async () => {
        Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
        expect((await copyShareLink(fakeApp)).copied).toBe(false);
    });
});
