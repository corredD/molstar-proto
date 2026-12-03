/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * "My presets" (lane preset-gallery): the share fragments the user saved from the app's Share popover, kept in this
 * browser's localStorage. No server. Every call is in try/catch (a private window, blocked site data) and what is read
 * is checked: another page of this origin, or an older build, may have written anything under the key.
 */

import { AudioReactivePresetDefinitions, type AudioReactivePresetName } from '../../../mol-plugin-state/helpers/audio-reactive-presets';

export const SavedPresetsKey = 'votr-gallery-presets';
/** the list is capped: the oldest go first */
export const MaxSavedPresets = 100;
const MaxNameLength = 80;
const MaxFragmentLength = 8192 + 8;

/** the part of `Storage` used, so a test can give one that throws */
export type GalleryStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type SavedPreset = {
    id: string,
    name: string,
    /** the base preset: the card plays its loop */
    preset: AudioReactivePresetName,
    /** the `#p=` fragment, not the origin: a saved link opens on whatever host serves the page */
    fragment: string,
};

function isSaved(x: unknown): x is SavedPreset {
    if (!x || typeof x !== 'object') return false;
    const s = x as Record<string, unknown>;
    return typeof s.id === 'string' && typeof s.name === 'string' && AudioReactivePresetDefinitions.some(d => d.name === s.preset)
        && typeof s.fragment === 'string' && s.fragment.startsWith('#p=') && s.fragment.length <= MaxFragmentLength;
}

export function listSaved(storage: GalleryStorage | undefined): SavedPreset[] {
    try {
        const text = storage?.getItem(SavedPresetsKey);
        if (!text) return [];
        const data: unknown = JSON.parse(text);
        // capped on read too: another page of this origin, or an older build, may have written any number
        return Array.isArray(data) ? data.filter(isSaved).slice(-MaxSavedPresets) : [];
    } catch {
        return [];
    }
}

/** false when the storage refused (full, blocked) */
function write(storage: GalleryStorage, list: SavedPreset[]): boolean {
    try {
        storage.setItem(SavedPresetsKey, JSON.stringify(list));
        return true;
    } catch {
        return false;
    }
}

/** the list after saving: the same fragment saved again keeps one card with the new name. [] when nothing could be stored */
export function saveFragment(storage: GalleryStorage | undefined, item: { name: string, preset: AudioReactivePresetName, fragment: string }): SavedPreset[] {
    if (!storage || !item.fragment.startsWith('#p=') || item.fragment.length > MaxFragmentLength) return [];
    const list = listSaved(storage).filter(s => s.fragment !== item.fragment);
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    list.push({ id, name: item.name.trim().slice(0, MaxNameLength) || item.preset, preset: item.preset, fragment: item.fragment });
    const kept = list.slice(-MaxSavedPresets);
    return write(storage, kept) ? kept : [];
}

export function removeSaved(storage: GalleryStorage | undefined, id: string): SavedPreset[] {
    if (!storage) return [];
    const list = listSaved(storage).filter(s => s.id !== id);
    return write(storage, list) ? list : listSaved(storage);
}
