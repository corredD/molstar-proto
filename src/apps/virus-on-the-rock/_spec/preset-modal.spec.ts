/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as fs from 'fs';
import * as path from 'path';
import { AudioReactivePresetDefinitions } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { FeaturedPresetNames } from '../catalog';
import { galleryCards, modalSections } from '../gallery/cards';
import type { SavedPreset } from '../gallery/store';
import { pickGuard } from '../ui/preset-pick';

const label = (name: string) => AudioReactivePresetDefinitions.find(d => d.name === name)?.label ?? name;

describe('the Presets modal', () => {
    it('lists Featured, then My presets, then All presets; an empty section is left out', async () => {
        const cards = await galleryCards(AudioReactivePresetDefinitions, FeaturedPresetNames);
        const saved: SavedPreset[] = [{ id: 'a', name: 'Mine', preset: 'lpump', fragment: '#p=abc' }];
        const sections = modalSections(cards, saved, label);
        expect(sections.map(s => s.title)).toEqual(['Featured', 'My presets', 'All presets']);
        expect(sections[0].cards.map(c => c.name)).toEqual(FeaturedPresetNames.filter(n => AudioReactivePresetDefinitions.some(d => d.name === n)));
        expect(sections[1].cards).toEqual([expect.objectContaining({ label: 'Mine', name: 'lpump', fragment: '#p=abc', video: 'gallery/lpump.webm', description: `${label('lpump')}, as saved.` })]);
        expect(sections[2].cards.every(c => !c.featured)).toBe(true);
        expect(sections.flatMap(s => s.cards).length).toBe(cards.length + 1);
        expect(modalSections(cards, [], label).map(s => s.title)).toEqual(['Featured', 'All presets']);
    });

    it('a card carries the fragment the apply reads, with no navigation', async () => {
        const [card] = await galleryCards(AudioReactivePresetDefinitions, FeaturedPresetNames);
        expect(card.fragment.startsWith('#p=')).toBe(true);
    });

    it('the HUD\'s Presets chip is a button that opens the modal, not a link to gallery.html', () => {
        const hud = fs.readFileSync(path.join(__dirname, '../ui/perform-hud.tsx'), 'utf8');
        expect(hud).toMatch(/<button[^\n]*aria-haspopup='dialog'[^\n]*>Presets<\/button>/);
        expect(hud).not.toMatch(/<a [^>]*gallery\.html/);
    });
});

describe('the Presets modal, review fixes', () => {
    it('renders through a portal to document.body: the HUD\'s transformed, z-18 box would clip and cover it', () => {
        const src = fs.readFileSync(path.join(__dirname, '../ui/preset-modal.tsx'), 'utf8');
        expect(src).toMatch(/createPortal\([\s\S]*document\.body\)/);
    });

    it('opening the modal closes the drawer and the pops under it', () => {
        const hud = fs.readFileSync(path.join(__dirname, '../ui/perform-hud.tsx'), 'utf8');
        expect(hud).toMatch(/onClick=\{\(\) => \{ setDrawerOpen\(false\); setAudioOpen\(false\); setVirusOpen\(false\); setPresetsOpen\(true\); \}\}/);
    });

    it('a pick in flight ignores a close request and a second pick, then closes once', async () => {
        const g = pickGuard();
        let done!: () => void;
        const run = jest.fn(() => new Promise<void>(r => { done = r; }));
        const close = jest.fn();
        const first = g.pick(run, close);
        void g.pick(run, close);
        g.request(close);
        expect(run).toHaveBeenCalledTimes(1);
        expect(close).not.toHaveBeenCalled();
        done();
        await first;
        expect(close).toHaveBeenCalledTimes(1);
        g.request(close);
        expect(close).toHaveBeenCalledTimes(2);
    });

    it('a failing pick still closes', async () => {
        const close = jest.fn();
        await expect(pickGuard().pick(async () => { throw new Error('x'); }, close)).rejects.toThrow('x');
        expect(close).toHaveBeenCalledTimes(1);
    });

    it('motion-registry.md no longer calls the chip a link', () => {
        expect(fs.readFileSync(path.join(__dirname, 'motion-registry.md'), 'utf8')).not.toMatch(/Presets chip; its card link opens it/);
    });
});
