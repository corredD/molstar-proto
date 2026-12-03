/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The gallery's cards (lane preset-gallery): one per audio preset, the featured ones first. Pure; no DOM and nothing
 * of the plugin (share-codec.ts is the link's wire format alone), so the page's bundle stays small.
 */

import type { AudioReactivePresetDefinition, AudioReactivePresetName } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { encodeSharePayload, ShareVersion } from '../share-codec';

/** the scene every loop is recorded on (2TBV, Blob) and every card's link opens: the click shows what the loop showed */
export const GalleryStructure = { pdb: '2tbv' };

/** presets that have no recording yet: their card shows the poster alone. Empty when every preset is recorded */
export const GalleryNotRecorded: readonly AudioReactivePresetName[] = [];

/** where the page finds a preset's loop and still, beside `gallery.html` (copied from `gallery/recordings/`) */
export const galleryVideoUrl = (name: string) => `gallery/${name}.webm`;
export const galleryPosterUrl = (name: string) => `gallery/${name}.jpg`;

export type GalleryCard = {
    name: AudioReactivePresetName,
    label: string,
    description: string,
    featured: boolean,
    /** the `#p=` fragment of the preset on its recorded scene */
    fragment: string,
    /** the app's page with the fragment: opening it applies the preset */
    href: string,
    video: string,
    poster: string,
    recorded: boolean,
};

/** the first sentence: up to the first full stop that ends a word (a `.` in `0.5` or `e.g.` does not) */
export function firstSentence(text: string): string {
    const m = /^.*?[.!?](?=\s|$)/s.exec(text.trim());
    return (m ? m[0] : text).trim();
}

/** the link of a preset on the recorded scene: the baseline of the preset, nothing else differs from a fresh boot */
export function presetFragment(name: AudioReactivePresetName): Promise<string> {
    return encodeSharePayload({ v: ShareVersion, preset: name, structure: GalleryStructure });
}

/** every preset a card, the featured ones first in their order, then the rest in the registry's */
export async function galleryCards(defs: readonly AudioReactivePresetDefinition[], featured: readonly AudioReactivePresetName[]): Promise<GalleryCard[]> {
    const byName = new Map(defs.map(d => [d.name, d]));
    const order = [
        ...featured.filter(n => byName.has(n)),
        ...defs.map(d => d.name).filter(n => !featured.includes(n)),
    ];
    return Promise.all(order.map(async name => {
        const def = byName.get(name)!;
        const fragment = await presetFragment(name);
        return {
            name, label: def.label, description: firstSentence(def.description), featured: featured.includes(name),
            fragment, href: `index.html${fragment}`,
            video: galleryVideoUrl(name), poster: galleryPosterUrl(name), recorded: !GalleryNotRecorded.includes(name),
        };
    }));
}
