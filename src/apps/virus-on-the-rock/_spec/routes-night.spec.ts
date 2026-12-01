/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioReactivePresetDefinitions, getAudioReactivePreset, getPresetRoutes, type AudioReactivePresetName } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { AudioRouter, AudioRouteSources, AudioRouteTargets, NoStemEvents, draftsFromRoutes, parseAudioRouting, routesFromDrafts, serializeAudioRouting, type AudioRoute } from '../../../mol-plugin-state/manager/audio-routing';
import { createEmptyAudioReactiveFrame, DefaultAudioBandDefinitions } from '../../../mol-plugin-state/manager/audio-reactor';
import { FeaturedPresetNames } from '../catalog';

const Names: AudioReactivePresetName[] = ['tower-rise', 'section-palette', 'steady-hits'];
const routesOf = (name: AudioReactivePresetName) => getPresetRoutes(getAudioReactivePreset(name));
/** the sources that read 0 with no stem model and no noStemsSource */
const StemOnly = new Set(['stemDrums', 'stemBass', 'stemOther', 'stemVocals']);
/** targets a floor would hold on: a floor on them moves the structure or the camera all the time, or keeps the culling open */
const NoFloor = new Set(['symAxis', 'motionLoop', 'colorTheme', 'cameraStep', 'cameraStepEach', 'duck', 'background']);

