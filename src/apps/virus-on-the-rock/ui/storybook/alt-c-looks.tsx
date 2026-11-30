/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { AltCMinimalVjMockup, type AltCLook } from './alt-c-minimal-vj';
import { useMockVotrController } from './mock-state';

const livePerformance = {
    stemModel: 'htdemucs' as const,
    stemDelaySec: 0,
    stemProvider: 'webgpu' as const,
    lookahead: false,
    audioPlaying: true,
    activePreset: 'drums-bass-burst' as const,
};

const DeskLooks: readonly { id: AltCLook, name: string, line: string }[] = [
    {
        id: 'console',
        name: 'Console',
        line: 'A lighting-desk key. On is a lamp at the edge. The key face stays dark.',
    },
    {
        id: 'folio',
        name: 'Folio',
        line: 'Exhibition type. No boxes. On is a rule. The menu is a paper card.',
    },
    {
        id: 'optic',
        name: 'Optic',
        line: 'A measuring instrument. Corner ticks, mono figures, one phosphor.',
    },
];

/** Interfaces people keep open all day, translated onto the same Alt C places. */
export const LovedLooks: readonly { id: AltCLook, name: string, line: string }[] = [
    {
        id: 'clip',
        name: 'Clip',
        line: 'Ableton Live. A clip is on or empty. On fills the key. No lamp, no glow.',
    },
    {
        id: 'tool',
        name: 'Tool',
        line: 'Figma. One quiet bar. Selected is a gray square. Blue is only the status.',
    },
    {
        id: 'soft',
        name: 'Soft',
        line: 'Things. The word is the control. One blue, no box, more air.',
    },
];

const SpecimenTransport: Record<AltCLook, string> = {
    console: 'Hold',
    folio: 'Pause',
    optic: 'Stop',
    clip: 'Stop',
    tool: 'Pause',
    soft: 'Pause',
};

const Artboard = { width: 1040, height: 640 };

/** The keys, at reading size, so the column scale does not hide the difference. */
function LookSpecimen({ look }: { look: AltCLook }) {
    const transport = SpecimenTransport[look];
    return <div className='votr-c-specimen' aria-hidden='true'>
        <div className='votr-alt-pill'>
            <button type='button' className='votr-alt-btn is-active' tabIndex={-1}>
                <strong>2TBV</strong>
                <span className='votr-c-caret'>▾</span>
            </button>
            <button type='button' className='votr-alt-btn' tabIndex={-1}>Blob</button>
            <button type='button' className='votr-alt-btn is-active' tabIndex={-1}>Spacefill</button>
        </div>
        <div className='votr-alt-pill'>
            <button type='button' className='votr-alt-btn is-primary' tabIndex={-1}>{transport}</button>
            <span className='votr-beat-dot' />
            <button type='button' className='votr-alt-btn' tabIndex={-1}>
                <span className='votr-c-audio-name'>Le Son Parisien</span>
                <span className='votr-c-caret'>▾</span>
            </button>
            <span className='votr-badge is-accent'>Drums &amp; Bass</span>
            <span className='votr-badge is-ok'>6.4 s ahead</span>
            <button type='button' className='votr-alt-btn is-recording' tabIndex={-1}>
                <span className='votr-rec-dot' />
                Rec
            </button>
        </div>
    </div>;
}

function LookFrame({ look, solo }: { look: AltCLook, solo: boolean }) {
    const controller = useMockVotrController(livePerformance);
    const frameRef = React.useRef<HTMLDivElement>(null);
    const [scale, setScale] = React.useState(0.45);

    React.useEffect(() => {
        const el = frameRef.current;
        if (!el || solo) return;
        const apply = () => setScale(el.clientWidth / Artboard.width);
        apply();
        const observer = new ResizeObserver(apply);
        observer.observe(el);
        return () => observer.disconnect();
    }, [solo]);

    return <div ref={frameRef} className={`votr-c-look-frame ${solo ? 'is-solo' : ''}`}>
        {solo
            ? <AltCMinimalVjMockup controller={controller} look={look} />
            : <div className='votr-c-look-scale' style={{ width: Artboard.width, height: Artboard.height, transform: `scale(${scale})` }}>
                <AltCMinimalVjMockup controller={controller} look={look} />
            </div>}
    </div>;
}

/**
 * Same Alt C layout, three finishes, side by side.
 * Click a name to fill the screen with that finish.
 */
export function AltCLooksCompare({ looks = DeskLooks, title = 'Alt C. Same places. Three finishes.' }: { looks?: readonly { id: AltCLook, name: string, line: string }[], title?: string }) {
    const [solo, setSolo] = React.useState<AltCLook | null>(null);

    return <div className='votr-c-looks'>
        <div className='votr-c-looks-bar'>
            <span>{title}</span>
            <span>{solo ? 'Click the name to return to the row.' : 'Click a name for the full screen.'}</span>
        </div>
        <div className={`votr-c-looks-row ${solo ? 'is-solo' : ''}`}>
            {looks.map(look => {
                const hidden = solo !== null && solo !== look.id;
                return <section key={look.id} className={`votr-c-look-pane ${hidden ? 'is-out' : ''}`} data-look={look.id}>
                    <header>
                        <button type='button' onClick={() => setSolo(solo === look.id ? null : look.id)}>{look.name}</button>
                        <p>{look.line}</p>
                    </header>
                    {!solo && <LookSpecimen look={look.id} />}
                    <LookFrame look={look.id} solo={solo === look.id} />
                </section>;
            })}
        </div>
    </div>;
}
