/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import type { ShareResult } from './share-copy';

export function SharePopover({ result, onClose }: { result: ShareResult, onClose: () => void }) {
    return <div className='votr-c-pop' role='dialog' aria-label='Share link'>
        <div>{result.copied ? 'Link copied.' : 'Copy the link by hand.'} It holds the preset, the model and the audio, not the camera.</div>
        <input className='vor-input' readOnly value={result.url} aria-label='Share link' onFocus={e => e.target.select()} />
        {result.notes.map(note => <div key={note}>{note}</div>)}
        <button type='button' className='votr-c-choice' onClick={onClose}>Close</button>
    </div>;
}
