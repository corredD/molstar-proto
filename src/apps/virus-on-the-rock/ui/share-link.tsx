/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import type { ShareResult } from './share-copy';

/** `onSave`: Save to gallery, true when it was kept; without it the button is not shown */
export function SharePopover({ result, onClose, onSave }: { result: ShareResult, onClose: () => void, onSave?: () => boolean }) {
    const [saved, setSaved] = React.useState<boolean>();
    return <div className='votr-c-pop' role='dialog' aria-label='Share link'>
        <div>{result.copied ? 'Link copied.' : 'Copy the link by hand.'} It holds the preset, the model and the audio, not the camera.</div>
        <input className='vor-input' readOnly value={result.url} aria-label='Share link' onFocus={e => e.target.select()} />
        {result.notes.map(note => <div key={note}>{note}</div>)}
        {onSave && <button type='button' className='votr-c-choice' title="Keep this preset in My presets on the gallery page (this browser only)" onClick={() => setSaved(onSave())}>Save to gallery</button>}
        {saved === true && <div>Saved: it is under My presets on the Presets page.</div>}
        {saved === false && <div>Could not save: this browser blocks storage for the page.</div>}
        <button type='button' className='votr-c-choice' onClick={onClose}>Close</button>
    </div>;
}
