/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { MotionLoopKindOptions } from '../../../../mol-geo/geometry/motion-loop';
import { ShapeChoiceOptions, pictureDensityFromFile } from '../../shape-sources';
import { useBehavior } from '../../../../mol-plugin-ui/hooks/use-behavior';
import type { VirusOnTheRockApp } from '../../app';
import { VirusOnTheRockState } from '../../state';
import { ControlCard } from '../control-card';
import { useStateSlice } from '../state-slice';

export const selectMotionTargets = (s: VirusOnTheRockState) => ({
    atomWiggleEnabled: s.atomWiggleEnabled,
    instanceTumbleEnabled: s.instanceTumbleEnabled,
    objectTransformEnabled: s.objectTransformEnabled,
    objectTransformMode: s.objectTransformMode,
    lodScaleEnabled: s.lodScaleEnabled,
    beatThreshold: s.beatThreshold,
    wiggleEffectScale: s.wiggleEffectScale,
    tumbleEffectScale: s.tumbleEffectScale,
    objectTransformEffectScale: s.objectTransformEffectScale,
    assemblyAxisAmplitudeScale: s.assemblyAxisAmplitudeScale,
});

/** a picture the user loaded becomes the Shape loop's shape (in memory only) */
async function loadShapePicture(app: VirusOnTheRockApp, file: Blob | undefined) {
    if (!file) return;
    try {
        const d = await pictureDensityFromFile(file);
        if (d) app.shapes.setPicture(d);
    } catch (e) {
        console.warn('Shape from picture failed', e);
    }
}

/** the motion loop: every part runs a closed motion that the routes distort (the route target `Motion loop` drives it) */
function MotionLoopControls({ app }: { app: VirusOnTheRockApp }) {
    const audio = app.viewer.plugin.managers.audioReactive;
    const loop = useBehavior(audio.state.motionLoop);
    const shapeChoice = useBehavior(app.shapes.choice);
    const picture = useBehavior(app.shapes.picture);
    return <div className='vor-motion-loop'>
        <p className='vor-help' title='Every part of the scene runs the loop at its real size; the beat routes act on top of it. The loop always runs; route a source to Motion loop to speed it up or slow it down.'>Motion loop</p>
        <div className='vor-chip-row'>
            {MotionLoopKindOptions.map(([kind, label]) => <button
                key={kind}
                className={`vor-chip ${loop.kind === kind ? 'vor-active' : ''}`}
                onClick={() => audio.setMotionLoop({ kind })}
                title={kind === 'tower' ? 'The parts fly to a tower beside the scene, at real size, one shelf per kind of part, and back.'
                    : kind === 'vortex' ? 'The parts swirl round an axis through the scene like particles in a vortex, spiral out and up, and unwind back.'
                        : kind === 'gravity' ? 'The parts fall to a floor below the scene, bounce, and rise back up.' : kind === 'attract' ? 'A point moves through the scene and pulls every part to it: they speed up, pile up around it and scatter as it moves on, then a spring brings them all home. Louder sound pulls harder.' : kind === 'shape' ? 'The parts fly, at their real size and never mirrored, to places in a shape facing the camera (a heart, a star, a smiley, a face, a word, or your own picture), hold it while the beat routes shake them, and fly home.' : kind === 'cycle' ? 'Tower, then vortex, then gravity, then attract, then shape, one round each, switching where every part is home.' : 'No loop.'}
            >
                {label}
            </button>)}
        </div>
        {(loop.kind === 'shape' || loop.kind === 'cycle') && <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
                e.preventDefault();
                const file = Array.from(e.dataTransfer.files).find(f => f.type.startsWith('image/'));
                void loadShapePicture(app, file);
            }}
        >
            <p className='vor-help'>Shape</p>
            <div className='vor-chip-row'>
                {ShapeChoiceOptions.filter(([value]) => value !== 'picture' || picture).map(([value, label]) => <button
                    key={value}
                    className={`vor-chip ${shapeChoice === value ? 'vor-active' : ''}`}
                    onClick={() => app.shapes.setChoice(value)}
                    title={value === 'cycle' ? 'Each round of Shape takes the next shape.' : value === 'picture' ? 'The picture you loaded.' : undefined}
                >
                    {label}
                </button>)}
            </div>
            <div className='vor-chip-row'>
                <label className='vor-chip' title='Load a picture (a face photo, a drawing): its dark parts become the shape. It stays in this page, nothing is uploaded.'>
                    Shape from picture
                    <input type='file' accept='image/*' style={{ display: 'none' }} onChange={e => {
                        const input = e.currentTarget;
                        const file = input.files?.[0];
                        input.value = '';
                        void loadShapePicture(app, file);
                    }} />
                </label>
            </div>
        </div>}
        {loop.kind !== 'off' && <>
            <div className='vor-slider-group'>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-loop-period'>Loop period (s)</label>
                    <output>{loop.periodS.toFixed(1)}</output>
                    <input id='vor-loop-period' type='range' min='2' max='30' step='0.5' value={loop.periodS}
                        onChange={e => audio.setMotionLoop({ periodS: parseFloat(e.target.value) })} />
                </div>
            </div>
            <p className='vor-help'>The loop always runs. Its route sets the speed: 0.5x quiet, normal at half drive, 2x at full. A new choice starts at the end of the round. With a locked tempo the period is rounded to whole bars.</p>
        </>}
    </div>;
}

