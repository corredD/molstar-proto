/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { PluginCommands } from '../../../mol-plugin/commands';
import type { AudioReactivePresetName } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import type { VirusOnTheRockApp } from '../app';
import { saveFragment, type GalleryStorage } from '../gallery/store';

export type ShareResult = { url: string, notes: string[], copied: boolean };

/** Builds the link and copies it; the caller shows the result (a popover), so a refused clipboard still leaves the link to copy by hand */
export async function copyShareLink(app: VirusOnTheRockApp): Promise<ShareResult> {
    const { url, notes } = await app.shareLink();
    let copied = false;
    try {
        await navigator.clipboard.writeText(url);
        copied = true;
    } catch {
        // no clipboard permission, or an insecure page
    }
    if (copied) PluginCommands.Toast.Show(app.viewer.plugin, { title: 'Share', message: 'Link copied', timeoutMs: 3000 });
    return { url, notes, copied };
}

/** Keeps the link's fragment in "My presets" of the gallery page (this browser's storage). False: no share fragment, or the storage refused */
export function saveToGallery(storage: GalleryStorage | undefined, url: string, name: string, preset: AudioReactivePresetName): boolean {
    const hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
    return saveFragment(storage, { name, preset, fragment: hash }).length > 0;
}

/** localStorage, or undefined where the browser refuses it (a private window) */
export function galleryStorage(): Storage | undefined {
    try {
        return window.localStorage;
    } catch {
        return undefined;
    }
}
