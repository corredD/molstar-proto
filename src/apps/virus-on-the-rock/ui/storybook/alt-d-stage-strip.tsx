/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as React from 'react';
import { StemModelIds, StemModels, StemNames } from '../../../../mol-plugin-state/manager/audio-stems/stem-models';
import type { AudioRouteTarget } from '../../../../mol-plugin-state/manager/audio-routing';
import { MockVotrStage } from './mock-stage';
import {
    MockFeaturedPresets,
    MockMesoscaleCatalog,
    MockPdbExamples,
    countNarrowedRoutes,
    describeStemStatus,
    formatPresetTitle,
    mockHeardDelaySeconds,
    mockStemStatus,
    shortStemStatus,
    type MockVotrController,
} from './mock-state';
import { StemListenButton, StemMeterColors, UpgradedClipPanel, UpgradedRouteCard, UpgradedStemSeparationPanel } from './upgraded-cards';

const MotionChips: readonly { target: AudioRouteTarget, label: string }[] = [
    { target: 'symAxis', label: 'Axes' },
    { target: 'wiggle', label: 'Atoms' },
    { target: 'illumination', label: 'Light' },
    { target: 'instanceWave', label: 'Wave' },
];

type Sheet = 'routes' | 'sync' | 'more';

/**
 * Alternative D: Stage strip.
 * Concept C's open canvas, with the controls you touch during a song on one glass strip:
 * which model, which stem you hear, whether events are live, and the motions they drive.
 */
