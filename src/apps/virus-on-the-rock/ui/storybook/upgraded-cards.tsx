/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { AudioProminenceRadar } from '../../../../mol-plugin-ui/controls/audio-prominence-radar';
import { AudioRouteSources, defaultAudioAffect, isStemEventSource, maxScopeLevel, type AudioAffect, type AudioRouteSource } from '../../../../mol-plugin-state/manager/audio-routing';
import { StemNames, type StemName } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import {
    AudioRouteCurves,
    AudioRouteTargets,
    DefaultAudioBandDefinitions,
    MockAffectChoices,
    MockExtendedSources,
    MockMaxNarrowedSlots,
    StemModelIds,
    StemModels,
    countNarrowedRoutes,
    describeStemStatus,
    mockHeardDelaySeconds,
    mockStemStatus,
    type AudioRouteCurve,
    type AudioRouteTarget,
    type MockRoute,
    type MockVotrController,
} from './mock-state';

export const StemMeterColors: Record<StemName, string> = {
    drums: '#ff7b72',
    bass: '#79c0ff',
    other: '#7ee787',
    vocals: '#d2a8ff',
};

const AffectLevels = [
    ['all', 'All'],
    ['model', 'Model'],
    ['entity', 'Entity'],
    ['instance', 'Instance'],
    ['chain', 'Chain'],
    ['residue', 'Residue'],
    ['atom', 'Atom'],
] as const;

const AffectRank: Record<AudioAffect['level'], number> = {
    all: 0, model: 1, entity: 2, instance: 3, chain: 4, residue: 5, atom: 6,
};

/** Why a Who select is disabled once 8 routes act on a part. Same sentence as the app card. */
const NarrowedSlotsFullNote = '8 routes are narrowed (on or off): widen one to All first';

/**
 * The route row the app shows today: curve always visible, gain 0–20, hit threshold and stand-in.
 * Floor, release, prominence sources, and gain to 40 are not in the app yet.
 */
