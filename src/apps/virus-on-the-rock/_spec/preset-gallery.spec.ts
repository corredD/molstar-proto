/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as esbuild from 'esbuild';
import * as fs from 'fs';
import * as path from 'path';
import { AudioReactivePresetDefinitions } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { FeaturedPresetNames } from '../catalog';
import { galleryCards, firstSentence, GalleryNotRecorded, GalleryStructure } from '../gallery/cards';
import { listSaved, MaxSavedPresets, removeSaved, saveFragment, SavedPresetsKey, type GalleryStorage } from '../gallery/store';
import { decodeShareFragment, resolveShareDocument } from '../share-link';

const GalleryDir = path.join(__dirname, '../gallery');

/** a Storage in memory; `broken` makes every call throw (private window, blocked site data) */
function memoryStorage(broken = false): GalleryStorage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    const fail = () => { if (broken) throw new Error('storage blocked'); };
    return {
        data,
        getItem: k => { fail(); return data.has(k) ? data.get(k)! : null; },
        setItem: (k, v) => { fail(); data.set(k, v); },
        removeItem: k => { fail(); data.delete(k); },
    };
}

describe('gallery bundle', () => {
    it('bundles to a small script with no plugin in it: the page is built with esbuild and its inputs and size read', async () => {
        const result = await esbuild.build({
            entryPoints: [path.join(GalleryDir, 'page.ts')], bundle: true, write: false, metafile: true, minify: true, platform: 'browser',
            tsconfig: path.join(__dirname, '../../../../tsconfig.json'), logLevel: 'silent',
        });
        const inputs = Object.keys(result.metafile.inputs);
        const heavy = inputs.filter(f => /share-link|catalog\.ts|\/state\.ts|mol-plugin\/|mol-plugin-ui|manager\/audio-reactive-animation|mol-gl\/|mol-canvas3d|mol-repr|node_modules\/react/.test(f));
        expect(heavy).toEqual([]);
        // 35 KB when built; the plugin is 10 MB. A budget with room, that a chain of imports cannot slip under
        expect(result.outputFiles[0].contents.length).toBeLessThan(200 * 1024);
        expect(fs.readdirSync(GalleryDir)).toEqual(expect.arrayContaining(['cards.ts', 'store.ts', 'page.ts', 'index.ts']));
    });
});

describe('gallery cards', () => {
    it('one card per preset, the featured ones first in their order', async () => {
        const cards = await galleryCards(AudioReactivePresetDefinitions, FeaturedPresetNames);
        expect(cards.map(c => c.name).sort()).toEqual(AudioReactivePresetDefinitions.map(p => p.name).sort());
        expect(cards.slice(0, FeaturedPresetNames.length).map(c => c.name)).toEqual([...FeaturedPresetNames]);
        expect(cards.slice(0, FeaturedPresetNames.length).every(c => c.featured)).toBe(true);
        expect(cards.slice(FeaturedPresetNames.length).some(c => c.featured)).toBe(false);
    });

    it('the label and the first sentence of the description come from the registry', async () => {
        const cards = await galleryCards(AudioReactivePresetDefinitions, FeaturedPresetNames);
        for (const def of AudioReactivePresetDefinitions) {
            const card = cards.find(c => c.name === def.name)!;
            expect(card.label).toBe(def.label);
            expect(card.description).toBe(firstSentence(def.description));
            expect(card.description.length).toBeGreaterThan(0);
        }
        expect(firstSentence('One sentence. Another one.')).toBe('One sentence.');
        expect(firstSentence('No full stop')).toBe('No full stop');
    });

    it('every card link decodes to its preset and opens the scene the loop was recorded on', async () => {
        const cards = await galleryCards(AudioReactivePresetDefinitions, FeaturedPresetNames);
        for (const card of cards) {
            expect(card.fragment.startsWith('#p=')).toBe(true);
            expect(card.href).toBe(`index.html${card.fragment}`);
            const decoded = await decodeShareFragment(card.fragment);
            if (!decoded || !decoded.ok) throw new Error(`card ${card.name} does not decode`);
            const resolved = resolveShareDocument(decoded.doc);
            expect(resolved.preset).toBe(card.name);
            expect(resolved.structure).toEqual(GalleryStructure);
        }
    });

    it('every preset has a recording in gallery/recordings, or is listed as not recorded', () => {
        const files = fs.existsSync(path.join(GalleryDir, 'recordings')) ? fs.readdirSync(path.join(GalleryDir, 'recordings')) : [];
        for (const def of AudioReactivePresetDefinitions) {
            const recorded = files.includes(`${def.name}.webm`) && files.includes(`${def.name}.jpg`);
            if (recorded) {
                // a loop is real (not empty) and within the brief's ~150 KB; its poster is not empty
                const webm = fs.statSync(path.join(GalleryDir, 'recordings', `${def.name}.webm`)).size;
                const jpg = fs.statSync(path.join(GalleryDir, 'recordings', `${def.name}.jpg`)).size;
                expect({ preset: def.name, ok: webm > 1024 && webm <= 150 * 1024 && jpg > 256 }).toEqual({ preset: def.name, ok: true });
            }
            expect({ preset: def.name, recorded: recorded || GalleryNotRecorded.includes(def.name) }).toEqual({ preset: def.name, recorded: true });
        }
        // a name in the list that is also recorded, or that is no preset, is a stale entry
        for (const name of GalleryNotRecorded) {
            expect(AudioReactivePresetDefinitions.some(p => p.name === name)).toBe(true);
            expect(files.includes(`${name}.webm`)).toBe(false);
        }
    });

    it('the registry page names the recordings folder, the script and the list of the unrecorded', () => {
        const page = fs.readFileSync(path.join(__dirname, 'motion-registry.md'), 'utf8');
        for (const word of ['gallery/recordings/', 'scripts/votr-gallery/record-presets.mjs', 'GalleryNotRecorded']) expect(page).toContain(word);
    });
});

