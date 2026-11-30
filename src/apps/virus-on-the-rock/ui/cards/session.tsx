/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { useBehavior } from '../../../../mol-plugin-ui/hooks/use-behavior';
import type { VirusOnTheRockApp } from '../../app';
import { VirusOnTheRockState, formatPresetLabel, getAxisStatusLabel } from '../../state';
import { ControlCard } from '../control-card';
import { useStateSlice } from '../state-slice';

export const selectSession = (s: VirusOnTheRockState) => ({
    currentStructureLabel: s.currentStructureLabel,
    currentAudioLabel: s.currentAudioLabel,
    audioPlaying: s.audioPlaying,
    activePreset: s.activePreset,
    axisModeEnabled: s.axisModeEnabled,
    axisCycleEnabled: s.axisCycleEnabled,
    activeCycleTarget: s.activeCycleTarget,
    axisOptions: s.axisOptions,
    cycleTargets: s.cycleTargets,
    axisSource: s.axisSource,
    localAxis: s.localAxis,
    hasAssemblyAxes: s.hasAssemblyAxes,
    selectedAxisOrder: s.selectedAxisOrder,
});

export function SessionCard({ app }: { app: VirusOnTheRockApp }) {
    const state = useStateSlice(app, selectSession);
    return <ControlCard title='Session'>
        <p className='vor-status-text'>{state.currentStructureLabel ?? 'No structure loaded yet.'}</p>
        <dl className='vor-status-grid'>
            <div><dt>Audio</dt><dd>{state.currentAudioLabel ?? 'No track loaded'}</dd></div>
            <div><dt>Playback</dt><dd>{state.audioPlaying ? 'Playing' : 'Stopped'}</dd></div>
            <div><dt>Preset</dt><dd>{formatPresetLabel(state.activePreset)}</dd></div>
            <div><dt>Axis Mode</dt><dd>{getAxisStatusLabel(state)}</dd></div>
        </dl>
        <TempoReadout app={app} />
    </ControlCard>;
}

function TempoReadout({ app }: { app: VirusOnTheRockApp }) {
    const status = useBehavior(app.viewer.plugin.managers.audioReactive.state.status);
    const tempo = status?.tempo;
    if (!tempo?.locked) return null;
    return <p className='vor-help' title='The tempo of the beat, found over the last 6 s; the Beat LFO and Bar phase sources follow it.'>Tempo: {Math.round(tempo.bpm)} BPM</p>;
}
