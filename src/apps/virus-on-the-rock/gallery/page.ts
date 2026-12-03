/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The gallery page (lane preset-gallery): a card per audio preset with its recorded loop, and "My presets". Plain DOM:
 * the page is a list of links, and React or the plugin would be most of its weight. A card is a link to the app with
 * the preset's `#p=` fragment; the loops play only while visible.
 */

import { AudioReactivePresetDefinitions } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { FeaturedPresetNames } from '../featured-presets';
import { galleryCards, galleryPosterUrl, galleryVideoUrl, type GalleryCard } from './cards';
import { listSaved, removeSaved, type GalleryStorage, type SavedPreset } from './store';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
}

function storage(): GalleryStorage | undefined {
    try {
        return window.localStorage;
    } catch {
        return undefined;
    }
}

/** plays the loops in view, pauses the others: dozens of decoders at once would cost the page its smoothness */
function visibleOnly(): IntersectionObserver | undefined {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    return new IntersectionObserver(entries => {
        for (const e of entries) {
            const v = e.target as HTMLVideoElement;
            if (e.isIntersecting) v.play().catch(() => { /* autoplay refused: the poster stays */ });
            else v.pause();
        }
    }, { rootMargin: '120px' });
}

function cardElement(card: { name: string, label: string, description: string, href: string, video: string, poster: string, featured?: boolean }, observer: IntersectionObserver | undefined, extra?: HTMLElement): HTMLElement {
    const root = el('article', `gal-card${card.featured ? ' is-featured' : ''}`);
    root.dataset.preset = card.name;
    const a = el('a', 'gal-link');
    a.href = card.href;
    a.setAttribute('aria-label', `Open ${card.label}`);
    const video = el('video', 'gal-video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.poster = card.poster;
    video.src = card.video;
    // a missing recording: the poster (or nothing) stays, and the card still opens the preset
    video.addEventListener('error', () => video.removeAttribute('src'));
    a.append(video, el('h2', 'gal-title', card.label), el('p', 'gal-desc', card.description));
    root.append(a);
    if (extra) root.append(extra);
    observer?.observe(video);
    return root;
}

let observer: IntersectionObserver | undefined;

/** the page built off to the side, then swapped in: no empty page between a delete and the new list */
async function render(root: HTMLElement) {
    const cards = await galleryCards(AudioReactivePresetDefinitions, FeaturedPresetNames);
    observer?.disconnect();
    observer = visibleOnly();
    const page = document.createDocumentFragment();

    const header = el('header', 'gal-header');
    const back = el('a', 'gal-back', 'Back to the app');
    back.href = 'index.html';
    header.append(el('h1', undefined, 'Presets'), el('p', 'gal-sub', 'A few seconds of each preset on 2TBV, to the same clip. Click one: the app opens on it.'), back);
    page.append(header);

    const mine = el('section', 'gal-section');
    mine.append(el('h2', 'gal-h', 'My presets'));
    const mineGrid = el('div', 'gal-grid');
    const saved = listSaved(storage());
    for (const s of saved) mineGrid.append(savedCard(s, observer, root));
    if (!saved.length) mine.append(el('p', 'gal-empty', 'None yet. In the app, press Share, then Save to gallery.'));
    mine.append(mineGrid);
    page.append(mine);

    for (const [title, group] of [['Featured', cards.filter(c => c.featured)], ['All presets', cards.filter(c => !c.featured)]] as const) {
        if (!group.length) continue;
        const section = el('section', 'gal-section');
        section.append(el('h2', 'gal-h', title));
        const grid = el('div', 'gal-grid');
        for (const card of group) grid.append(cardElement(card, observer));
        section.append(grid);
        page.append(section);
    }
    root.replaceChildren(page);
}

function savedCard(s: SavedPreset, observer: IntersectionObserver | undefined, root: HTMLElement): HTMLElement {
    const del = el('button', 'gal-delete', 'Delete');
    del.type = 'button';
    del.title = `Remove ${s.name} from this browser's list`;
    del.addEventListener('click', () => { removeSaved(storage(), s.id); void render(root); });
    // the saved card plays the loop of its base preset
    const card: GalleryCard = {
        name: s.preset, label: s.name,
        description: `${AudioReactivePresetDefinitions.find(d => d.name === s.preset)?.label ?? s.preset}, as saved.`,
        featured: false, fragment: s.fragment, href: `index.html${s.fragment}`,
        video: galleryVideoUrl(s.preset), poster: galleryPosterUrl(s.preset), recorded: true,
    };
    return cardElement(card, observer, del);
}

export async function mountGallery(root: HTMLElement) {
    await render(root);
}
