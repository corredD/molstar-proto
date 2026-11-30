/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { AudioProminenceRadar } from '../../../../mol-plugin-ui/controls/audio-prominence-radar';
import { AudioReactivePresetDefinitions } from '../../../../mol-plugin-state/helpers/audio-reactive-presets';
import { AudioRouteCurves, AudioRouteSources, AudioRouteTargets, maxScopeLevel } from '../../../../mol-plugin-state/manager/audio-routing';
import { StemNames } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import { MockVotrStage } from './mock-stage';
import {
    DefaultAudioBandDefinitions,
    InspiredRoutings,
    MockAudioStreamPresets,
    MockFeaturedPresets,
    MockMesoscaleCatalog,
    MockPdbExamples,
    StemModelIds,
    StemModels,
    formatPresetTitle,
    type AudioRouteCurve,
    type AudioRouteTarget,
    type MockVotrController,
} from './mock-state';
import { StemMeterColors } from './upgraded-cards';

/**
 * Faithful interactive baseline of the current Virus on the Rock UI (`ui/controls.tsx` + `ui/cards/*`),
 * preserved unchanged in Storybook for side-by-side comparison against the alternative concepts.
 */
export function CurrentUiMockup({ controller }: { controller: MockVotrController }) {
    const { state, telemetry } = controller;
    const [routingName, setRoutingName] = React.useState('My routing');

    return <div className='votr-sb-viewport'>
        <MockVotrStage state={state} telemetry={telemetry} />

        <div className='vor-overlay'>
            {state.showSidebar && <div className='vor-controls'>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <h1 style={{ margin: 0, fontSize: '1.5rem', letterSpacing: '-0.03em' }}>Virus on the Rock</h1>
                    <button
                        className='vor-chip vor-toggle-small'
                        type='button'
                        onClick={() => controller.patch({ showSidebar: false })}
                        title='Hide Sidebar'
                        style={{ minWidth: '36px', height: '36px', padding: 0, fontSize: '1.3rem' }}
                    >
                        ←
                    </button>
                </div>

                <section className='vor-card vor-title'>
                    <p>Minimal audio-reactive virus viewer. Drag a structure or audio file anywhere onto the viewport, or use the inputs below.</p>
                </section>

                <section className='vor-card'>
                    <h2 className='vor-section-title'>Load Structure</h2>
                    <div className='vor-stack'>
                        <label className='vor-label' htmlFor='cur-pdb'>PDB ID</label>
                        <div className='vor-row'>
                            <input
                                id='cur-pdb'
                                className='vor-input'
                                value={state.pdbId}
                                onChange={e => controller.patch({ pdbId: e.target.value })}
                                onKeyDown={e => { if (e.key === 'Enter') controller.loadPdb(state.pdbId); }}
                            />
                            <button className='vor-button vor-primary' type='button' onClick={() => controller.loadPdb(state.pdbId)}>Load</button>
                        </div>
                        <div className='vor-chip-row'>
                            {MockPdbExamples.map(ex => (
                                <button
                                    key={ex}
                                    type='button'
                                    className={`vor-chip ${state.pdbId.toLowerCase() === ex ? 'vor-active' : ''}`}
                                    onClick={() => controller.loadPdb(ex)}
                                >
                                    {ex.toUpperCase()}
                                </button>
                            ))}
                            <button
                                type='button'
                                className={`vor-chip ${state.randomPerSong ? 'vor-active' : ''}`}
                                onClick={() => controller.patch({ randomPerSong: !state.randomPerSong })}
                            >
                                Random
                            </button>
                        </div>
                        <span className='vor-label'>Mesoscale</span>
                        <div className='vor-chip-row'>
                            {MockMesoscaleCatalog.map(m => (
                                <button
                                    key={m.id}
                                    type='button'
                                    className='vor-chip'
                                    title={m.description}
                                    onClick={() => controller.loadMesoscale(m.id)}
                                >
                                    {m.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </section>

                <section className='vor-card'>
                    <h2 className='vor-section-title'>Audio</h2>
                    <div className='vor-stack'>
                        <label className='vor-label' htmlFor='cur-audio-src'>Audio Source</label>
                        <select
                            id='cur-audio-src'
                            className='vor-select'
                            value={state.audioUrl}
                            onChange={e => {
                                const preset = MockAudioStreamPresets.find(p => p.url === e.target.value);
                                controller.patch({ audioUrl: e.target.value, currentAudioLabel: preset?.label ?? 'Custom URL' });
                            }}
                        >
                            {MockAudioStreamPresets.map(p => <option key={p.url} value={p.url}>{p.label}</option>)}
                        </select>
                        <div className='vor-button-row'>
                            <button
                                className='vor-button vor-primary'
                                type='button'
                                onClick={() => controller.patch({ audioPlaying: !state.audioPlaying })}
                            >
                                {state.audioPlaying ? 'Pause Current' : 'Play Current'}
                            </button>
                        </div>
                    </div>
                </section>

                <section className='vor-card'>
                    <h2 className='vor-section-title'>Stem Separation</h2>
                    <div className='vor-stack'>
                        <div className='vor-chip-row'>
                            {(['off', ...StemModelIds] as const).map(id => (
                                <button
                                    key={id}
                                    type='button'
                                    className={`vor-chip ${state.stemModel === id ? 'vor-active' : ''}`}
                                    onClick={() => controller.patch({ stemModel: id })}
                                >
                                    {id === 'off' ? 'Off' : StemModels[id].label}
                                </button>
                            ))}
                        </div>
                        <div className='vor-stem-meters'>
                            {StemNames.map(stem => (
                                <div key={stem} className='vor-stem-meter'>
                                    <span>{stem}</span>
                                    <div><i style={{ width: `${Math.round(telemetry.stems[stem] * 100)}%`, background: StemMeterColors[stem], opacity: state.stemModel === 'off' ? 0.45 : 1 }} /></div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                <section className='vor-card'>
                    <h2 className='vor-section-title'>Audio Routing</h2>
                    <div className='vor-stack'>
                        {state.routes.map(route => {
                            const val = telemetry.routeValues.get(route.id) ?? 0;
                            const max = maxScopeLevel(route.target);
                            return <div key={route.id} className={`vor-route ${route.enabled ? '' : 'vor-route-off'}`}>
                                <div className='vor-route-row'>
                                    <input
                                        type='checkbox'
                                        checked={route.enabled}
                                        onChange={e => controller.updateRoute(route.id, { enabled: e.target.checked })}
                                    />
                                    <select
                                        className='vor-select'
                                        value={route.source}
                                        onChange={e => controller.updateRoute(route.id, { source: e.target.value as typeof route.source })}
                                    >
                                        {AudioRouteSources.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                    </select>
                                    <select
                                        className='vor-select vor-route-mode'
                                        value={route.mode}
                                        onChange={e => controller.updateRoute(route.id, { mode: e.target.value as 'level' | 'onset' })}
                                    >
                                        <option value='level'>Level</option>
                                        <option value='onset'>Hits</option>
                                    </select>
                                    <button className='vor-chip vor-route-remove' type='button' onClick={() => controller.removeRoute(route.id)}>×</button>
                                </div>
                                <div className='vor-route-row'>
                                    <span className='vor-route-arrow'>→</span>
                                    <select
                                        className='vor-select'
                                        value={route.target}
                                        onChange={e => controller.updateRoute(route.id, { target: e.target.value as AudioRouteTarget })}
                                    >
                                        {AudioRouteTargets.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                    </select>
                                    <select
                                        className='vor-select vor-route-mode'
                                        value={route.curve}
                                        onChange={e => controller.updateRoute(route.id, { curve: e.target.value as AudioRouteCurve })}
                                    >
                                        {AudioRouteCurves.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                    </select>
                                </div>
                                <div className='vor-route-row vor-route-who'>
                                    <span className='vor-route-who-label'>Who</span>
                                    <span className='vor-route-who-fixed'>{max === 'all' ? 'the whole view' : route.affect.level}</span>
                                </div>
                                <div className='vor-route-row'>
                                    <label className='vor-route-gain'>
                                        Gain {route.gain.toFixed(2)}
                                        <input
                                            type='range'
                                            min='0'
                                            max='20'
                                            step='0.1'
                                            value={Math.min(20, route.gain)}
                                            onChange={e => controller.updateRoute(route.id, { gain: parseFloat(e.target.value) })}
                                        />
                                    </label>
                                    <div className='vor-route-meter'><i style={{ width: `${Math.min(100, val * 12.5)}%` }} /></div>
                                </div>
                            </div>;
                        })}
                        <div className='vor-chip-row'>
                            <button className='vor-chip' type='button' onClick={() => controller.addRoute('default')}>+ Add route</button>
                            <button className='vor-chip' type='button' onClick={() => controller.addRoute('wave')}>+ Instance wave</button>
                            <button className='vor-chip' type='button' onClick={() => controller.resetDefaultRoutes()}>Defaults</button>
                        </div>
                        <div className='vor-routing-save'>
                            <input className='vor-input' value={routingName} onChange={e => setRoutingName(e.target.value)} />
                            <button className='vor-chip' type='button'>Save</button>
                            <select className='vor-select' value='' onChange={e => { if (e.target.value) controller.applyInspired(e.target.value); }}>
                                <option value=''>Saved…</option>
                                {InspiredRoutings.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
                            </select>
                        </div>
                    </div>
                </section>

                <section className='vor-card'>
                    <h2 className='vor-section-title'>Prominence</h2>
                    <AudioProminenceRadar
                        sources={DefaultAudioBandDefinitions}
                        prominence={telemetry.prominence}
                        level={telemetry.bands}
                        onset={telemetry.onsets}
                        size={190}
                    />
                </section>

                <section className='vor-card'>
                    <h2 className='vor-section-title'>Representation</h2>
                    <div className='vor-chip-row'>
                        {(['spacefill', 'blob-surface'] as const).map(mode => (
                            <button
                                key={mode}
                                type='button'
                                className={`vor-chip ${state.representationMode === mode ? 'vor-active' : ''}`}
                                onClick={() => controller.patch({ representationMode: mode })}
                            >
                                {mode === 'spacefill' ? 'Spacefill' : 'Blob Surface'}
                            </button>
                        ))}
                    </div>
                </section>

                <section className='vor-card'>
                    <h2 className='vor-section-title'>Audio Presets</h2>
                    <div className='vor-chip-row'>
                        {MockFeaturedPresets.map(name => (
                            <button
                                key={name}
                                type='button'
                                className={`vor-chip ${state.activePreset === name ? 'vor-active' : ''}`}
                                title={AudioReactivePresetDefinitions.find(p => p.name === name)?.description}
                                onClick={() => controller.applyPreset(name)}
                            >
                                {formatPresetTitle(name)}
                            </button>
                        ))}
                    </div>
                </section>

                <section className='vor-card'>
                    <h2 className='vor-section-title'>Motion Targets</h2>
                    <div className='vor-chip-row'>
                        <button type='button' className={`vor-chip ${state.atomWiggleEnabled ? 'vor-active' : ''}`} onClick={() => controller.patch({ atomWiggleEnabled: !state.atomWiggleEnabled })}>Atom Wiggle</button>
                        <button type='button' className={`vor-chip ${state.instanceTumbleEnabled ? 'vor-active' : ''}`} onClick={() => controller.patch({ instanceTumbleEnabled: !state.instanceTumbleEnabled })}>Instance Beats</button>
                        <button type='button' className={`vor-chip ${state.objectTransformEnabled ? 'vor-active' : ''}`} onClick={() => controller.patch({ objectTransformEnabled: !state.objectTransformEnabled })}>Whole Object</button>
                    </div>
                </section>

                <section className='vor-card'>
                    <h2 className='vor-section-title'>Visualizers</h2>
                    <div className='vor-chip-row'>
                        <button type='button' className={`vor-chip ${state.showHistogramBars ? 'vor-active' : ''}`} onClick={() => controller.patch({ showHistogramBars: !state.showHistogramBars })}>{state.showHistogramBars ? 'Histogram On' : 'Histogram Off'}</button>
                        <button type='button' className={`vor-chip ${state.showWaveformLine ? 'vor-active' : ''}`} onClick={() => controller.patch({ showWaveformLine: !state.showWaveformLine })}>{state.showWaveformLine ? 'Wave Line On' : 'Wave Line Off'}</button>
                        <button type='button' className={`vor-chip ${state.showRadialVisualizer ? 'vor-active' : ''}`} onClick={() => controller.patch({ showRadialVisualizer: !state.showRadialVisualizer })}>{state.showRadialVisualizer ? 'Circle On' : 'Circle Off'}</button>
                    </div>
                </section>
            </div>}

            {!state.showSidebar && (
                <div style={{ position: 'absolute', top: '18px', left: '18px', zIndex: 40, display: 'flex', alignItems: 'center', gap: '12px', pointerEvents: 'auto' }}>
                    <h1 style={{ margin: 0, fontSize: '1.5rem', letterSpacing: '-0.03em' }}>Virus on the Rock</h1>
                    <button
                        className='vor-chip vor-toggle-small'
                        type='button'
                        onClick={() => controller.patch({ showSidebar: true })}
                        style={{ minWidth: '36px', height: '36px', padding: 0, fontSize: '1.3rem', lineHeight: 1 }}
                    >
                        →
                    </button>
                </div>
            )}

            {state.showSessionInfo && (
                <div className='vor-status'>
                    <section className='vor-card' style={{ position: 'relative' }}>
                        <button
                            className='vor-chip vor-toggle-small'
                            type='button'
                            onClick={() => controller.patch({ showSessionInfo: false })}
                            style={{ position: 'absolute', top: '14px', right: '14px', minWidth: '28px', height: '28px', padding: 0, fontSize: '1.1rem' }}
                        >
                            ✕
                        </button>
                        <h2 className='vor-section-title'>Session</h2>
                        <p className='vor-status-text'>{state.currentStructureLabel}</p>
                        <dl className='vor-status-grid'>
                            <div><dt>Audio</dt><dd>{state.currentAudioLabel}</dd></div>
                            <div><dt>Playback</dt><dd>{state.audioPlaying ? 'Playing' : 'Stopped'}</dd></div>
                            <div><dt>Preset</dt><dd>{formatPresetTitle(state.activePreset)}</dd></div>
                            <div><dt>Axis Mode</dt><dd>{state.axisCycleEnabled ? 'Beat Cycle · 5-fold' : 'Manual'}</dd></div>
                        </dl>
                    </section>
                </div>
            )}

            {!state.showSessionInfo && (
                <button
                    className='vor-chip vor-toggle-small'
                    type='button'
                    onClick={() => controller.patch({ showSessionInfo: true })}
                    style={{ position: 'absolute', bottom: '18px', right: '18px', zIndex: 10, minWidth: '36px', height: '36px', padding: 0, fontSize: '1.1rem', pointerEvents: 'auto' }}
                >
                    i
                </button>
            )}
        </div>
    </div>;
}
