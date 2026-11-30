/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import type { VirusOnTheRockApp } from '../../app';
import { type ClipPlaneAxis } from '../../clip-plane';
import { VirusOnTheRockState } from '../../state';
import { ControlCard } from '../control-card';
import { useStateSlice } from '../state-slice';

export const selectClipReactivity = (s: VirusOnTheRockState) => ({
    clipPlane: s.clipPlane,
    audioClipEnabled: s.audioClipEnabled,
    audioClipScale: s.audioClipScale,
});

const PlaneAxes: [ClipPlaneAxis, string, string][] = [
    ['off', 'Off', 'No clip plane'],
    ['x', 'X', 'A plane across the X axis'],
    ['y', 'Y', 'A plane across the Y axis'],
    ['z', 'Z', 'A plane across the Z axis'],
];

export function ClipReactivityCard({ app }: { app: VirusOnTheRockApp }) {
    const state = useStateSlice(app, selectClipReactivity);
    const plane = state.clipPlane;
    return <ControlCard title='Clipping'>
        <div className='vor-stack'>
            <div className='vor-chip-row' role='group' aria-label='Clip plane'>
                {PlaneAxes.map(([axis, label, title]) => <button
                    key={axis}
                    className={`vor-chip ${plane.axis === axis ? 'vor-active' : ''}`}
                    title={title}
                    onClick={() => void app.setClipPlane({ axis })}
                >
                    {label}
                </button>)}
                <button
                    className={`vor-chip ${plane.invert ? 'vor-active' : ''}`}
                    title='Keep the other side of the plane'
                    disabled={plane.axis === 'off'}
                    onClick={() => void app.setClipPlane({ invert: !plane.invert })}
                >
                    Flip
                </button>
            </div>
            <div className='vor-slider-group'>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-clip-plane-offset'>Position</label>
                    <output>{plane.offset.toFixed(2)}</output>
                    <input
                        id='vor-clip-plane-offset'
                        type='range'
                        min='-1'
                        max='1'
                        step='0.01'
                        disabled={plane.axis === 'off'}
                        value={plane.offset}
                        onChange={e => void app.setClipPlane({ offset: parseFloat(e.target.value) })}
                    />
                </div>
            </div>
            <p className='vor-help'>
                The plane cuts whole copies (instances) by their centre, so the capsid opens without slicing its proteins. Position is from the centre, in scene radii.
            </p>
            <div className='vor-chip-row' role='group' aria-label='Clip reactivity'>
                <button
                    className={`vor-chip ${!state.audioClipEnabled ? 'vor-active' : ''}`}
                    onClick={() => app.setAudioClipEnabled(false)}
                >
                    Off
                </button>
                <button
                    className={`vor-chip ${state.audioClipEnabled ? 'vor-active' : ''}`}
                    onClick={() => app.setAudioClipEnabled(true)}
                >
                    On
                </button>
            </div>
            <p className='vor-help'>
                Reactivity: when on, clip objects in the scene (the plane above) react to the Clip routes. Planes slide along their normal; spheres and cubes expand; cylinders widen.
            </p>
            <div className='vor-slider-group'>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-clip-scale'>Scale</label>
                    <output>{state.audioClipScale.toFixed(2)}</output>
                    <input
                        id='vor-clip-scale'
                        type='range'
                        min='0'
                        max='4'
                        step='0.01'
                        value={state.audioClipScale}
                        onChange={e => app.setAudioClipScale(parseFloat(e.target.value))}
                    />
                </div>
            </div>
        </div>
    </ControlCard>;
}
