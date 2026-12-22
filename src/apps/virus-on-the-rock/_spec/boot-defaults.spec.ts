/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { ParamDefinition as PD } from '../../../mol-util/param-definition';
import { AudioReactiveAnimationManagerParams, getAudioDelaySeconds } from '../../../mol-plugin-state/manager/audio-reactive-animation';
import { draftsFromRoutes, routesFromDrafts } from '../../../mol-plugin-state/manager/audio-routing';
import { DefaultAudioSync, DefaultPresetName, DefaultRepresentationMode, DefaultRoutingDrafts, DefaultRoutingName, getDefaultPostprocessingProps, MesoscaleExamples } from '../catalog';
import { createInitialState } from '../state';
import { getAnimationParam } from '../../../mol-geo/geometry/animation';

describe('boot show', () => {
    it('opens on HTDemucs, a 25 s delay, and the pump2 routes', () => {
        const values = { ...PD.getDefaultValues(AudioReactiveAnimationManagerParams), ...DefaultAudioSync };
        expect(values.lookahead).toBe(true);
        expect(values.stemModel).toBe('htdemucs');
        expect(values.stemDelaySeconds).toBe(25);
        // 0 would fall through to the model's own 10 s
        expect(getAudioDelaySeconds(values)).toBe(25);

        expect(DefaultRoutingName).toBe('pump2');
        expect(draftsFromRoutes(routesFromDrafts(DefaultRoutingDrafts))).toEqual(DefaultRoutingDrafts);
        expect(DefaultRoutingDrafts.map(route => [route.source, route.mode, route.target, route.gain])).toEqual([
            ['stemKick', 'level', 'symAxis', 7.1],
            ['stemBass', 'onset', 'illumination', 2.8],
            ['stemOther', 'onset', 'instanceWave', 6.8],
            ['stemVocals', 'onset', 'colorSpectrum', 8],
        ]);
        expect(MesoscaleExamples.find(example => example.id === 'machineryoflife')?.label).toBe('Machinery of Life');
    });
});

describe('boot show, Ludo 2026-12-03', () => {
    it('opens on Virus pump, in spacefill, with Random on', () => {
        expect(DefaultPresetName).toBe('viruspump');
        expect(DefaultRepresentationMode).toBe('spacefill');
        const state = createInitialState(PD.getDefaultValues(AudioReactiveAnimationManagerParams), PD.getDefaultValues(getAnimationParam().params));
        expect(state.activePreset).toBe('viruspump');
        expect(state.representationMode).toBe('spacefill');
        expect(state.randomPerSong).toBe(true);
    });
});

describe('boot lighting (Ludo, 2026-12-21)', () => {
    it('has shadows of 36 steps over 256 A, with the multi-scale occlusion kept', () => {
        const p = getDefaultPostprocessingProps();
        expect(p.shadow.name).toBe('on');
        expect(p.shadow.params).toMatchObject({ steps: 36, maxDistance: 256 });
        expect(p.occlusion.params.multiScale.name).toBe('on');
    });
});
