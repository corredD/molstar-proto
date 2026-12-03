/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The Presets modal (lane preset-modal): the gallery's cards over the app; a click applies the preset in place.
 * Mounted only while open, so the loops are fetched only then (`preload='none'`, played on hover) and gone on close.
 */

import * as React from 'react';
import { AudioReactivePresetDefinitions } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { FeaturedPresetNames } from '../featured-presets';
import { galleryCards, modalSections, type GalleryCard, type ModalSection } from '../gallery/cards';
import { listSaved } from '../gallery/store';
import { galleryStorage } from './share-copy';

const labelOf = (name: string) => AudioReactivePresetDefinitions.find(d => d.name === name)?.label ?? name;

function Card({ card, onPick }: { card: GalleryCard, onPick: (card: GalleryCard) => void }) {
    const video = React.useRef<HTMLVideoElement>(null);
    return <button
        type='button' className='votr-pm-card' title={card.description}
        onMouseEnter={() => { video.current?.play().catch(() => { /* autoplay refused: the poster stays */ }); }}
        onMouseLeave={() => video.current?.pause()}
        onClick={() => onPick(card)}
    >
        <video ref={video} className='votr-pm-video' muted loop playsInline preload='none' poster={card.poster} src={card.video} onError={e => e.currentTarget.removeAttribute('src')} />
        <span className='votr-pm-title'>{card.label}</span>
        <span className='votr-pm-desc'>{card.description}</span>
    </button>;
}

/** `onPick`: apply the card's preset; the modal closes after it settles. Esc, the backdrop and Close call `onClose` and change nothing */
export function PresetModal({ onPick, onClose }: { onPick: (card: GalleryCard) => Promise<unknown>, onClose: () => void }) {
    const [sections, setSections] = React.useState<ModalSection[]>();
    const [busy, setBusy] = React.useState(false);
    const dialog = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
        let live = true;
        void galleryCards(AudioReactivePresetDefinitions, FeaturedPresetNames).then(cards => { if (live) setSections(modalSections(cards, listSaved(galleryStorage()), labelOf)); });
        dialog.current?.focus();
        return () => { live = false; };
    }, []);
    const pick = async (card: GalleryCard) => {
        if (busy) return;
        setBusy(true);
        try { await onPick(card); } finally { onClose(); }
    };
    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
        if (e.key !== 'Tab') return;
        const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button') ?? []);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1], active = document.activeElement;
        if (e.shiftKey && (active === first || active === dialog.current)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    return <div className='votr-pm-backdrop' onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
        <div ref={dialog} className='votr-pm' role='dialog' aria-modal='true' aria-label='Presets' tabIndex={-1} onKeyDown={onKeyDown}>
            <div className='votr-pm-head'>
                <h2>Presets</h2>
                <span>Click one: it applies here, the model and the song stay.</span>
                <button type='button' className='votr-alt-btn' onClick={onClose}>Close</button>
            </div>
            {!sections && <div className='votr-pm-empty'>Loading...</div>}
            {sections?.map(s => <section key={s.title}>
                <h3>{s.title}</h3>
                <div className='votr-pm-grid'>{s.cards.map(c => <Card key={`${s.title}:${c.label}:${c.fragment}`} card={c} onPick={pick} />)}</div>
            </section>)}
            {sections && !sections.some(s => s.title === 'My presets') && <div className='votr-pm-empty'>My presets: none yet. Press Share, then Save to gallery.</div>}
        </div>
    </div>;
}