export function MotionTargetsCard({ app }: { app: VirusOnTheRockApp }) {
    const state = useStateSlice(app, selectMotionTargets);
    return <ControlCard title='Motion Targets'>
        <div className='vor-chip-row'>
            <button
                className={`vor-chip ${state.atomWiggleEnabled ? 'vor-active' : ''}`}
                onClick={() => void app.setMotionTargetEnabled('atomWiggleEnabled', !state.atomWiggleEnabled)}
            >
                Atom Wiggle
            </button>
            <button
                className={`vor-chip ${state.instanceTumbleEnabled ? 'vor-active' : ''}`}
                onClick={() => void app.setMotionTargetEnabled('instanceTumbleEnabled', !state.instanceTumbleEnabled)}
            >
                Instance Beats
            </button>
            <button
                className={`vor-chip ${state.objectTransformEnabled ? 'vor-active' : ''}`}
                onClick={() => void app.setMotionTargetEnabled('objectTransformEnabled', !state.objectTransformEnabled)}
            >
                Whole Object
            </button>
        </div>

        <MotionLoopControls app={app} />

        {state.objectTransformEnabled && <div className='vor-chip-row'>
            <button
                className={`vor-chip ${state.objectTransformMode !== 'spectral' ? 'vor-active' : ''}`}
                onClick={() => void app.setObjectTransformMode('uniform')}
                title='All axes move with equal amplitude driven by a single audio source.'
            >
                Uniform
            </button>
            <button
                className={`vor-chip ${state.objectTransformMode === 'spectral' ? 'vor-active' : ''}`}
                onClick={() => void app.setObjectTransformMode('spectral')}
                title='X/Y/Z axes respond independently to bass / mids / treble.'
            >
                Spectral
            </button>
        </div>}

        <details className='vor-disclosure'>
            <summary>
                <span>Effect Sensitivity</span>
                <span className='vor-disclosure-state vor-collapsed-label'>Expand</span>
                <span className='vor-disclosure-state vor-expanded-label'>Collapse</span>
            </summary>
            <div className='vor-chip-row'>
                <button
                    className={`vor-chip ${!state.lodScaleEnabled ? 'vor-active' : ''}`}
                    onClick={() => app.setLodScaleEnabled(false)}
                >
                    LOD Scale Off
                </button>
                <button
                    className={`vor-chip ${state.lodScaleEnabled ? 'vor-active' : ''}`}
                    onClick={() => app.setLodScaleEnabled(true)}
                >
                    LOD Scale On
                </button>
            </div>
            <p className='vor-help'>
                When on, all motion amplitudes scale with camera distance so animation stays visible when zoomed out. The farther you zoom, the larger the motion in world space.
            </p>
            <div className='vor-slider-group'>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-beat-threshold'>Beat Threshold</label>
                    <output>{state.beatThreshold.toFixed(2)}</output>
                    <input
                        id='vor-beat-threshold'
                        type='range'
                        min='0'
                        max='2'
                        step='0.01'
                        value={state.beatThreshold}
                        onChange={e => app.setBeatThreshold(parseFloat(e.target.value))}
                    />
                </div>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-wiggle-scale'>Atom Wiggle Sensitivity</label>
                    <output>{state.wiggleEffectScale.toFixed(2)}</output>
                    <input
                        id='vor-wiggle-scale'
                        type='range'
                        min='0'
                        max='16'
                        step='0.05'
                        value={state.wiggleEffectScale}
                        onChange={e => app.setEffectScale('wiggleEffectScale', parseFloat(e.target.value))}
                    />
                </div>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-tumble-scale'>Instance Beat Sensitivity</label>
                    <output>{state.tumbleEffectScale.toFixed(2)}</output>
                    <input
                        id='vor-tumble-scale'
                        type='range'
                        min='0'
                        max='200'
                        step='0.05'
                        value={state.tumbleEffectScale}
                        onChange={e => app.setEffectScale('tumbleEffectScale', parseFloat(e.target.value))}
                    />
                </div>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-object-scale'>Whole Object Sensitivity</label>
                    <output>{state.objectTransformEffectScale.toFixed(2)}</output>
                    <input
                        id='vor-object-scale'
                        type='range'
                        min='0'
                        max='32'
                        step='0.05'
                        value={state.objectTransformEffectScale}
                        onChange={e => app.setEffectScale('objectTransformEffectScale', parseFloat(e.target.value))}
                    />
                </div>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-axis-scale'>Axis Amplitude Sensitivity</label>
                    <output>{state.assemblyAxisAmplitudeScale.toFixed(2)}</output>
                    <input
                        id='vor-axis-scale'
                        type='range'
                        min='0'
                        max='200'
                        step='0.05'
                        value={state.assemblyAxisAmplitudeScale}
                        onChange={e => app.setEffectScale('assemblyAxisAmplitudeScale', parseFloat(e.target.value))}
                    />
                </div>
            </div>

        </details>
    </ControlCard>;
}
