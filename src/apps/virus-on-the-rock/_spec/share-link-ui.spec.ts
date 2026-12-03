/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { copyShareLink, saveToGallery } from '../ui/share-copy';
import { listSaved } from '../gallery/store';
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

describe('saveToGallery (the Share popover\'s Save to gallery)', () => {
    const mem = () => { const d = new Map<string, string>(); return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => { d.set(k, v); }, removeItem: (k: string) => { d.delete(k); } }; };

    it('stores the fragment of the shared link, not its origin, under the preset\'s label', () => {
        const storage = mem();
        expect(saveToGallery(storage, 'https://example.org/build/virus-on-the-rock/index.html?debug#p=abc_-', 'Heartbeat', 'heartbeat')).toBe(true);
        expect(listSaved(storage)).toEqual([expect.objectContaining({ name: 'Heartbeat', preset: 'heartbeat', fragment: '#p=abc_-' })]);
    });

    it('a link with no share fragment, or a storage that refuses, saves nothing and says so', () => {
        const storage = mem();
        expect(saveToGallery(storage, 'https://example.org/index.html', 'x', 'lpump')).toBe(false);
        expect(saveToGallery({ getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { } }, 'https://e/#p=abc', 'x', 'lpump')).toBe(false);
        expect(listSaved(storage)).toEqual([]);
    });
});
