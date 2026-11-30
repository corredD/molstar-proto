/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { AudioReactivePresetDefinitions } from '../../../../mol-plugin-state/helpers/audio-reactive-presets';
import { StemNames } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import { MockVotrStage } from './mock-stage';
import {
    InspiredRoutings,
    MockAudioStreamPresets,
    MockFeaturedPresets,
    MockMaxNarrowedSlots,
    MockMesoscaleCatalog,
    MockPdbExamples,
    countNarrowedRoutes,
    formatPresetTitle,
    type MockVotrController,
} from './mock-state';
import {
    StemMeterColors,
    UpgradedClipPanel,
    UpgradedProminencePanel,
    UpgradedRouteCard,
    UpgradedStemSeparationPanel,
} from './upgraded-cards';

export type StageDockTab = 'perform' | 'routing' | 'motion' | 'audio' | 'structures';

const RailTabs: readonly { id: StageDockTab, icon: string, label: string }[] = [
    { id: 'perform', icon: '⚡', label: 'Perform' },
    { id: 'routing', icon: '⇄', label: 'Routes' },
    { id: 'motion', icon: '◎', label: 'Motion' },
    { id: 'audio', icon: '♫', label: 'Audio' },
    { id: 'structures', icon: '⬢', label: 'Models' },
];

/**
 * Alternative A: Stage & Dock
 * Separates always-visible live transport (top bar) from 5 focused workspaces in a collapsible left dock.
 */
