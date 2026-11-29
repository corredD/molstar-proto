/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { ParamDefinition as PD } from '../../../mol-util/param-definition';
import { AudioReactiveAnimationManagerParams, getAudioDelaySeconds } from '../../../mol-plugin-state/manager/audio-reactive-animation';
import { draftsFromRoutes, routesFromDrafts } from '../../../mol-plugin-state/manager/audio-routing';
import { DefaultAudioSync, DefaultRoutingDrafts, DefaultRoutingName, MesoscaleExamples } from '../catalog';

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