function AppRouteCard({
    controller,
    route,
    narrowedCount,
}: {
    controller: MockVotrController,
    route: MockRoute,
    narrowedCount: number,
}) {
    const value = controller.telemetry.routeValues.get(route.id) ?? 0;
    const maxLevel = maxScopeLevel(route.target);
    const isNarrowed = maxLevel !== 'all' && route.affect.level !== 'all';
    const whoLocked = maxLevel !== 'all' && !isNarrowed && narrowedCount >= MockMaxNarrowedSlots;
    const allowedLevels = AffectLevels.filter(([lvl]) => AffectRank[lvl] <= AffectRank[maxLevel]);
    const choices = MockAffectChoices.filter(choice => choice.affect.level === route.affect.level);
    const selectedAffectId = choices.find(choice => JSON.stringify(choice.affect) === JSON.stringify(route.affect))?.id ?? '';
    const knownSource = AudioRouteSources.some(([source]) => source === route.source);

    return <div className={`votr-route-card ${route.enabled ? '' : 'is-off'}`}>
        <div className='votr-route-line'>
            <input
                type='checkbox'
                checked={route.enabled}
                title={route.enabled ? 'On: click to mute this route' : 'Off: click to turn this route on'}
                onChange={e => controller.updateRoute(route.id, { enabled: e.target.checked })}
            />
            <select
                className='votr-compact-select'
                value={route.source}
                onChange={e => controller.updateRoute(route.id, { source: e.target.value as MockRoute['source'] })}
            >
                {!knownSource && <option value={route.source}>{route.source}</option>}
                {AudioRouteSources.map(([source, label]) => <option key={source} value={source}>{label}</option>)}
            </select>
            <select
                className='votr-compact-select'
                style={{ flex: '0 0 76px' }}
                value={route.mode}
                title={isStemEventSource(route.source as AudioRouteSource) ? 'An event source is a hit already: Level and Hits both read its strength on the frame it is heard' : 'Level follows how loud the source is; Hits follows how much it just rose'}
                onChange={e => controller.updateRoute(route.id, { mode: e.target.value as 'level' | 'onset' })}
            >
                <option value='level'>Level</option>
                <option value='onset'>Hits</option>
            </select>
            <button className='votr-alt-btn' type='button' style={{ padding: '4px 8px' }} title='Remove this route' onClick={() => controller.removeRoute(route.id)}>×</button>
        </div>
        <div className='votr-route-line'>
            <span style={{ color: 'var(--vor-text-dim)', fontSize: '0.78rem', width: '16px', textAlign: 'center' }}>→</span>
            <select
                className='votr-compact-select'
                value={route.target}
                onChange={e => {
                    const target = e.target.value as AudioRouteTarget;
                    const affect = maxScopeLevel(target) === 'all' ? defaultAudioAffect() : route.affect;
                    controller.updateRoute(route.id, { target, affect });
                }}
            >
                {AudioRouteTargets.map(([target, label]) => <option key={target} value={target}>{label}</option>)}
            </select>
            <select
                className='votr-compact-select'
                style={{ flex: '0 0 88px' }}
                value={route.curve}
                title='How the source is bent before the gain: Log lifts the quiet parts (soft, always moving), Exp keeps only the peaks (hard contrast)'
                onChange={e => controller.updateRoute(route.id, { curve: e.target.value as AudioRouteCurve })}
            >
                {AudioRouteCurves.map(([curve, label]) => <option key={curve} value={curve}>{label}</option>)}
            </select>
        </div>
        {maxLevel === 'all' ? (
            <div className='votr-route-line'>
                <span className='votr-badge'>Who</span>
                <span className='votr-badge' title='This channel always affects the whole scene'>the whole view</span>
            </div>
        ) : (
            <div className='votr-route-line'>
                <span className='votr-badge'>Who</span>
                <select
                    className='votr-compact-select'
                    style={{ flex: '0 0 108px' }}
                    disabled={whoLocked}
                    value={route.affect.level}
                    title={whoLocked ? NarrowedSlotsFullNote : 'How much of the structure this route acts on'}
                    onChange={e => {
                        const nextLevel = e.target.value as AudioAffect['level'];
                        if (nextLevel === 'all') {
                            controller.updateRoute(route.id, { affect: defaultAudioAffect() });
                            return;
                        }
                        const match = MockAffectChoices.find(choice => choice.affect.level === nextLevel);
                        controller.updateRoute(route.id, { affect: match ? match.affect : { level: nextLevel } });
                    }}
                >
                    {allowedLevels.map(([level, label]) => <option key={level} value={level}>{label}</option>)}
                </select>
                {route.affect.level !== 'all' && <select
                    className='votr-compact-select'
                    value={selectedAffectId}
                    onChange={e => {
                        const found = choices.find(choice => choice.id === e.target.value);
                        if (found) controller.updateRoute(route.id, { affect: found.affect });
                    }}
                >
                    {choices.length === 0 && <option value=''>No part at this level in the mock</option>}
                    {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
                </select>}
                {route.affect.level !== 'all' && <button
                    className='votr-alt-btn'
                    type='button'
                    title='Pick what is clicked or selected in the viewer'
                    onClick={() => {
                        const found = choices[0];
                        if (found) controller.updateRoute(route.id, { affect: found.affect });
                    }}
                >◎</button>}
            </div>
        )}
        {whoLocked && <div className='votr-who-lock-note'>{NarrowedSlotsFullNote}</div>}
        <div className='votr-route-line'>
            <label className='votr-mini-field' title='Sensitivity: how much the source moves the channel' style={{ flex: 1 }}>
                <span>Gain {route.gain.toFixed(2)}</span>
                <input
                    type='range'
                    min='0'
                    max='20'
                    step='0.1'
                    value={route.gain}
                    onChange={e => controller.updateRoute(route.id, { gain: parseFloat(e.target.value) })}
                />
            </label>
            <div className='vor-route-meter' title='What this route sends now'><i style={{ width: `${Math.min(100, value * 12.5)}%` }} /></div>
        </div>
        <div className='votr-route-line'>
            <label className='votr-mini-field' title='Hit threshold: the source at or under it sends nothing; above it, the rest is spread over the full range' style={{ flex: 1 }}>
                <span>Hit threshold {route.threshold.toFixed(2)}</span>
                <input
                    type='range'
                    min='0'
                    max='0.95'
                    step='0.05'
                    value={route.threshold}
                    onChange={e => controller.updateRoute(route.id, { threshold: parseFloat(e.target.value) })}
                />
            </label>
            <label title='Only while no stem events arrive (no model, or the model falling behind)'>
                <input type='checkbox' checked={route.standIn} onChange={e => controller.updateRoute(route.id, { standIn: e.target.checked })} /> Stand-in
            </label>
        </div>
    </div>;
}

/**
 * Upgraded route row covering D3 (8-Who lock + note), D5 (Floor, Release ms, Gain 0-40),
 * and D13 (Prominence sources alongside bands/stems).
 * `asApp` is the live card: no floor, release, or prominence sources, gain stops at 20.
 */
export function UpgradedRouteCard({
    controller,
    route,
    narrowedCount,
    highlighted,
    onHover,
    asApp = false,
}: {
    controller: MockVotrController,
    route: MockRoute,
    narrowedCount: number,
    highlighted?: boolean,
    onHover?: (id: number | undefined) => void,
    /** The controls the app's Audio Routing card has today. */
    asApp?: boolean,
}) {
    const [shapingOpen, setShapingOpen] = React.useState(false);
    if (asApp) return <AppRouteCard controller={controller} route={route} narrowedCount={narrowedCount} />;
    const value = controller.telemetry.routeValues.get(route.id) ?? 0;
    const maxLevel = maxScopeLevel(route.target);
    const isNarrowed = maxLevel !== 'all' && route.affect.level !== 'all';
    const whoLocked = maxLevel !== 'all' && !isNarrowed && narrowedCount >= MockMaxNarrowedSlots;
    const allowedLevels = AffectLevels.filter(([lvl]) => AffectRank[lvl] <= AffectRank[maxLevel]);
    const selectedAffectId = MockAffectChoices.find(c => JSON.stringify(c.affect) === JSON.stringify(route.affect))?.id ?? 'model:2tbv';

    return <div
        className={`votr-route-card ${route.enabled ? '' : 'is-off'} ${highlighted ? 'is-highlighted' : ''}`}
        onMouseEnter={() => onHover?.(route.id)}
        onMouseLeave={() => onHover?.(undefined)}
    >
        <div className='votr-route-line'>
            <input
                type='checkbox'
                checked={route.enabled}
                title={route.enabled ? 'Mute route' : 'Enable route'}
                onChange={e => controller.updateRoute(route.id, { enabled: e.target.checked })}
            />
            <select
                className='votr-compact-select'
                value={route.source}
                onChange={e => controller.updateRoute(route.id, { source: e.target.value as MockRoute['source'] })}
            >
                {MockExtendedSources.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <select
                className='votr-compact-select'
                style={{ flex: '0 0 76px' }}
                value={route.mode}
                title={isStemEventSource(route.source as AudioRouteSource) ? 'An event source is a hit already: Level and Hits both read its strength on the frame it is heard' : 'Level follows how loud the source is; Hits follows how much it just rose'}
                onChange={e => controller.updateRoute(route.id, { mode: e.target.value as 'level' | 'onset' })}
            >
                <option value='level'>Level</option>
                <option value='onset'>Hits</option>
            </select>
            <button
                className='votr-alt-btn'
                type='button'
                title='Tune Curve, Floor & Release (D5)'
                onClick={() => setShapingOpen(v => !v)}
            >
                {shapingOpen ? '▾ Tune' : '▸ Tune'}
            </button>
            <button
                className='votr-alt-btn'
                type='button'
                style={{ padding: '4px 8px' }}
                title='Remove route'
                onClick={() => controller.removeRoute(route.id)}
            >
                ×
            </button>
        </div>

        <div className='votr-route-line'>
            <span style={{ color: 'var(--vor-text-dim)', fontSize: '0.78rem', width: '16px', textAlign: 'center' }}>→</span>
            <select
                className='votr-compact-select'
                value={route.target}
                onChange={e => controller.updateRoute(route.id, { target: e.target.value as AudioRouteTarget })}
            >
                {AudioRouteTargets.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>

            {maxLevel === 'all' ? (
                <span className='votr-badge' title='This channel always affects the whole scene'>Whole view</span>
            ) : (
                <select
                    className='votr-compact-select'
                    style={{ flex: '0 0 116px' }}
                    disabled={whoLocked}
                    value={route.affect.level}
                    title={whoLocked
                        ? `All ${MockMaxNarrowedSlots} narrowed slots are in use. Clear a Who scope on another route first (D3).`
                        : 'Scope of structure affected by this route'}
                    onChange={e => {
                        const nextLevel = e.target.value as AudioAffect['level'];
                        if (nextLevel === 'all') {
                            controller.updateRoute(route.id, { affect: { level: 'all' } });
                        } else {
                            const match = MockAffectChoices.find(c => c.affect.level === nextLevel) ?? MockAffectChoices[0];
                            controller.updateRoute(route.id, { affect: match.affect });
                        }
                    }}
                >
                    {allowedLevels.map(([lvl, label]) => <option key={lvl} value={lvl}>Who: {label}</option>)}
                </select>
            )}
        </div>

        {maxLevel !== 'all' && route.affect.level !== 'all' && (
            <div className='votr-route-line'>
                <span style={{ width: '16px' }} />
                <select
                    className='votr-compact-select'
                    value={selectedAffectId}
                    onChange={e => {
                        const found = MockAffectChoices.find(c => c.id === e.target.value);
                        if (found) controller.updateRoute(route.id, { affect: found.affect });
                    }}
                >
                    {MockAffectChoices.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
                <button className='votr-alt-btn' type='button' title='Pick from clicked atom/chain in viewport'>◎</button>
            </div>
        )}

        {whoLocked && (
            <div className='votr-who-lock-note'>
                8 / 8 narrowed Who slots are used — set another route back to All to narrow this one (D3).
            </div>
        )}

        <div className='votr-route-line'>
            <span style={{ fontSize: '0.73rem', color: 'var(--vor-text-dim)', minWidth: '64px' }}>
                Gain {route.gain.toFixed(1)}
            </span>
            <input
                type='range'
                min='0'
                max='40'
                step='0.2'
                style={{ flex: 1, accentColor: '#79b8ff' }}
                value={route.gain}
                onChange={e => controller.updateRoute(route.id, { gain: parseFloat(e.target.value) })}
            />
            <div className='vor-route-meter' title={`Live output: ${value.toFixed(2)}`}>
                <i style={{ width: `${Math.min(100, value * 10)}%` }} />
            </div>
        </div>

        <div className='votr-route-line'>
            <label title='Only while no stem events arrive (no model, or the model falling behind)'>
                <input
                    type='checkbox'
                    checked={route.standIn}
                    onChange={e => controller.updateRoute(route.id, { standIn: e.target.checked })}
                /> Stand-in
            </label>
            <span style={{ fontSize: '0.73rem', color: 'var(--vor-text-dim)', minWidth: '72px' }}>
                Hit {route.threshold.toFixed(2)}
            </span>
            <input
                type='range'
                min='0'
                max='0.95'
                step='0.05'
                title='Hit threshold: the source at or under it sends nothing; above it, the rest is spread over the full range'
                style={{ flex: 1, accentColor: '#79b8ff' }}
                value={route.threshold}
                onChange={e => controller.updateRoute(route.id, { threshold: parseFloat(e.target.value) })}
            />
        </div>

        {shapingOpen && (
            <div className='votr-route-shaping'>
                <label className='votr-mini-field'>
                    <span>Curve</span>
                    <select
                        className='votr-compact-select'
                        value={route.curve}
                        onChange={e => controller.updateRoute(route.id, { curve: e.target.value as AudioRouteCurve })}
                    >
                        {AudioRouteCurves.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                </label>
                <label className='votr-mini-field'>
                    <span>Floor {route.floor.toFixed(2)}</span>
                    <input
                        type='range'
                        min='0'
                        max='2'
                        step='0.05'
                        value={route.floor}
                        onChange={e => controller.updateRoute(route.id, { floor: parseFloat(e.target.value) })}
                    />
                </label>
                <label className='votr-mini-field'>
                    <span>Release {route.releaseMs} ms</span>
                    <input
                        type='range'
                        min='20'
                        max='3000'
                        step='20'
                        value={route.releaseMs}
                        onChange={e => controller.updateRoute(route.id, { releaseMs: parseInt(e.target.value, 10) })}
                    />
                </label>
            </div>
        )}
    </div>;
}

export function StemListenButton({ stem, on, disabled, onClick }: { stem: StemName, on: boolean, disabled: boolean, onClick: () => void }) {
    return <button
        type='button'
        className={`vor-stem-listen ${on ? 'vor-active' : ''}`}
        disabled={disabled}
        aria-pressed={on}
        aria-label={`Listen to the ${stem}`}
        title={disabled
            ? 'Pick a separation model to listen to the stems.'
            : `${on ? 'Stop listening to' : 'Listen to'} the separated ${stem} (the mix is muted while any stem is on; in time with the visuals).`}
        onClick={onClick}
    >
        <svg viewBox='0 0 16 16' width='14' height='14' aria-hidden='true'>
            <path d='M2 6h3l4-3v10l-4-3H2z' fill='currentColor' />
            {on
                ? <path d='M11 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6 6 0 0 1 0 9' fill='none' stroke='currentColor' strokeWidth='1.3' strokeLinecap='round' />
                : <path d='M11 6l4 4M15 6l-4 4' fill='none' stroke='currentColor' strokeWidth='1.3' strokeLinecap='round' />}
        </svg>
    </button>;
}

/**
 * Stem card as the app has it: model chips, per-stem listen, lookahead, Audio Delay, Lead Trim.
 * `showPendingProvider` is the D5 control that is still missing from the app.
 */
export function UpgradedStemSeparationPanel({ controller, showPendingProvider = false }: { controller: MockVotrController, showPendingProvider?: boolean }) {
    const { state, telemetry } = controller;
    const delay = mockHeardDelaySeconds(state);
    const status = mockStemStatus(state);
    const separated = state.stemModel !== 'off';
    return <div className='vor-stack'>
        <div className='vor-chip-row'>
            {(['off', ...StemModelIds] as const).map(id => (
                <button
                    key={id}
                    type='button'
                    className={`votr-alt-btn ${state.stemModel === id ? 'is-active' : ''}`}
                    title={id === 'off' ? 'No separation: the stems come from the frequency bands.' : StemModels[id].description}
                    onClick={() => controller.patch({ stemModel: id })}
                >
                    {id === 'off' ? 'Off' : StemModels[id].label}
                </button>
            ))}
        </div>

        <div className='vor-stem-meters'>
            {StemNames.map(stem => (
                <div key={stem} className='vor-stem-meter' title={stem}>
                    <span>{stem}</span>
                    <div>
                        <i style={{
                            width: `${Math.round(telemetry.stems[stem] * 100)}%`,
                            background: StemMeterColors[stem],
                            opacity: separated ? 1 : 0.45,
                        }} />
                    </div>
                    <StemListenButton
                        stem={stem}
                        on={state.stemListen[stem]}
                        disabled={!separated}
                        onClick={() => controller.setStemListen(stem, !state.stemListen[stem])}
                    />
                </div>
            ))}
        </div>
        <p className='vor-help' style={{ fontSize: '0.78rem' }}>{describeStemStatus(status, separated)}</p>

        {showPendingProvider && separated && (
            <div style={{ display: 'flex', gap: '4px' }}>
                {(['webgpu', 'wasm'] as const).map(provider => (
                    <button
                        key={provider}
                        type='button'
                        className={`votr-alt-btn ${state.stemProvider === provider ? 'is-active' : ''}`}
                        title='Not in the app yet (D5)'
                        onClick={() => controller.patch({ stemProvider: provider })}
                    >
                        {provider === 'webgpu' ? 'WebGPU' : 'WASM'}
                    </button>
                ))}
            </div>
        )}

        <label className='vor-label'>Lookahead</label>
        <div className='vor-chip-row'>
            {([false, true] as const).map(on => (
                <button
                    key={`${on}`}
                    type='button'
                    className={`votr-alt-btn ${state.lookahead === on ? 'is-active' : ''}`}
                    title={on
                        ? 'The analysis reads the audio ahead of what is heard by its own lag, so a hit moves the visuals on the frame it is heard. The audio is delayed to make room.'
                        : 'The analysis reads the audio as it is heard: the visuals follow a hit by the analysis\'s lag.'}
                    onClick={() => controller.patch({ lookahead: on })}
                >
                    {on ? 'On' : 'Off'}
                </button>
            ))}
        </div>
        {(separated || state.lookahead) && <>
            <label className='votr-mini-field'>
                <span>Audio Delay {state.stemDelaySec > 0 ? `${state.stemDelaySec.toFixed(1)} s` : `Default (${delay.toFixed(2)} s)`}</span>
                <input
                    type='range'
                    min='0'
                    max='25'
                    step='0.5'
                    value={state.stemDelaySec}
                    onChange={e => controller.patch({ stemDelaySec: parseFloat(e.target.value) })}
                />
            </label>
            {state.lookahead && <label className='votr-mini-field'>
                <span>Lead Trim {state.lookaheadTrimMs > 0 ? '+' : ''}{state.lookaheadTrimMs} ms</span>
                <input
                    type='range'
                    min='-50'
                    max='100'
                    step='1'
                    value={state.lookaheadTrimMs}
                    onChange={e => controller.patch({ lookaheadTrimMs: parseInt(e.target.value, 10) })}
                />
            </label>}
        </>}
        {delay > 0 && <p className='vor-help' style={{ fontSize: '0.78rem' }}>
            The audio is heard <b>{delay.toFixed(delay < 1 ? 2 : 1)} s</b> late{separated ? ' so the stems line up with it' : ''}{state.lookahead ? '; the analysis runs ahead of it' : ''}.
            {separated && <> Use the <b>Stem</b> sources to drive the motion by stem.</>}
        </p>}
    </div>;
}

/**
 * Prominence as the app shows it. `asApp` leaves out Onset Weight and Temperature: those sliders are not in the app yet.
 */
export function UpgradedProminencePanel({ controller, asApp = false }: { controller: MockVotrController, asApp?: boolean }) {
    const { state, telemetry } = controller;
    return <div className='vor-stack'>
        <AudioProminenceRadar
            sources={DefaultAudioBandDefinitions}
            prominence={telemetry.prominence}
            level={telemetry.bands}
            onset={telemetry.onsets}
            size={180}
        />
        <p className='vor-help' style={{ fontSize: '0.76rem', textAlign: 'center' }}>
            {DefaultAudioBandDefinitions.map(b => `${b.label} ${(telemetry.prominence[b.key] * 100).toFixed(0)}%`).join(' · ')}
        </p>
        {asApp && <p className='vor-help' style={{ fontSize: '0.76rem' }}>
            Relative weight of each band, from its level plus a decaying onset peak.
            Tune <b>Onset Weight</b> and <b>Temperature</b> until the shape follows what you hear.
        </p>}
        {!asApp && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label className='votr-mini-field'>
                <span>Onset Weight ({state.onsetWeight.toFixed(2)})</span>
                <input
                    type='range'
                    min='0'
                    max='2'
                    step='0.05'
                    value={state.onsetWeight}
                    onChange={e => controller.patch({ onsetWeight: parseFloat(e.target.value) })}
                />
            </label>
            <label className='votr-mini-field'>
                <span>Temperature ({state.prominenceTemperature.toFixed(1)})</span>
                <input
                    type='range'
                    min='0.5'
                    max='12'
                    step='0.5'
                    value={state.prominenceTemperature}
                    onChange={e => controller.patch({ prominenceTemperature: parseFloat(e.target.value) })}
                />
            </label>
        </div>}
    </div>;
}

/**
 * Clip Reactivity. `asApp` is Off / On and Scale, which is all the app has.
 * Sphere and plane creators are not in the app yet.
 */
export function UpgradedClipPanel({ controller, asApp = false }: { controller: MockVotrController, asApp?: boolean }) {
    const { state } = controller;
    return <div className='vor-stack'>
        <div className='vor-chip-row'>
            <button
                type='button'
                className={`votr-alt-btn ${!state.audioClipEnabled ? 'is-active' : ''}`}
                onClick={() => controller.patch({ audioClipEnabled: false })}
            >
                Off
            </button>
            <button
                type='button'
                className={`votr-alt-btn ${state.audioClipEnabled ? 'is-active' : ''}`}
                onClick={() => controller.patch({ audioClipEnabled: true })}
            >
                On
            </button>
            {!asApp && <>
                <button
                    type='button'
                    className={`votr-alt-btn ${state.clipObjects.includes('sphere') ? 'is-active' : ''}`}
                    onClick={() => controller.toggleClipObject('sphere')}
                >
                    {state.clipObjects.includes('sphere') ? '✓ Sphere Clip' : '+ Sphere Clip'}
                </button>
                <button
                    type='button'
                    className={`votr-alt-btn ${state.clipObjects.includes('plane') ? 'is-active' : ''}`}
                    onClick={() => controller.toggleClipObject('plane')}
                >
                    {state.clipObjects.includes('plane') ? '✓ Plane Clip' : '+ Plane Clip'}
                </button>
            </>}
        </div>
        <label className='votr-mini-field'>
            <span>{asApp ? 'Scale' : 'Clip Scale'} ({state.audioClipScale.toFixed(2)})</span>
            <input
                type='range'
                min='0'
                max='4'
                step={asApp ? '0.01' : '0.05'}
                value={state.audioClipScale}
                onChange={e => controller.patch({ audioClipScale: parseFloat(e.target.value) })}
            />
        </label>
        <p className='vor-help' style={{ fontSize: '0.76rem' }}>
            {asApp
                ? 'When on, clip objects in the scene react to audio. Planes slide along their normal; spheres and cubes expand; cylinders widen.'
                : 'Add a Sphere or Plane clip object, then route a source to Clip position or size (D4).'}
        </p>
    </div>;
}

/** Isolated component showcase sheet for Storybook */
export function UpgradedComponentsShowcase({ controller }: { controller: MockVotrController }) {
    const narrowedCount = countNarrowedRoutes(controller.state.routes);
    return <div className='votr-sb-card-sheet'>
        <div style={{ maxWidth: '1180px', margin: '0 auto 18px' }}>
            <h2 style={{ margin: '0 0 6px' }}>Upgraded Controls Showcase (TODO D3, D4, D5, D13, D14)</h2>
            <p className='vor-help'>
                Focused mockups of the missing UI controls from <code>TODO.md</code> &amp; <code>_spec/ui.md</code>, ready to drop into either the current sidebar or Alternative A/B/C.
            </p>
        </div>
        <div className='votr-sb-card-grid'>
            <section className='vor-card'>
                <div className='votr-a-section-title' style={{ marginBottom: '10px' }}>
                    <span>Audio Routing (D3 + D5 + D13)</span>
                    <span className={`votr-badge ${narrowedCount >= MockMaxNarrowedSlots ? 'is-warn' : 'is-accent'}`}>
                        {narrowedCount} / {MockMaxNarrowedSlots} Who slots
                    </span>
                </div>
                <div className='vor-stack'>
                    {controller.state.routes.map(route => (
                        <UpgradedRouteCard
                            key={route.id}
                            controller={controller}
                            route={route}
                            narrowedCount={narrowedCount}
                        />
                    ))}
                    <div className='vor-chip-row'>
                        <button className='votr-alt-btn' type='button' onClick={() => controller.addRoute('default')}>+ Add route</button>
                        <button className='votr-alt-btn' type='button' onClick={() => controller.addRoute('wave')}>+ Instance wave</button>
                    </div>
                </div>
            </section>

            <section className='vor-card'>
                <h2 className='vor-section-title'>Prominence + Tuning (D5)</h2>
                <UpgradedProminencePanel controller={controller} />
            </section>

            <section className='vor-card'>
                <h2 className='vor-section-title'>Stem Separation (app) + Provider (D5, not in the app)</h2>
                <UpgradedStemSeparationPanel controller={controller} showPendingProvider />
            </section>

            <section className='vor-card'>
                <h2 className='vor-section-title'>Clip Reactivity + Clip Creation (D4)</h2>
                <UpgradedClipPanel controller={controller} />
            </section>
        </div>
    </div>;
}