export function AltAStageDockMockup({
    controller,
    initialTab = 'perform',
    initialDrawerOpen = true,
}: {
    controller: MockVotrController,
    initialTab?: StageDockTab,
    initialDrawerOpen?: boolean,
}) {
    const { state, telemetry } = controller;
    const [activeTab, setActiveTab] = React.useState<StageDockTab>(initialTab);
    const [drawerOpen, setDrawerOpen] = React.useState(initialDrawerOpen);
    const [sessionExpanded, setSessionExpanded] = React.useState(false);
    const narrowedCount = countNarrowedRoutes(state.routes);

    const selectTab = (tab: StageDockTab) => {
        if (activeTab === tab && drawerOpen) {
            setDrawerOpen(false);
        } else {
            setActiveTab(tab);
            setDrawerOpen(true);
        }
    };

    return <div className='votr-sb-viewport'>
        <MockVotrStage state={state} telemetry={telemetry} />

        {/* Persistent Compact Top Transport & Stage Pill */}
        <header className='votr-a-topbar'>
            <div className='votr-alt-pill'>
                <span className='votr-a-brand'>Virus on the Rock</span>
                <button
                    type='button'
                    className='votr-alt-btn'
                    title='Switch or load structure'
                    onClick={() => { setActiveTab('structures'); setDrawerOpen(true); }}
                >
                    <span>{state.pdbId.toUpperCase()}</span>
                    <span className='votr-badge'>{state.representationMode === 'blob-surface' ? 'Blob' : 'Spacefill'}</span>
                </button>
                <button
                    type='button'
                    className={`votr-alt-btn ${state.randomPerSong ? 'is-active' : ''}`}
                    title='Random virus now and on each new song (D14)'
                    onClick={() => controller.patch({ randomPerSong: !state.randomPerSong })}
                >
                    Random
                </button>
            </div>

            <div className='votr-alt-pill'>
                <button
                    type='button'
                    className={`votr-alt-btn is-primary`}
                    onClick={() => controller.patch({ audioPlaying: !state.audioPlaying })}
                >
                    {state.audioPlaying ? '⏸ Pause' : '▶ Play'}
                </button>
                <span
                    className='votr-beat-dot'
                    style={{
                        opacity: state.audioPlaying ? 0.35 + telemetry.beatIntensity * 0.65 : 0.2,
                        transform: `scale(${1 + telemetry.beatIntensity * 0.45})`,
                    }}
                    title='Live beat pulse'
                />
                <span style={{ fontSize: '0.8rem', color: 'var(--vor-text-dim)', maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {state.currentAudioLabel}
                </span>
                <select
                    className='votr-compact-select'
                    aria-label='Active Audio Preset'
                    value={state.activePreset}
                    onChange={e => controller.applyPreset(e.target.value as typeof state.activePreset)}
                >
                    {MockFeaturedPresets.map(p => <option key={p} value={p}>{formatPresetTitle(p)}</option>)}
                </select>
                <button
                    type='button'
                    className={`votr-alt-btn ${state.stemModel !== 'off' ? 'is-active' : ''}`}
                    title='Configure stem separation'
                    onClick={() => { setActiveTab('audio'); setDrawerOpen(true); }}
                >
                    Stems: {state.stemModel === 'off' ? 'Off' : `${state.stemModel.toUpperCase()} · ${state.stemProvider === 'webgpu' ? 'GPU' : 'WASM'}`}
                </button>
            </div>

            <div className='votr-alt-pill'>
                <button
                    type='button'
                    className={`votr-alt-btn ${state.recording ? 'is-recording' : ''}`}
                    title='Record the Mol* canvas and the sound that is heard to one WebM (no SVG overlays, D17)'
                    onClick={() => controller.toggleRecording()}
                >
                    <span className='votr-rec-dot' />
                    {state.recording ? `Stop ${state.recordingSeconds.toFixed(0)}s` : 'Record'}
                </button>
                <button
                    type='button'
                    className='votr-alt-btn'
                    onClick={() => setDrawerOpen(o => !o)}
                >
                    {drawerOpen ? 'Hide Dock' : 'Show Dock'}
                </button>
            </div>
        </header>

        {/* Left Icon Rail + Single-Task Contextual Drawer */}
        <div className='votr-a-workspace'>
            <nav className='votr-a-rail' aria-label='Workspace tabs'>
                {RailTabs.map(tab => (
                    <button
                        key={tab.id}
                        type='button'
                        className={`votr-a-rail-btn ${drawerOpen && activeTab === tab.id ? 'is-active' : ''}`}
                        onClick={() => selectTab(tab.id)}
                        title={tab.label}
                    >
                        <span>{tab.icon}</span>
                        <span>{tab.label}</span>
                    </button>
                ))}
            </nav>

            {drawerOpen && (
                <aside className='votr-a-drawer'>
                    <div className='votr-a-drawer-head'>
                        <h2>{RailTabs.find(t => t.id === activeTab)?.label}</h2>
                        <button className='votr-alt-btn' type='button' onClick={() => setDrawerOpen(false)}>←</button>
                    </div>

                    {activeTab === 'perform' && <>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'>
                                <span>Audio Presets</span>
                                <span className='votr-badge is-accent'>{formatPresetTitle(state.activePreset)}</span>
                            </div>
                            <div className='vor-chip-row'>
                                {MockFeaturedPresets.map(name => (
                                    <button
                                        key={name}
                                        type='button'
                                        className={`votr-alt-btn ${state.activePreset === name ? 'is-active' : ''}`}
                                        title={AudioReactivePresetDefinitions.find(p => p.name === name)?.description}
                                        onClick={() => controller.applyPreset(name)}
                                    >
                                        {formatPresetTitle(name)}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'>
                                <span>Inspired Route Sets</span>
                            </div>
                            <div className='vor-chip-row'>
                                {InspiredRoutings.map(item => (
                                    <button
                                        key={item.name}
                                        type='button'
                                        className='votr-alt-btn'
                                        title={item.description}
                                        onClick={() => controller.applyInspired(item.name)}
                                    >
                                        {item.name}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'>
                                <span>Live Stems &amp; Prominence</span>
                                <span className='votr-badge'>{state.stemModel === 'off' ? 'Band stand-ins' : state.stemModel}</span>
                            </div>
                            <div className='vor-stem-meters'>
                                {StemNames.map(stem => (
                                    <div key={stem} className='vor-stem-meter'>
                                        <span>{stem}</span>
                                        <div><i style={{ width: `${Math.round(telemetry.stems[stem] * 100)}%`, background: StemMeterColors[stem] }} /></div>
                                    </div>
                                ))}
                            </div>
                            <UpgradedProminencePanel controller={controller} />
                        </div>

                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Quick Toggles &amp; Overlays</span></div>
                            <div className='vor-chip-row'>
                                <button type='button' className={`votr-alt-btn ${state.atomWiggleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ atomWiggleEnabled: !state.atomWiggleEnabled })}>Wiggle</button>
                                <button type='button' className={`votr-alt-btn ${state.instanceTumbleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ instanceTumbleEnabled: !state.instanceTumbleEnabled })}>Instances</button>
                                <button type='button' className={`votr-alt-btn ${state.objectTransformEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ objectTransformEnabled: !state.objectTransformEnabled })}>Whole Obj</button>
                                <button type='button' className={`votr-alt-btn ${state.showHistogramBars ? 'is-active' : ''}`} onClick={() => controller.patch({ showHistogramBars: !state.showHistogramBars })}>Bars</button>
                                <button type='button' className={`votr-alt-btn ${state.showWaveformLine ? 'is-active' : ''}`} onClick={() => controller.patch({ showWaveformLine: !state.showWaveformLine })}>Waves</button>
                                <button type='button' className={`votr-alt-btn ${state.showRadialVisualizer ? 'is-active' : ''}`} onClick={() => controller.patch({ showRadialVisualizer: !state.showRadialVisualizer })}>Ring</button>
                            </div>
                        </div>
                    </>}

                    {activeTab === 'routing' && <>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'>
                                <span>Active Routes ({state.routes.length})</span>
                                <span className={`votr-badge ${narrowedCount >= MockMaxNarrowedSlots ? 'is-warn' : 'is-accent'}`}>
                                    {narrowedCount} / {MockMaxNarrowedSlots} Who
                                </span>
                            </div>
                            <div className='vor-stack'>
                                {state.routes.map(route => (
                                    <UpgradedRouteCard
                                        key={route.id}
                                        controller={controller}
                                        route={route}
                                        narrowedCount={narrowedCount}
                                    />
                                ))}
                            </div>
                            <div className='vor-chip-row'>
                                <button type='button' className='votr-alt-btn' onClick={() => controller.addRoute('default')}>+ Add route</button>
                                <button type='button' className='votr-alt-btn' onClick={() => controller.addRoute('wave')}>+ Instance wave</button>
                                <button type='button' className='votr-alt-btn' onClick={() => controller.resetDefaultRoutes()}>Defaults</button>
                            </div>
                        </div>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Routing Library</span></div>
                            <div className='vor-routing-save'>
                                <input className='votr-compact-input' style={{ flex: 1 }} defaultValue='My routing' />
                                <button type='button' className='votr-alt-btn'>Save</button>
                                <button type='button' className='votr-alt-btn'>Export</button>
                                <button type='button' className='votr-alt-btn'>Import</button>
                            </div>
                        </div>
                    </>}

                    {activeTab === 'motion' && <>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Motion Targets</span></div>
                            <div className='vor-chip-row'>
                                <button type='button' className={`votr-alt-btn ${state.atomWiggleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ atomWiggleEnabled: !state.atomWiggleEnabled })}>Atom Wiggle</button>
                                <button type='button' className={`votr-alt-btn ${state.instanceTumbleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ instanceTumbleEnabled: !state.instanceTumbleEnabled })}>Instance Beats</button>
                                <button type='button' className={`votr-alt-btn ${state.objectTransformEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ objectTransformEnabled: !state.objectTransformEnabled })}>Whole Object</button>
                            </div>
                            {state.objectTransformEnabled && (
                                <div className='vor-chip-row'>
                                    <button type='button' className={`votr-alt-btn ${state.objectTransformMode === 'uniform' ? 'is-active' : ''}`} onClick={() => controller.patch({ objectTransformMode: 'uniform' })}>Uniform</button>
                                    <button type='button' className={`votr-alt-btn ${state.objectTransformMode === 'spectral' ? 'is-active' : ''}`} onClick={() => controller.patch({ objectTransformMode: 'spectral' })}>Spectral</button>
                                </div>
                            )}
                        </div>

                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'>
                                <span>Axis Mode</span>
                                <button type='button' className={`votr-alt-btn ${state.axisModeEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ axisModeEnabled: !state.axisModeEnabled })}>
                                    {state.axisModeEnabled ? 'On' : 'Off'}
                                </button>
                            </div>
                            {state.axisModeEnabled && <>
                                <div className='vor-chip-row'>
                                    {(['x', 'y', 'z'] as const).map(ax => (
                                        <button
                                            key={ax}
                                            type='button'
                                            className={`votr-alt-btn ${state.axisSource !== 'assembly' && state.localAxis === ax ? 'is-active' : ''}`}
                                            onClick={() => controller.patch({ axisSource: 'local', localAxis: ax, axisCycleEnabled: false })}
                                        >
                                            {ax.toUpperCase()}
                                        </button>
                                    ))}
                                    <button
                                        type='button'
                                        className={`votr-alt-btn ${state.axisSource === 'assembly' ? 'is-active' : ''}`}
                                        onClick={() => controller.patch({ axisSource: 'assembly' })}
                                    >
                                        Assembly
                                    </button>
                                    <button
                                        type='button'
                                        className={`votr-alt-btn ${state.axisCycleEnabled ? 'is-active' : ''}`}
                                        onClick={() => controller.patch({ axisCycleEnabled: !state.axisCycleEnabled })}
                                    >
                                        {state.axisCycleEnabled ? 'Beat Cycle' : 'Manual'}
                                    </button>
                                </div>
                                <div className='vor-chip-row'>
                                    {['local:x', 'local:y', 'local:z', 'assembly:5', 'assembly:3', 'assembly:2'].map(t => (
                                        <button
                                            key={t}
                                            type='button'
                                            className={`votr-alt-btn ${state.cycleTargets.includes(t) ? 'is-active' : ''}`}
                                            onClick={() => controller.toggleCycleTarget(t)}
                                        >
                                            {t.startsWith('local:') ? t.slice(6).toUpperCase() : `${t.slice(9)}-fold`}
                                        </button>
                                    ))}
                                </div>
                                <label className='votr-mini-field'>
                                    <span>Cycle Every {state.axisCycleEvery} Rises (D14)</span>
                                    <input
                                        type='range'
                                        min='1'
                                        max='8'
                                        step='1'
                                        value={state.axisCycleEvery}
                                        onChange={e => controller.patch({ axisCycleEvery: parseInt(e.target.value, 10) })}
                                    />
                                </label>
                            </>}
                        </div>

                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Clip Reactivity (D4)</span></div>
                            <UpgradedClipPanel controller={controller} />
                        </div>

                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'>
                                <span>Effect Sensitivities</span>
                                <button type='button' className={`votr-alt-btn ${state.lodScaleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ lodScaleEnabled: !state.lodScaleEnabled })}>
                                    LOD Scale {state.lodScaleEnabled ? 'On' : 'Off'}
                                </button>
                            </div>
                            <label className='votr-mini-field'>
                                <span>Axis Amplitude ({state.assemblyAxisAmplitudeScale.toFixed(1)})</span>
                                <input type='range' min='0' max='200' step='1' value={state.assemblyAxisAmplitudeScale} onChange={e => controller.patch({ assemblyAxisAmplitudeScale: parseFloat(e.target.value) })} />
                            </label>
                            <label className='votr-mini-field'>
                                <span>Atom Wiggle ({state.wiggleEffectScale.toFixed(2)})</span>
                                <input type='range' min='0' max='16' step='0.1' value={state.wiggleEffectScale} onChange={e => controller.patch({ wiggleEffectScale: parseFloat(e.target.value) })} />
                            </label>
                            <label className='votr-mini-field'>
                                <span>Instance Beat ({state.tumbleEffectScale.toFixed(1)})</span>
                                <input type='range' min='0' max='200' step='1' value={state.tumbleEffectScale} onChange={e => controller.patch({ tumbleEffectScale: parseFloat(e.target.value) })} />
                            </label>
                        </div>
                    </>}

                    {activeTab === 'audio' && <>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Stream &amp; Track</span></div>
                            <select
                                className='votr-compact-select'
                                value={state.audioUrl}
                                onChange={e => {
                                    const preset = MockAudioStreamPresets.find(p => p.url === e.target.value);
                                    controller.patch({ audioUrl: e.target.value, currentAudioLabel: preset?.label ?? 'Custom URL' });
                                }}
                            >
                                {MockAudioStreamPresets.map(p => <option key={p.url} value={p.url}>{p.label}</option>)}
                            </select>
                            <div className='vor-row'>
                                <input className='votr-compact-input' style={{ flex: 1 }} value={state.audioUrl} onChange={e => controller.patch({ audioUrl: e.target.value })} />
                                <button type='button' className='votr-alt-btn is-primary' onClick={() => controller.patch({ audioPlaying: true })}>Load</button>
                            </div>
                        </div>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Stem Separation (D5)</span></div>
                            <UpgradedStemSeparationPanel controller={controller} />
                        </div>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Prominence Calibration (D5)</span></div>
                            <UpgradedProminencePanel controller={controller} />
                        </div>
                    </>}

                    {activeTab === 'structures' && <>
                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Load PDB / Virions (D1: Adds in View)</span></div>
                            <div className='vor-row'>
                                <input
                                    className='votr-compact-input'
                                    style={{ flex: 1 }}
                                    value={state.pdbId}
                                    onChange={e => controller.patch({ pdbId: e.target.value })}
                                    onKeyDown={e => { if (e.key === 'Enter') controller.loadPdb(state.pdbId); }}
                                />
                                <button type='button' className='votr-alt-btn is-primary' onClick={() => controller.loadPdb(state.pdbId)}>Add PDB</button>
                            </div>
                            <div className='vor-chip-row'>
                                {MockPdbExamples.map(ex => (
                                    <button key={ex} type='button' className={`votr-alt-btn ${state.pdbId === ex ? 'is-active' : ''}`} onClick={() => controller.loadPdb(ex)}>
                                        {ex.toUpperCase()}
                                    </button>
                                ))}
                                {MockMesoscaleCatalog.map(m => (
                                    <button key={m.id} type='button' className='votr-alt-btn' title={m.description} onClick={() => controller.loadMesoscale(m.id)}>
                                        {m.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Representation</span></div>
                            <div className='vor-chip-row'>
                                <button type='button' className={`votr-alt-btn ${state.representationMode === 'blob-surface' ? 'is-active' : ''}`} onClick={() => controller.patch({ representationMode: 'blob-surface' })}>Blob Surface</button>
                                <button type='button' className={`votr-alt-btn ${state.representationMode === 'spacefill' ? 'is-active' : ''}`} onClick={() => controller.patch({ representationMode: 'spacefill' })}>Spacefill</button>
                            </div>
                        </div>

                        <div className='votr-a-section'>
                            <div className='votr-a-section-title'><span>Loaded Structures ({state.entries.length})</span></div>
                            {state.entries.map(entry => (
                                <div key={entry.ref} className='vor-entry-row'>
                                    <button
                                        type='button'
                                        className='votr-alt-btn'
                                        style={{ padding: '2px 7px' }}
                                        onClick={() => controller.patch({
                                            entries: state.entries.map(e => e.ref === entry.ref ? { ...e, hidden: !e.hidden } : e),
                                        })}
                                    >
                                        {entry.hidden ? '○' : '●'}
                                    </button>
                                    <span className='vor-entry-label' style={{ opacity: entry.hidden ? 0.45 : 1 }}>{entry.label}</span>
                                    <button
                                        type='button'
                                        className='votr-alt-btn'
                                        onClick={() => controller.patch({ entries: state.entries.filter(e => e.ref !== entry.ref) })}
                                    >
                                        Remove
                                    </button>
                                </div>
                            ))}
                        </div>
                    </>}
                </aside>
            )}
        </div>

        {/* Bottom-Right Micro Session Pill (replaces heavy Session card) */}
        <div className='votr-a-session-pill'>
            {!sessionExpanded ? (
                <button type='button' className='votr-alt-pill' style={{ cursor: 'pointer' }} onClick={() => setSessionExpanded(true)}>
                    <span className={`votr-badge ${state.audioPlaying ? 'is-ok' : ''}`}>{state.audioPlaying ? 'Playing' : 'Paused'}</span>
                    <span>{state.currentStructureLabel}</span>
                    <span style={{ color: 'var(--vor-text-dim)' }}>· {state.axisCycleEnabled ? 'Beat Cycle' : 'Manual'}</span>
                    <span style={{ color: 'var(--vor-text-dim)' }}>▾</span>
                </button>
            ) : (
                <div className='vor-card' style={{ padding: '12px 14px', minWidth: '300px' }}>
                    <div className='votr-a-section-title' style={{ marginBottom: '8px' }}>
                        <span>Session Details</span>
                        <button type='button' className='votr-alt-btn' onClick={() => setSessionExpanded(false)}>✕</button>
                    </div>
                    <p className='vor-status-text' style={{ fontSize: '0.84rem' }}>{state.currentStructureLabel}</p>
                    <dl className='vor-status-grid' style={{ marginTop: '8px' }}>
                        <div><dt>Audio</dt><dd style={{ fontSize: '0.85rem' }}>{state.currentAudioLabel}</dd></div>
                        <div><dt>Preset</dt><dd style={{ fontSize: '0.85rem' }}>{formatPresetTitle(state.activePreset)}</dd></div>
                        <div><dt>Stems</dt><dd style={{ fontSize: '0.85rem' }}>{state.stemModel} ({state.stemProvider})</dd></div>
                        <div><dt>Who Slots</dt><dd style={{ fontSize: '0.85rem' }}>{narrowedCount} / {MockMaxNarrowedSlots}</dd></div>
                    </dl>
                </div>
            )}
        </div>
    </div>;
}