describe('routes-night presets', () => {
    it('are defined once, with a label and a description', () => {
        for (const name of Names) {
            expect(AudioReactivePresetDefinitions.filter(p => p.name === name)).toHaveLength(1);
            const p = getAudioReactivePreset(name);
            expect(p.label.length).toBeGreaterThan(3);
            expect(p.description.length).toBeGreaterThan(40);
        }
    });

    it('use known sources and targets, and survive a save and a load (noStemsSource included)', () => {
        const sources = new Set<string>(AudioRouteSources.map(s => s[0]));
        const targets = new Set<string>(AudioRouteTargets.map(t => t[0]));
        for (const name of Names) {
            const routes = routesOf(name);
            expect(routes.length).toBeGreaterThan(3);
            for (const r of routes) {
                expect(sources.has(r.source)).toBe(true);
                expect(targets.has(r.target)).toBe(true);
                if (r.noStemsSource) expect(sources.has(r.noStemsSource)).toBe(true);
                expect(r.threshold).toBeGreaterThanOrEqual(0);
                expect(r.threshold).toBeLessThanOrEqual(0.95);
            }
            const drafts = draftsFromRoutes(routes);
            expect(draftsFromRoutes(routesFromDrafts(drafts))).toEqual(drafts);
            // the real save path
            const loaded = parseAudioRouting(serializeAudioRouting([{ version: 1, name, routes: drafts }]));
            expect(loaded?.[0].routes).toEqual(drafts);
        }
    });

    it('put no floor on the hits, the tower, the theme or the camera steps', () => {
        for (const name of Names) {
            for (const r of routesOf(name)) if (NoFloor.has(r.target)) expect([name, r.target, r.floor]).toEqual([name, r.target, 0]);
        }
    });

    it('Tower Rise: the tower follows the section with a slow rise and a slower fall, and the hues turn through it', () => {
        const rs = routesOf('tower-rise');
        const tower = rs.filter(r => r.target === 'motionLoop');
        expect(tower).toHaveLength(1);
        expect(tower[0].source).toBe('sectionRise');
        expect(tower[0].attackMs).toBeGreaterThanOrEqual(1000);
        expect(tower[0].releaseMs).toBeGreaterThan(tower[0].attackMs);
        expect(tower[0].threshold).toBeGreaterThan(0);
        expect(getAudioReactivePreset('tower-rise').loop).toMatchObject({ kind: 'tower', clock: 'rise' });
        expect(rs.some(r => r.target === 'colorSpectrum' && r.source === 'sectionRise')).toBe(true);
        // not a copy of Parts tower
        expect(draftsFromRoutes(rs)).not.toEqual(draftsFromRoutes(routesOf('parts-tower')));
        // the beat keeps the assembly dancing, and a floor keeps the sway in quiet passages
        expect(rs.some(r => r.target === 'symAxis')).toBe(true);
        expect(rs.some(r => r.target === 'wiggle' && r.floor > 0)).toBe(true);
    });

    it('Section Palette: the theme follows the sections (rise and fall), its drive re-arms fast, a note layer plays over it', () => {
        const rs = routesOf('section-palette');
        const theme = rs.filter(r => r.target === 'colorTheme');
        expect(theme.map(r => r.source).sort()).toEqual(['sectionFall', 'sectionRise']);
        for (const r of theme) {
            // Cycle fires on a drive at 0.5 after one at 0.25: the release must not hold the drive over 0.25 for long
            expect(r.releaseMs).toBeLessThanOrEqual(300);
            expect(r.attackMs).toBe(0);
            expect(r.gain).toBeGreaterThanOrEqual(1);
            expect(r.threshold).toBeGreaterThan(0);
        }
        // never on a beat or a level of the band
        expect(theme.every(r => r.source.startsWith('section'))).toBe(true);
        expect(rs.some(r => r.target === 'colorSpectrum')).toBe(true);
        expect(rs.some(r => r.target === 'illumination')).toBe(true);
        expect(rs.some(r => r.target === 'wiggle' && r.floor > 0)).toBe(true);
    });

    it('Steady & Hits: works with stems off (every stem route has a stand-in), the hits are thresholded, a steady layer has a floor', () => {
        const rs: AudioRoute[] = routesOf('steady-hits');
        for (const r of rs) if (StemOnly.has(r.source)) expect([r.source, r.target, r.noStemsSource === undefined]).toEqual([r.source, r.target, false]);
        // the stem-event sources read 0 without a model: the hits they carry have the flux stand-in beside them
        expect(rs.some(r => r.source === 'stemKick') && rs.some(r => r.source === 'onsetFlux' && r.standIn)).toBe(true);
        const hits = rs.filter(r => r.target === 'symAxis');
        expect(hits.length).toBeGreaterThanOrEqual(3);
        // measured: on an Onset route the threshold does not thin the hits (the rise reads 1 on most beats), so the hits are Level routes with a high threshold
        for (const h of hits) { expect(h.mode).toBe('level'); expect(h.threshold).toBeGreaterThanOrEqual(0.5); }
        // the stem-less hit source is a stand-in (it rests while the model's events arrive) and the only one
        const standIns = rs.filter(r => r.standIn);
        expect(standIns.map(r => r.source)).toEqual(['onsetFlux']);
        // the biggest motion is the rare one: the hits' gain is over the steady layer's
        const steady = rs.filter(r => r.target === 'wiggle' || r.target === 'illumination');
        expect(steady.some(r => r.floor > 0)).toBe(true);
        expect(Math.max(...hits.map(h => h.gain))).toBeGreaterThan(Math.max(...steady.map(r => r.gain)));
    });

    it('Steady & Hits and Section Palette are chips (Tower Rise stays in the menu: Parts tower is the tower chip)', () => {
        expect(FeaturedPresetNames).toContain('steady-hits');
        expect(FeaturedPresetNames).toContain('section-palette');
        expect(FeaturedPresetNames).not.toContain('tower-rise');
    });

    it('Steady & Hits keeps its stand-ins through a save (noStemsSource is in the file)', () => {
        const drafts = draftsFromRoutes(routesOf('steady-hits'));
        expect(drafts.filter(d => d.noStemsSource).length).toBeGreaterThanOrEqual(4);
        const loaded = parseAudioRouting(serializeAudioRouting([{ version: 1, name: 'x', routes: drafts }]))![0].routes;
        expect(loaded.filter(d => d.noStemsSource).map(d => d.noStemsSource)).toEqual(drafts.filter(d => d.noStemsSource).map(d => d.noStemsSource));
    });

    describe('behaviour in the router (a loudness step, 16 ms frames)', () => {
        const E: any = createEmptyAudioReactiveFrame(DefaultAudioBandDefinitions as any);
        const stems = { drums: 0, bass: 0, other: 0, vocals: 0 };
        /** quiet for 20 s, then a step of the loudness by k: the max of a drive, and how many times it passes 0.5 after falling under 0.25 (the Cycle edge) */
        function run(name: AudioReactivePresetName, target: 'motionLoop' | 'colorTheme', k: number, from = 0.03, to = 0.03 * k) {
            const rs = routesOf(name), r = new AudioRouter();
            let max = 0, edges = 0, armed = true;
            for (let t = 0; t < 60000; t += 16) {
                r.update(rs, { ...E, amplitude: t < 20000 ? from : to }, stems, 16, true, NoStemEvents);
                const d = r.drives[target]; max = Math.max(max, d);
                if (armed && d >= 0.5) { edges++; armed = false; } else if (!armed && d <= 0.25) armed = true;
            }
            return { max, edges };
        }
        it('Tower Rise: a doubling of the loudness fills the tower, a x1.5 swell does nothing', () => {
            expect(run('tower-rise', 'motionLoop', 2).max).toBeGreaterThanOrEqual(1);
            expect(run('tower-rise', 'motionLoop', 1.5).max).toBe(0);
            expect(run('tower-rise', 'motionLoop', 1).max).toBe(0);
        });
        it('Section Palette: steady loudness changes no theme, a doubling steps once, a break steps once', () => {
            expect(run('section-palette', 'colorTheme', 1).edges).toBe(0);
            expect(run('section-palette', 'colorTheme', 2).edges).toBe(1);
            expect(run('section-palette', 'colorTheme', 1, 0.06, 0.02).edges).toBe(1);
        });
        it('Steady & Hits with stems off: the flux hit drives the axes, the kick events read 0; with live events the flux rests', () => {
            const rs = routesOf('steady-hits');
            const sym = (events: { kick: number, snare: number, bassNote: number, live: boolean }, model: boolean) => {
                const r = new AudioRouter();
                for (let i = 0; i < 20; i++) r.update(rs, { ...E, onsetFlux: 1 }, stems, 16, true, events, undefined, undefined, undefined, model);
                return r.drives.symAxis;
            };
            expect(sym(NoStemEvents, false)).toBeGreaterThan(10);
            expect(sym({ kick: 0, snare: 0, bassNote: 0, live: true }, true)).toBe(0);
            // with a model, a kick and a bass note together stay near the stems-off hit (16 + 4): at a bass-note gain of 10 they summed to 26
            const both = sym({ kick: 1, snare: 0, bassNote: 1, live: true }, true);
            expect(both).toBeGreaterThan(15);
            expect(both).toBeLessThanOrEqual(20.01);
        });
    });

    it('the featured chips are all defined presets, once each', () => {
        const defined = new Set<string>(AudioReactivePresetDefinitions.map(p => p.name));
        expect(new Set(FeaturedPresetNames).size).toBe(FeaturedPresetNames.length);
        for (const n of FeaturedPresetNames) expect(defined.has(n)).toBe(true);
    });
});
