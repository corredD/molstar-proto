/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { MotionLoopClockOptions, MotionLoopKindOptions } from '../../../../mol-geo/geometry/motion-loop';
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

/** the motion loop: every part runs a closed motion that the routes distort (the route target `Motion loop` drives it) */
function MotionLoopControls({ app }: { app: VirusOnTheRockApp }) {
    const audio = app.viewer.plugin.managers.audioReactive;
    const loop = useBehavior(audio.state.motionLoop);
    return <div className='vor-motion-loop'>
        <p className='vor-help' title='Every part of the scene runs the loop at its real size; the beat routes act on top of it. Route a source to Motion loop to drive it: the drive speeds the loop up and sets how far it goes.'>Motion loop</p>
        <div className='vor-chip-row'>
            {MotionLoopKindOptions.map(([kind, label]) => <button
                key={kind}
                className={`vor-chip ${loop.kind === kind ? 'vor-active' : ''}`}
                onClick={() => audio.setMotionLoop({ kind })}
                title={kind === 'tower' ? 'The parts fly to a tower beside the scene, at real size, one shelf per kind of part, and back.'
                    : kind === 'vortex' ? 'The parts swirl round an axis through the scene like particles in a vortex, spiral out and up, and unwind back.'
                        : kind === 'gravity' ? 'The parts fall to a floor below the scene, bounce, and rise back up.' : 'No loop.'}
            >
                {label}
            </button>)}
        </div>
        {loop.kind !== 'off' && <>
            <div className='vor-chip-row'>
                {MotionLoopClockOptions.map(([clock, label]) => <button
                    key={clock}
                    className={`vor-chip ${loop.clock === clock ? 'vor-active' : ''}`}
                    onClick={() => audio.setMotionLoop({ clock })}
                    title={clock === 'continuous' ? 'The loop runs while it has an amplitude (the strength, or its route).' : 'The loop rests at home; the drive of its route crossing 0.5 (a section rise) starts one run.'}
                >
                    {label}
                </button>)}
            </div>
            <div className='vor-slider-group'>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-loop-period'>Loop period (s)</label>
                    <output>{loop.periodS.toFixed(1)}</output>
                    <input id='vor-loop-period' type='range' min='2' max='30' step='0.5' value={loop.periodS}
                        onChange={e => audio.setMotionLoop({ periodS: parseFloat(e.target.value) })} />
                </div>
                <div className='vor-slider-row'>
                    <label htmlFor='vor-loop-strength'>Loop strength</label>
                    <output>{loop.strength.toFixed(2)}</output>
                    <input id='vor-loop-strength' type='range' min='0' max='1' step='0.01' value={loop.strength}
                        onChange={e => audio.setMotionLoop({ strength: parseFloat(e.target.value) })} />
                </div>
            </div>
            <p className='vor-help'>With a locked tempo the period is rounded to whole bars.</p>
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
