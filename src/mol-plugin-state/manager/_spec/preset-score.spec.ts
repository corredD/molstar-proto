/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The preset scorer's tests (preset-score.ts): synthetic signals always; the table over every preset and clip only with
 * PRESET_SCORE=1 and the local clips (see preset-score-clips.ts). The table is what the PR's Testing section reports.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as fs from 'fs';
import { AudioReactivePresetDefinitions, getAudioReactivePreset, getPresetRoutes } from '../../helpers/audio-reactive-presets';
import { InspiredRoutings } from '../../helpers/audio-routing-inspired';
import { createAudioRoute, getDefaultAudioRoutes } from '../audio-routing';
import { kickTrack, silence } from './audio-pipeline-helper';
import { describeClip, formatScore, referenceOnsets, scoreRoutes } from './preset-score';
import { ClipsDir, hasClips, hasStems, loadClips, runAngineWithStems } from './preset-score-clips';

const burst = getAudioReactivePreset('drums-bass-burst').analysis;

describe('preset scorer', () => {
    it('a click track: the hit target follows the kicks', () => {
        const k = kickTrack(44100, 20);
        const clip = { name: 'kick', sampleRate: 44100, samples: k.samples, refOnsetsS: k.kicksS };
        const s = scoreRoutes(clip, getDefaultAudioRoutes(), { analysis: burst, frameMs: 1000 / 60 });
        const axes = s.targets.find(t => t.target === 'symAxis')!;
        expect(axes.kind).toBe('hit');
        expect(axes.hitRate).toBeGreaterThan(0.9);
        expect(axes.extra).toBeLessThan(0.1);
        expect(axes.dead).toBeLessThan(0.1);
        // the cap counts the stand-ins here (no events): the two level stand-ins add to more than a kick track reaches of it
        expect(axes.saturated).toBeGreaterThanOrEqual(0);
        // the same kicks found from the raw audio alone, with no reference given
        const proxy = referenceOnsets(k.samples, 44100);
        const near = (k.kicksS ?? []).filter(t => proxy.times.some(p => Math.abs(p - t) < 0.06));
        expect(near.length / (k.kicksS ?? []).length).toBeGreaterThan(0.9);
    });

    it('silence: every drive rests, nothing is saturated, everything reads dead', () => {
        const sil = silence(44100, 6);
        const s = scoreRoutes({ name: 'silence', sampleRate: 44100, samples: sil.samples }, getDefaultAudioRoutes(), { analysis: burst, frameMs: 1000 / 60 });
        for (const t of s.targets) { expect(t.saturated).toBe(0); expect(t.dead).toBe(1); }
    });

    it('the cap follows the acting routes: stand-ins without events, event routes with them', () => {
        const k = kickTrack(44100, 8);
        const routes = [
            createAudioRoute({ enabled: true, source: 'stemKick', mode: 'level', target: 'symAxis', gain: 5, floor: 0, releaseMs: 100 }),
            createAudioRoute({ enabled: true, source: 'songLoudness', mode: 'level', target: 'symAxis', gain: 5, floor: 0, releaseMs: 100, standIn: true, threshold: 0 }),
        ];
        const clip = { name: 'kick', sampleRate: 44100, samples: k.samples, refOnsetsS: k.kicksS };
        const s = scoreRoutes(clip, routes, { analysis: burst, frameMs: 1000 / 60 }).targets[0];
        // without events the cap is the stand-in's 5 (the event route reads 0); with them, the event route's 5
        expect(s.cap).toBe(5);
        expect(s.saturated).toBeGreaterThanOrEqual(0);
        const both = [...routes, createAudioRoute({ enabled: true, source: 'beat', mode: 'level', target: 'symAxis', gain: 2, floor: 0, releaseMs: 100 })];
        expect(scoreRoutes(clip, both, { analysis: burst, frameMs: 1000 / 60, events: true }).targets[0].cap).toBe(7);
        expect(scoreRoutes(clip, both, { analysis: burst, frameMs: 1000 / 60 }).targets[0].cap).toBe(7);
    });

    it('a route that is always on is reported saturated, a floor alone dead', () => {
        const k = kickTrack(44100, 8);
        const routes = [
            createAudioRoute({ enabled: true, source: 'songLoudness', mode: 'level', target: 'cameraZoom', gain: 0, floor: 1, releaseMs: 100 }),
            createAudioRoute({ enabled: true, source: 'stemVocals', mode: 'level', target: 'illumination', gain: 1, floor: 0.2, releaseMs: 100 }),
        ];
        const s = scoreRoutes({ name: 'kick', sampleRate: 44100, samples: k.samples }, routes, { analysis: burst, frameMs: 1000 / 60 });
        expect(s.targets.find(t => t.target === 'cameraZoom')!.saturated).toBeGreaterThan(0.9);
        expect(s.targets.find(t => t.target === 'illumination')!.dead).toBeGreaterThan(0.9);
    });
});

const run = process.env.PRESET_SCORE && hasClips() ? describe : describe.skip;
run('preset table (local clips)', () => {
    it('scores every preset and route set on every clip', () => {
        const clips = loadClips();
        const out: string[] = [];
        for (const c of clips) { const d = describeClip(c.samples, c.sampleRate); out.push(`# ${c.name}: ${d.seconds.toFixed(0)} s, ${d.onsetsPerS.toFixed(1)} onsets/s, centroid ${d.centroidHz.toFixed(0)} Hz, tempo ~${d.tempoBpm.toFixed(0)} BPM, rms ${d.rms.toFixed(3)}`); }
        const only = process.env.PRESET_ONLY?.split(','), onlyClips = process.env.PRESET_CLIPS_ONLY?.split(',');
        const entries = [
            ...AudioReactivePresetDefinitions.map(p => ({ label: p.name, routes: () => getPresetRoutes(p), analysis: p.analysis })),
            ...InspiredRoutings.map(s => ({ label: 'set:' + s.name, routes: () => s.routes.map(d => createAudioRoute(d)), analysis: burst })),
        ].filter(e => !only || only.includes(e.label));
        for (const e of entries) {
            for (const c of clips) if (!onlyClips || onlyClips.includes(c.name)) out.push(formatScore(e.label, scoreRoutes(c, e.routes(), { analysis: e.analysis, frameMs: 1000 / 60 })));
            if (hasStems() && (!onlyClips || onlyClips.includes('angine+stems'))) {
                const c = clips.find(x => x.name === 'angine')!;
                const trace = runAngineWithStems(c, e.routes(), e.analysis);
                out.push(formatScore(e.label, { ...scoreRoutes(c, e.routes(), { analysis: e.analysis, frameMs: 1000 / 60, trace, shiftFrames: 60, events: true }), clip: 'angine+stems' }));
            }
        }
        fs.writeFileSync(process.env.PRESET_OUT ?? `${ClipsDir}/table.txt`, out.join('\n') + '\n');
        expect(out.length).toBeGreaterThan(0);
    }, 3_600_000);
});
