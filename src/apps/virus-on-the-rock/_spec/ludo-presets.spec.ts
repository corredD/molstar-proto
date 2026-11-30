/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { getAudioReactivePreset, getPresetRoutes } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { draftsFromRoutes, type AudioRouteDraft } from '../../../mol-plugin-state/manager/audio-routing';
import { DefaultRoutingDrafts, FeaturedPresetNames } from '../catalog';

/** Ludo's two saved routings, as exported from the routing card (2026-11-30): pump2 and MyRouting */
const Pump2: AudioRouteDraft[] = [
    { enabled: true, source: 'stemKick', mode: 'level', curve: 'linear', target: 'symAxis', gain: 7.1, floor: 0, releaseMs: 220, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemBass', mode: 'onset', curve: 'linear', target: 'illumination', gain: 2.8, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemOther', mode: 'onset', curve: 'linear', target: 'instanceWave', gain: 6.8, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemVocals', mode: 'onset', curve: 'linear', target: 'colorSpectrum', gain: 8, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
];
const MyRouting: AudioRouteDraft[] = [
    { enabled: true, source: 'stemDrums', mode: 'onset', curve: 'linear', target: 'symAxis', gain: 14.2, floor: 0, releaseMs: 260, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemBass', mode: 'onset', curve: 'linear', target: 'symAxis', gain: 9.6, floor: 0, releaseMs: 220, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemOther', mode: 'level', curve: 'linear', target: 'wiggle', gain: 2, floor: 0.2, releaseMs: 350, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemVocals', mode: 'level', curve: 'linear', target: 'illumination', gain: 0.9, floor: 0, releaseMs: 400, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemOther', mode: 'onset', curve: 'linear', target: 'colorSpectrum', gain: 1, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
    { enabled: true, source: 'stemVocals', mode: 'level', curve: 'exp', target: 'cameraSpin', gain: 3.4, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false, affect: { level: 'all' } },
];

describe('Ludo\'s presets', () => {
    it('Lpump is pump2: the same routes as the page opens on, with the Burst motions', () => {
        const preset = getAudioReactivePreset('lpump');
        expect(preset.label).toBe('Lpump');
        expect(draftsFromRoutes(getPresetRoutes(preset))).toEqual(Pump2);
        expect(DefaultRoutingDrafts).toEqual(Pump2);
        expect(preset.animation).toEqual(getAudioReactivePreset('drums-bass-burst').animation);
    });

    it('Viruspump is MyRouting, with the Burst motions', () => {
        const preset = getAudioReactivePreset('viruspump');
        expect(preset.label).toBe('Viruspump');
        expect(draftsFromRoutes(getPresetRoutes(preset))).toEqual(MyRouting);
        expect(preset.animation).toEqual(getAudioReactivePreset('drums-bass-burst').animation);
    });

    it('both are chips at the top of the audio tab, after Drums & Bass Burst', () => {
        expect(FeaturedPresetNames.slice(0, 3)).toEqual(['drums-bass-burst', 'lpump', 'viruspump']);
    });
});