describe('My presets', () => {
    it('saves, lists and deletes a preset; the list survives a new reader of the same storage', () => {
        const storage = memoryStorage();
        expect(listSaved(storage)).toEqual([]);
        const a = saveFragment(storage, { name: 'Mine', preset: 'lpump', fragment: '#p=abc' });
        const b = saveFragment(storage, { name: 'Mine', preset: 'heartbeat', fragment: '#p=def' });
        expect(a.length).toBe(1);
        expect(b.map(s => s.fragment)).toEqual(['#p=abc', '#p=def']);
        expect(new Set(b.map(s => s.id)).size).toBe(2);
        expect(listSaved(storage).map(s => s.preset)).toEqual(['lpump', 'heartbeat']);
        const after = removeSaved(storage, b[0].id);
        expect(after.map(s => s.fragment)).toEqual(['#p=def']);
        expect(listSaved(storage).map(s => s.fragment)).toEqual(['#p=def']);
    });

    it('the same fragment saved twice is one card (the name is replaced)', () => {
        const storage = memoryStorage();
        saveFragment(storage, { name: 'One', preset: 'lpump', fragment: '#p=abc' });
        const list = saveFragment(storage, { name: 'Two', preset: 'lpump', fragment: '#p=abc' });
        expect(list.map(s => s.name)).toEqual(['Two']);
    });

    it('storage that throws does not break the page: an empty list, nothing saved', () => {
        const storage = memoryStorage(true);
        expect(listSaved(storage)).toEqual([]);
        expect(saveFragment(storage, { name: 'x', preset: 'lpump', fragment: '#p=abc' })).toEqual([]);
        expect(removeSaved(storage, 'nope')).toEqual([]);
        expect(listSaved(undefined)).toEqual([]);
    });

    it('damaged or foreign storage content is ignored, and only well-formed records are listed', () => {
        const storage = memoryStorage();
        storage.setItem(SavedPresetsKey, '{not json');
        expect(listSaved(storage)).toEqual([]);
        storage.setItem(SavedPresetsKey, JSON.stringify([{ id: 'a', name: 'ok', preset: 'lpump', fragment: '#p=x' }, { id: 1 }, 'x', null, { id: 'b', name: 'n', preset: 'lpump', fragment: 'not a share fragment' }]));
        expect(listSaved(storage).map(s => s.id)).toEqual(['a']);
    });

    it('a list written by someone else is capped on read too', () => {
        const storage = memoryStorage();
        storage.setItem(SavedPresetsKey, JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ id: `i${i}`, name: 'n', preset: 'lpump', fragment: `#p=${i}` }))));
        const list = listSaved(storage);
        expect(list.length).toBe(MaxSavedPresets);
        expect(list[list.length - 1].fragment).toBe('#p=499');
    });

    it('a record whose preset is no preset is ignored (its card would ask for a recording that is not there)', () => {
        const storage = memoryStorage();
        storage.setItem(SavedPresetsKey, JSON.stringify([{ id: 'a', name: 'n', preset: '../../x', fragment: '#p=1' }, { id: 'b', name: 'n', preset: 'lpump', fragment: '#p=2' }]));
        expect(listSaved(storage).map(s => s.id)).toEqual(['b']);
    });

    it('the list is capped, so a loop of saves cannot fill the storage', () => {
        const storage = memoryStorage();
        let list = listSaved(storage);
        for (let i = 0; i < 500; i++) list = saveFragment(storage, { name: `n${i}`, preset: 'lpump', fragment: `#p=${i}` });
        expect(list.length).toBe(MaxSavedPresets);
        expect(list[0].fragment).toBe('#p=400');
        expect(list[list.length - 1].fragment).toBe('#p=499');
    });
});
