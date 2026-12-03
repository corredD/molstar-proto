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