export function AltDStageStripMockup({ controller }: { controller: MockVotrController }) {
    const { state, telemetry } = controller;
    const [zenMode, setZenMode] = React.useState(false);
    const [sheet, setSheet] = React.useState<Sheet | undefined>(undefined);
    const stemStatus = mockStemStatus(state);
    const heardLate = mockHeardDelaySeconds(state);
    const narrowedCount = countNarrowedRoutes(state.routes);
    const listening = StemNames.filter(stem => state.stemListen[stem]);

    const cyclePreset = (dir: -1 | 1) => {
        const idx = MockFeaturedPresets.indexOf(state.activePreset);
        const next = MockFeaturedPresets[(idx + dir + MockFeaturedPresets.length) % MockFeaturedPresets.length];
        controller.applyPreset(next);
    };

    const openSheet = (next: Sheet) => setSheet(current => current === next ? undefined : next);

    const driveOf = (target: AudioRouteTarget) => state.routes
        .filter(route => route.enabled && route.target === target)
        .reduce((sum, route) => sum + (telemetry.routeValues.get(route.id) ?? 0), 0);

    return <div className='votr-sb-viewport'>
        <MockVotrStage state={state} telemetry={telemetry} liftOverlay />

        {zenMode ? (
            <button type='button' className='votr-alt-pill votr-c-zen-restore' onClick={() => setZenMode(false)}>
                Exit Zen HUD
            </button>
        ) : <>
            <div className='votr-c-top-left'>
                <div className='votr-alt-pill'>
                    <strong style={{ fontSize: '0.86rem' }}>{state.pdbId.toUpperCase()}</strong>
                    <button
                        type='button'
                        className={`votr-alt-btn ${state.representationMode === 'blob-surface' ? 'is-active' : ''}`}
                        onClick={() => controller.patch({ representationMode: state.representationMode === 'blob-surface' ? 'spacefill' : 'blob-surface' })}
                    >
                        {state.representationMode === 'blob-surface' ? 'Blob' : 'Spacefill'}
                    </button>
                    <button
                        type='button'
                        className={`votr-alt-btn ${state.randomPerSong ? 'is-active' : ''}`}
                        onClick={() => controller.patch({ randomPerSong: !state.randomPerSong })}
                    >
                        Random
                    </button>
                </div>
            </div>

            <div className='votr-c-top-center'>
                <div className='votr-alt-pill'>
                    <button
                        type='button'
                        className='votr-alt-btn is-primary'
                        onClick={() => controller.patch({ audioPlaying: !state.audioPlaying })}
                    >
                        {state.audioPlaying ? 'Pause' : 'Play'}
                    </button>
                    <span className='votr-beat-dot' style={{ opacity: state.audioPlaying ? 0.35 + telemetry.beatIntensity * 0.65 : 0.2 }} />
                    <span style={{ fontSize: '0.8rem', color: 'var(--vor-text-dim)' }}>{state.currentAudioLabel}</span>
                    <button type='button' className='votr-alt-btn' onClick={() => cyclePreset(-1)} title='Previous preset'>‹</button>
                    <span className='votr-badge is-accent'>{formatPresetTitle(state.activePreset)}</span>
                    <button type='button' className='votr-alt-btn' onClick={() => cyclePreset(1)} title='Next preset'>›</button>
                    <button
                        type='button'
                        className={`votr-alt-btn ${state.recording ? 'is-recording' : ''}`}
                        onClick={() => controller.toggleRecording()}
                    >
                        <span className='votr-rec-dot' />
                        {state.recording ? `${state.recordingSeconds.toFixed(0)}s` : 'Rec'}
                    </button>
                </div>
            </div>

            {sheet && (
                <section className='votr-d-sheet' aria-label={sheet}>
                    {sheet === 'routes' && <>
                        <div className='votr-a-section-title'>
                            <span>Routes</span>
                            <span className={`votr-badge ${narrowedCount >= 8 ? 'is-warn' : 'is-accent'}`}>{narrowedCount} / 8 Who</span>
                        </div>
                        <p className='vor-help'>
                            Kick and bass notes hit the axes while separation keeps up. Drums and bass levels are stand-ins: they move the axes only when events stop.
                        </p>
                        {state.routes.map(route => (
                            <UpgradedRouteCard key={route.id} controller={controller} route={route} narrowedCount={narrowedCount} />
                        ))}
                        <div className='vor-chip-row'>
                            <button type='button' className='votr-alt-btn' onClick={() => controller.addRoute('default')}>+ Route</button>
                            <button type='button' className='votr-alt-btn' onClick={() => controller.addRoute('wave')}>+ Wave</button>
                            <button type='button' className='votr-alt-btn' onClick={() => controller.resetDefaultRoutes()}>Defaults</button>
                        </div>
                    </>}
                    {sheet === 'sync' && <UpgradedStemSeparationPanel controller={controller} />}
                    {sheet === 'more' && <>
                        <div className='votr-a-section-title'><span>Structure</span></div>
                        <div className='vor-row'>
                            <input className='votr-compact-input' style={{ flex: 1 }} value={state.pdbId} onChange={e => controller.patch({ pdbId: e.target.value })} />
                            <button type='button' className='votr-alt-btn is-primary' onClick={() => controller.loadPdb(state.pdbId)}>Add</button>
                            {MockPdbExamples.map(ex => (
                                <button key={ex} type='button' className={`votr-alt-btn ${state.pdbId === ex ? 'is-active' : ''}`} onClick={() => controller.loadPdb(ex)}>
                                    {ex.toUpperCase()}
                                </button>
                            ))}
                        </div>
                        <div className='vor-chip-row'>
                            {MockMesoscaleCatalog.map(item => (
                                <button key={item.id} type='button' className='votr-alt-btn' title={item.description} onClick={() => controller.loadMesoscale(item.id)}>
                                    {item.label}
                                </button>
                            ))}
                        </div>
                        <div className='votr-a-section-title'><span>Motions</span></div>
                        <div className='vor-chip-row'>
                            <button type='button' className={`votr-alt-btn ${state.atomWiggleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ atomWiggleEnabled: !state.atomWiggleEnabled })}>Atom wiggle</button>
                            <button type='button' className={`votr-alt-btn ${state.instanceTumbleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ instanceTumbleEnabled: !state.instanceTumbleEnabled })}>Instance beats</button>
                            <button type='button' className={`votr-alt-btn ${state.objectTransformEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ objectTransformEnabled: !state.objectTransformEnabled })}>Whole object</button>
                            <button type='button' className={`votr-alt-btn ${state.axisCycleEnabled ? 'is-active' : ''}`} onClick={() => controller.patch({ axisCycleEnabled: !state.axisCycleEnabled })}>
                                {state.axisCycleEnabled ? 'Cycle 5-fold' : 'Axis manual'}
                            </button>
                        </div>
                        <UpgradedClipPanel controller={controller} />
                    </>}
                </section>
            )}

            <div className='votr-d-strip'>
                <label className='votr-d-model'>
                    <span>Separation</span>
                    <select
                        value={state.stemModel}
                        onChange={e => controller.patch({ stemModel: e.target.value as typeof state.stemModel, stemDelaySec: 0 })}
                    >
                        <option value='off'>Off</option>
                        {StemModelIds.map(id => <option key={id} value={id}>{StemModels[id].label}</option>)}
                    </select>
                </label>

                <div className='votr-d-stems'>
                    {StemNames.map(stem => (
                        <div key={stem} className='votr-d-stem'>
                            <span>{stem}</span>
                            <div>
                                <i style={{
                                    width: `${Math.round(telemetry.stems[stem] * 100)}%`,
                                    background: StemMeterColors[stem],
                                    opacity: state.stemModel === 'off' ? 0.45 : 1,
                                }} />
                            </div>
                            <StemListenButton
                                stem={stem}
                                on={state.stemListen[stem]}
                                disabled={state.stemModel === 'off'}
                                onClick={() => controller.setStemListen(stem, !state.stemListen[stem])}
                            />
                        </div>
                    ))}
                </div>

                <div className='votr-d-events' title='A lamp lights on the frame that event is heard. Stand-in routes rest while any lamp can light.'>
                    <span style={{ opacity: 0.4 + telemetry.events.kick * 0.6 }}>Kick</span>
                    <span style={{ opacity: 0.4 + telemetry.events.bassNote * 0.6 }}>Note</span>
                    <span style={{ opacity: 0.4 + telemetry.events.snare * 0.6 }}>Snare</span>
                </div>

                <div className='votr-d-motions'>
                    {MotionChips.map(chip => {
                        const on = state.routes.some(route => route.enabled && route.target === chip.target);
                        const drive = driveOf(chip.target);
                        return <button
                            key={chip.target}
                            type='button'
                            className={`votr-d-motion ${on ? 'is-on' : ''}`}
                            title={on ? `Mute every ${chip.label} route` : `Enable every ${chip.label} route`}
                            onClick={() => controller.toggleTarget(chip.target)}
                        >
                            <span>{chip.label}</span>
                            <i style={{ width: `${Math.min(100, drive * 8)}%` }} />
                        </button>;
                    })}
                </div>

                <div className='votr-d-actions'>
                    <span className={`votr-badge ${stemStatus.state === 'running' ? 'is-ok' : ''}`} title={describeStemStatus(stemStatus, state.stemModel !== 'off')}>
                        {shortStemStatus(stemStatus)}
                    </span>
                    <button type='button' className={`votr-alt-btn ${sheet === 'sync' ? 'is-active' : ''}`} onClick={() => openSheet('sync')}>
                        {heardLate > 0 ? `Late ${heardLate.toFixed(heardLate < 1 ? 2 : 0)}s` : 'Sync'}
                        {listening.length > 0 ? ` · ${listening.join(' ')}` : ''}
                    </button>
                    <button type='button' className={`votr-alt-btn ${sheet === 'routes' ? 'is-active' : ''}`} onClick={() => openSheet('routes')}>
                        {state.routes.length} routes
                    </button>
                    <button type='button' className={`votr-alt-btn ${state.showHistogramBars ? 'is-active' : ''}`} onClick={() => controller.patch({ showHistogramBars: !state.showHistogramBars })}>Bars</button>
                    <button type='button' className={`votr-alt-btn ${state.showWaveformLine ? 'is-active' : ''}`} onClick={() => controller.patch({ showWaveformLine: !state.showWaveformLine })}>Waves</button>
                    <button type='button' className={`votr-alt-btn ${state.showRadialVisualizer ? 'is-active' : ''}`} onClick={() => controller.patch({ showRadialVisualizer: !state.showRadialVisualizer })}>Ring</button>
                    <button type='button' className={`votr-alt-btn ${sheet === 'more' ? 'is-active' : ''}`} onClick={() => openSheet('more')}>More</button>
                    <button type='button' className='votr-alt-btn' onClick={() => { setSheet(undefined); setZenMode(true); }}>Zen</button>
                </div>
            </div>
        </>}
    </div>;
}
