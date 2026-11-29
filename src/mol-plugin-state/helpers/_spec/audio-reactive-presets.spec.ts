/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioRouteSources, AudioRouteTargets, isStemEventSource } from '../../manager/audio-routing';
import { AudioReactivePresetDefinitions, getAudioReactivePreset, getPresetRoutes } from '../audio-reactive-presets';

/** the motion flags as the animation defaults and the preset leave them (geometry/animation.ts: wiggle on, tumble on, object off) */
function motionsOff(animation: { atomWiggleEnabled?: boolean, instanceTumbleEnabled?: boolean, objectTransformEnabled?: boolean }) {
    return {
        wiggle: animation.atomWiggleEnabled === false,
        tumble: animation.instanceTumbleEnabled === false,
        object: animation.objectTransformEnabled !== true,
    };
}

describe('preset routes', () => {
    for (const preset of AudioReactivePresetDefinitions) {
        it(`${preset.name}: no enabled route on a motion the preset turns off`, () => {
            const off = motionsOff(preset.animation);
            const dead = getPresetRoutes(preset).filter(r => r.enabled && (
                (off.wiggle && r.target === 'wiggle')
                || (off.tumble && ['symAxis', 'instanceRandom', 'instanceAxis', 'instanceNormal'].includes(r.target))
                || (off.object && r.target === 'object')
            ));
            expect(dead.map(r => `${r.source} -> ${r.target}`)).toEqual([]);
        });
    }
});

describe('the preset set', () => {
    it('names are unique and Drums & Bass Burst still exists, with the default routes', () => {
        const names = AudioReactivePresetDefinitions.map(p => p.name);
        expect(new Set(names).size).toBe(names.length);
        const burst = getAudioReactivePreset('drums-bass-burst');
        expect(burst.routes).toBeDefined();
        expect(getPresetRoutes(burst).map(r => `${r.source}>${r.target}`)).toContain('stemKick>symAxis');
    });

    for (const preset of AudioReactivePresetDefinitions) {
        it(`${preset.name}: every route is valid, none sits on a target that moves nothing alone`, () => {
            const sources = new Set<string>(AudioRouteSources.map(s => s[0])), targets = new Set<string>(AudioRouteTargets.map(t => t[0]));
            for (const r of getPresetRoutes(preset)) {
                expect(sources.has(r.source)).toBe(true);
                expect(targets.has(r.target)).toBe(true);
                expect(Number.isFinite(r.gain) && r.gain >= 0).toBe(true);
                expect(Number.isFinite(r.floor) && r.floor >= 0).toBe(true);
                expect(r.releaseMs).toBeGreaterThanOrEqual(0);
                expect(r.threshold).toBeGreaterThanOrEqual(0);
                expect(r.threshold).toBeLessThanOrEqual(0.95);
                // clip objects exist only if the user added one: a preset must not rely on them
                expect(['clipPosition', 'clipSize']).not.toContain(r.target);
            }
            expect(preset.label.length).toBeGreaterThan(0);
            expect(preset.description.length).toBeGreaterThan(40);
        });
    }

    for (const name of ['heartbeat', 'club-pump', 'phrase-tour', 'soft-focus', 'spectral-garden'] as const) {
        it(`${name}: a hit target has events and a stand-in, so it moves with and without a stem model`, () => {
            const routes = getPresetRoutes(getAudioReactivePreset(name));
            for (const target of new Set(routes.filter(r => isStemEventSource(r.source)).map(r => r.target))) {
                const on = routes.filter(r => r.target === target);
                expect(on.some(r => isStemEventSource(r.source) && !r.standIn)).toBe(true);
                expect(on.some(r => r.standIn)).toBe(true);
            }
            // sustained motion reads a band through the Log curve, never a raw stem alone (weak without separation)
            expect(routes.some(r => r.mode === 'level' && !r.source.startsWith('stem') && r.curve === 'log')).toBe(true);
        });
    }

    it('a Hit threshold on a hit target applies to its event routes as well as its stand-in', () => {
        // step 3 of the router: the threshold reads on every source, so a soft preset's kick events must not fire at full
        const soft = getPresetRoutes(getAudioReactivePreset('soft-focus')).filter(r => r.target === 'symAxis');
        expect(soft.map(r => r.threshold)).toEqual([0.5, 0.5, 0.5]);
        const flash = getPresetRoutes(getAudioReactivePreset('club-pump')).filter(r => r.target === 'background');
        expect(flash.map(r => r.threshold)).toEqual([0.3, 0.3, 0.3]);
    });
});
