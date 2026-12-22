/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The entry card (top right, Ludo 2026-12-02): what the loaded entry is and where it comes from. Shown or hidden by the
 * (i) button of the HUD.
 */

import * as React from 'react';
import type { VirusOnTheRockApp } from '../../app';
import type { EntryCardModel } from '../../entry-info';
import { readEntryCard } from '../../entry-card-source';
import { VirusOnTheRockState } from '../../state';
import { useStateSlice } from '../state-slice';

export const selectEntryCard = (s: VirusOnTheRockState) => ({
    loadedEntries: s.loadedEntries,
});

function formatAtoms(n: number) {
    return n >= 1e6 ? `${(n / 1e6).toFixed(1)} M atoms` : `${n.toLocaleString('en-US')} atoms`;
}

function Row({ label, children }: { label: string, children: React.ReactNode }) {
    return <div className='votr-ec-row'><dt>{label}</dt><dd>{children}</dd></div>;
}

/** The card as a pure render of its model: a field the model does not have is not drawn */
export function EntryCard({ model, onClose }: { model: EntryCardModel | undefined, onClose?: () => void }) {
    const close = onClose && <button type='button' className='votr-ec-close' aria-label='Close the card' title='Close the card (the (i) button shows it again)' onClick={onClose}>✕</button>;
    if (!model) return <div className='votr-entry-card' role='complementary' aria-label='Entry'>{close}<p className='votr-ec-empty'>No structure loaded.</p></div>;
    const { provenance: p, paper } = model;
    const method = [p.method, p.resolutionA ? `${p.resolutionA} Å` : void 0].filter(Boolean).join(', ');
    return <div className='votr-entry-card' role='complementary' aria-label='Entry'>
        {close}
        {model.which && <span className='votr-ec-which'>{model.which}</span>}
        <h3 className='votr-ec-name'>{model.name}</h3>
        {model.summary && <p className='votr-ec-summary'>
            {model.summary}
            {model.summarySource && <> <a href={model.summarySource.kind === 'doi' ? `https://doi.org/${model.summarySource.value}` : model.summarySource.value} target='_blank' rel='noreferrer'>source</a></>}
        </p>}
        <dl className='votr-ec-list'>
            <Row label='From'>{model.origin}</Row>
            {model.fileName && <Row label='File'>{model.fileName}</Row>}
            {p.title && p.title !== model.name && <Row label='Title'>{p.title}</Row>}
            {p.organisms && <Row label='Organism'>{p.organisms.join(', ')}</Row>}
            {method && <Row label='Method'>{method}</Row>}
            {model.atomCount ? <Row label='Size'>{formatAtoms(model.atomCount)}</Row> : null}
            {paper && <Row label='Paper'>{paper.authors}. {paper.title}. {paper.journal} ({paper.year})</Row>}
            {model.citationText && <Row label='Citation'>{model.citationText}</Row>}
        </dl>
        {model.links.length > 0 && <div className='votr-ec-links'>
            {model.links.map(link => <a key={link.href} href={link.href} target='_blank' rel='noreferrer'>{link.label}</a>)}
        </div>}
    </div>;
}

/** The card for the app's current structure; read again when a sync has changed the loaded entries */
export function EntryCardSlot({ app, onClose }: { app: VirusOnTheRockApp, onClose?: () => void }) {
    const state = useStateSlice(app, selectEntryCard);
    // a sync builds a new array each time (a Blob / Spacefill toggle, an axis change): read again only when the entries differ
    const key = state.loadedEntries.map(e => `${e.ref}|${e.group?.ref ?? ''}|${e.label}`).join('\n');
    const model = React.useMemo(() => readEntryCard(app.viewer.plugin, state.loadedEntries), [app, key]);
    return <EntryCard model={model} onClose={onClose} />;
}
