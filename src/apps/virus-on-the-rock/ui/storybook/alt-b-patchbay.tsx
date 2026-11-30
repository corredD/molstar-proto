/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { AudioProminenceRadar } from '../../../../mol-plugin-ui/controls/audio-prominence-radar';
import { StemNames } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import { MockVotrStage } from './mock-stage';
import {
    DefaultAudioBandDefinitions,
    MockFeaturedPresets,
    MockMaxNarrowedSlots,
    MockMesoscaleCatalog,
    MockPdbExamples,
    StemModelIds,
    StemModels,
    countNarrowedRoutes,
    formatPresetTitle,
    type MockVotrController,
} from './mock-state';
import { StemMeterColors, UpgradedClipPanel, UpgradedRouteCard } from './upgraded-cards';

/**
 * Alternative B: Patchbay Studio
 * Organizes the UI around the actual signal chain:
 * Sources & Stems (left) -> Audio Routes (center) -> Motion Targets & Stage (right).
 */
export function AltBPatchbayMockup({ controller }: { controller: MockVotrController }) {
    const { state, telemetry } = controller;
    const [rackOpen, setRackOpen] = React.useState(true);
    const [inspectorOpen, setInspectorOpen] = React.useState(false);
    const [hoveredRouteId, setHoveredRouteId] = React.useState<number | undefined>(undefined);
    const narrowedCount = countNarrowedRoutes(state.routes);

    const hoveredRoute = state.routes.find(r => r.id === hoveredRouteId);
    const symDrive = telemetry.routeValues.get(state.routes.find(r => r.target === 'symAxis')?.id ?? -1) ?? 0;
    const wiggleDrive = telemetry.routeValues.get(state.routes.find(r => r.target === 'wiggle')?.id ?? -1) ?? 0;
    const glowDrive = telemetry.routeValues.get(state.routes.find(r => r.target === 'illumination')?.id ?? -1) ?? 0;
    const waveDrive = telemetry.routeValues.get(state.routes.find(r => r.target === 'instanceWave')?.id ?? -1) ?? 0;

    return <div className='votr-sb-viewport'>
        <MockVotrStage state={state} telemetry={telemetry} />

        {/* Top Bar */}
        <header className='votr-a-topbar'>
            <div className='votr-alt-pill'>
                <span className='votr-a-brand'>Virus on the Rock · Patchbay</span>
                <span className='votr-badge is-accent'>{state.currentStructureLabel}</span>
            </div>

            <div className='votr-alt-pill'>
                <button
                    type='button'
                    className='votr-alt-btn is-primary'
                    onClick={() => controller.patch({ audioPlaying: !state.audioPlaying })}
                >
                    {state.audioPlaying ? '⏸ Pause' : '▶ Play'}
                </button>
                <span style={{ fontSize: '0.8rem', color: 'var(--vor-text-dim)' }}>{state.currentAudioLabel}</span>
                <select
                    className='votr-compact-select'
                    value={state.activePreset}
                    onChange={e => controller.applyPreset(e.target.value as typeof state.activePreset)}
                >
                    {MockFeaturedPresets.map(p => <option key={p} value={p}>{formatPresetTitle(p)}</option>)}
                </select>
            </div>

            <div className='votr-alt-pill'>
                <button
                    type='button'
                    className={`votr-alt-btn ${state.recording ? 'is-recording' : ''}`}
                    onClick={() => controller.toggleRecording()}
                >
                    <span className='votr-rec-dot' />
                    {state.recording ? `Stop ${state.recordingSeconds.toFixed(0)}s` : 'Record'}
                </button>
                <button
                    type='button'
                    className={`votr-alt-btn ${inspectorOpen ? 'is-active' : ''}`}
                    onClick={() => setInspectorOpen(v => !v)}
                >
                    Scene &amp; Tuning
                </button>
                <button
                    type='button'
                    className='votr-alt-btn'
                    onClick={() => setRackOpen(v => !v)}
                >
                    {rackOpen ? 'Collapse Rack' : 'Open Rack'}
                </button>
            </div>
        </header>

        {/* Optional Right Slide-Over Inspector (Structures, Prominence Tuning, Sensitivities) */}
        {inspectorOpen && (
            <aside className='votr-b-inspector'>
                <div className='votr-a-drawer-head'>
                    <h2>Scene &amp; Calibration</h2>
                    <button type='button' className='votr-alt-btn' onClick={() => setInspectorOpen(false)}>✕</button>
                </div>

                <div className='votr-a-section'>
                    <div className='votr-a-section-title'><span>Structures</span></div>
                    <div className='vor-row'>
                        <input className='votr-compact-input' style={{ flex: 1 }} value={state.pdbId} onChange={e => controller.patch({ pdbId: e.target.value })} />
                        <button type='button' className='votr-alt-btn is-primary' onClick={() => controller.loadPdb(state.pdbId)}>Load</button>
                    </div>
                    <div className='vor-chip-row'>
                        {MockPdbExamples.map(ex => (
                            <button key={ex} type='button' className={`votr-alt-btn ${state.pdbId === ex ? 'is-active' : ''}`} onClick={() => controller.loadPdb(ex)}>
                                {ex.toUpperCase()}
                            </button>
                        ))}
                        {MockMesoscaleCatalog.slice(0, 3).map(m => (
                            <button key={m.id} type='button' className='votr-alt-btn' onClick={() => controller.loadMesoscale(m.id)}>{m.label}</button>
                        ))}
                    </div>
                </div>

                <div className='votr-a-section'>
                    <div className='votr-a-section-title'><span>Prominence Radar</span></div>
                    <AudioProminenceRadar
                        sources={DefaultAudioBandDefinitions}
                        prominence={telemetry.prominence}
                        level={telemetry.bands}
                        onset={telemetry.onsets}
                        size={164}
                    />
                    <label className='votr-mini-field'>
                        <span>Onset Weight ({state.onsetWeight.toFixed(2)})</span>
                        <input type='range' min='0' max='2' step='0.05' value={state.onsetWeight} onChange={e => controller.patch({ onsetWeight: parseFloat(e.target.value) })} />
                    </label>
                    <label className='votr-mini-field'>
                        <span>Temperature ({state.prominenceTemperature.toFixed(1)})</span>
                        <input type='range' min='0.5' max='12' step='0.5' value={state.prominenceTemperature} onChange={e => controller.patch({ prominenceTemperature: parseFloat(e.target.value) })} />
                    </label>
                </div>

                <div className='votr-a-section'>
                    <div className='votr-a-section-title'><span>Clip Reactivity (D4)</span></div>
                    <UpgradedClipPanel controller={controller} />
                </div>
            </aside>
        )}

        {/* Bottom 3-Column Signal-Flow Rack */}
        {rackOpen && (
            <section className='votr-b-dock' aria-label='Signal Flow Rack'>
                {/* Column 1: Sources & Stems */}
                <div className='votr-b-col'>
                    <div className='votr-a-section-title'>
                        <span>1. Inputs (Stems &amp; Bands)</span>
                        <span className='votr-badge'>{state.stemModel === 'off' ? 'Bands' : state.stemProvider.toUpperCase()}</span>
                    </div>
                    <div className='vor-chip-row'>
                        {(['off', ...StemModelIds] as const).map(id => (
                            <button
                                key={id}
                                type='button'
                                className={`votr-alt-btn ${state.stemModel === id ? 'is-active' : ''}`}
                                style={{ padding: '3px 8px', fontSize: '0.73rem' }}
                                onClick={() => controller.patch({ stemModel: id })}
                            >
                                {id === 'off' ? 'Off' : StemModels[id].label.split(' ')[0]}
                            </button>
                        ))}
                    </div>
                    <div className='votr-b-col-scroll'>
                        {StemNames.map(stem => {
                            const active = hoveredRoute?.source === `stem${stem[0].toUpperCase()}${stem.slice(1)}`;
                            return <div key={stem} className='votr-b-meter-row' style={{ color: active ? '#fff' : undefined }}>
                                <span>{stem}</span>
                                <div className='votr-b-meter-track'>
                                    <i className='votr-b-meter-fill' style={{ width: `${Math.round(telemetry.stems[stem] * 100)}%`, background: StemMeterColors[stem] }} />
                                </div>
                                <span>{Math.round(telemetry.stems[stem] * 100)}</span>
                            </div>;
                        })}
                        {DefaultAudioBandDefinitions.map(b => (
                            <div key={b.key} className='votr-b-meter-row' style={{ color: hoveredRoute?.source === b.key ? '#fff' : undefined }}>
                                <span>{b.label}</span>
                                <div className='votr-b-meter-track'>
                                    <i className='votr-b-meter-fill' style={{ width: `${Math.round(telemetry.bands[b.key] * 100)}%`, background: '#79b8ff' }} />
                                </div>
                                <span>{Math.round(telemetry.prominence[b.key] * 100)}%</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Column 2: Patch Matrix (Routes) */}
                <div className='votr-b-col'>
                    <div className='votr-a-section-title'>
                        <span>2. Patch Routes ({state.routes.length})</span>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <span className={`votr-badge ${narrowedCount >= MockMaxNarrowedSlots ? 'is-warn' : 'is-accent'}`}>
                                {narrowedCount} / {MockMaxNarrowedSlots} Who
                            </span>
                            <button type='button' className='votr-alt-btn' style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => controller.addRoute('default')}>+ Route</button>
                            <button type='button' className='votr-alt-btn' style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => controller.addRoute('wave')}>+ Wave</button>
                            <button type='button' className='votr-alt-btn' style={{ padding: '3px 8px', fontSize: '0.74rem' }} onClick={() => controller.resetDefaultRoutes()}>Defaults</button>
                        </div>
                    </div>
                    <div className='votr-b-col-scroll'>
                        {state.routes.map(route => (
                            <UpgradedRouteCard
                                key={route.id}
                                controller={controller}
                                route={route}
                                narrowedCount={narrowedCount}
                                highlighted={hoveredRouteId === route.id}
                                onHover={setHoveredRouteId}
                            />
                        ))}
                    </div>
                </div>

                {/* Column 3: Targets & Stage */}
                <div className='votr-b-col'>
                    <div className='votr-a-section-title'>
                        <span>3. Visual Outputs</span>
                        <span className='votr-badge is-ok'>{state.axisCycleEnabled ? 'Beat Cycle' : 'Manual'}</span>
                    </div>
                    <div className='votr-b-col-scroll'>
                        {[
                            { key: 'symAxis', label: 'Sym Axes', val: symDrive, enabled: state.instanceTumbleEnabled, toggle: () => controller.patch({ instanceTumbleEnabled: !state.instanceTumbleEnabled }) },
                            { key: 'wiggle', label: 'Wiggle', val: wiggleDrive, enabled: state.atomWiggleEnabled, toggle: () => controller.patch({ atomWiggleEnabled: !state.atomWiggleEnabled }) },
                            { key: 'illumination', label: 'Glow', val: glowDrive, enabled: true },
                            { key: 'instanceWave', label: 'Wave', val: waveDrive, enabled: true },
                        ].map(ch => (
                            <div key={ch.key} className='votr-b-meter-row' style={{ color: hoveredRoute?.target === ch.key ? '#fff' : undefined }}>
                                <span style={{ cursor: ch.toggle ? 'pointer' : 'default', opacity: ch.enabled ? 1 : 0.45 }} onClick={ch.toggle}>{ch.label}</span>
                                <div className='votr-b-meter-track'>
                                    <i className='votr-b-meter-fill' style={{ width: `${Math.min(100, ch.val * 12)}%`, background: '#1fd1a5' }} />
                                </div>
                                <span>{ch.val.toFixed(1)}</span>
                            </div>
                        ))}

                        <div className='votr-a-section-title' style={{ marginTop: '6px' }}><span>Axis &amp; Overlays</span></div>
                        <div className='vor-chip-row'>
                            {(['x', 'y', 'z'] as const).map(ax => (
                                <button
                                    key={ax}
                                    type='button'
                                    className={`votr-alt-btn ${state.axisSource !== 'assembly' && state.localAxis === ax ? 'is-active' : ''}`}
                                    style={{ padding: '3px 8px', fontSize: '0.73rem' }}
                                    onClick={() => controller.patch({ axisSource: 'local', localAxis: ax, axisCycleEnabled: false })}
                                >
                                    {ax.toUpperCase()}
                                </button>
                            ))}
                            <button
                                type='button'
                                className={`votr-alt-btn ${state.axisCycleEnabled ? 'is-active' : ''}`}
                                style={{ padding: '3px 8px', fontSize: '0.73rem' }}
                                onClick={() => controller.patch({ axisCycleEnabled: !state.axisCycleEnabled })}
                            >
                                Cycle
                            </button>
                        </div>
                        <div className='vor-chip-row'>
                            <button type='button' className={`votr-alt-btn ${state.showHistogramBars ? 'is-active' : ''}`} style={{ padding: '3px 8px', fontSize: '0.73rem' }} onClick={() => controller.patch({ showHistogramBars: !state.showHistogramBars })}>Bars</button>
                            <button type='button' className={`votr-alt-btn ${state.showWaveformLine ? 'is-active' : ''}`} style={{ padding: '3px 8px', fontSize: '0.73rem' }} onClick={() => controller.patch({ showWaveformLine: !state.showWaveformLine })}>Waves</button>
                            <button type='button' className={`votr-alt-btn ${state.showRadialVisualizer ? 'is-active' : ''}`} style={{ padding: '3px 8px', fontSize: '0.73rem' }} onClick={() => controller.patch({ showRadialVisualizer: !state.showRadialVisualizer })}>Ring</button>
                        </div>
                    </div>
                </div>
            </section>
        )}
    </div>;
}
