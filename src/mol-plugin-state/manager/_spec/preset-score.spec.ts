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
            createAudioRoute({ enabled: true, source: 'beat', mode: 'onset', target: 'symAxis', gain: 3, floor: 0, releaseMs: 100, standIn: true }),
            createAudioRoute({ enabled: true, source: 'mids', mode: 'level', target: 'symAxis', gain: 1, floor: 0, releaseMs: 100 }),
        ];
        const clip = { name: 'kick', sampleRate: 44100, samples: k.samples, refOnsetsS: k.kicksS };
        // without events: the stand-in (3) and the non-event route (1); with them: the event route (5) and the non-stand-in (1)
        expect(scoreRoutes(clip, routes, { analysis: burst, frameMs: 1000 / 60 }).targets[0].cap).toBe(4);
        expect(scoreRoutes(clip, routes, { analysis: burst, frameMs: 1000 / 60, events: true }).targets[0].cap).toBe(6);
    });

    it('a route narrowed with Who is read, not dead (it sits in the scope slots, not the global drive)', () => {
        const k = kickTrack(44100, 8);
        const chain = { level: 'chain' as const, entryId: '6Q3Q', modelNum: 1, entityId: '1', operatorName: '1', asymId: 'A' };
        const mk = (affect?: typeof chain) => [createAudioRoute({ enabled: true, source: 'beat', mode: 'onset', target: 'symAxis', gain: 5, floor: 0, releaseMs: 100, affect })];
        const clip = { name: 'kick', sampleRate: 44100, samples: k.samples, refOnsetsS: k.kicksS };
        const all = scoreRoutes(clip, mk(), { analysis: burst, frameMs: 1000 / 60, events: true }).targets[0];
        const narrowed = scoreRoutes(clip, mk(chain), { analysis: burst, frameMs: 1000 / 60, events: true }).targets[0];
        expect(all.dead).toBeLessThan(0.99);
        expect(narrowed.dead).toBeCloseTo(all.dead, 5);
        expect(narrowed.rho).toBeCloseTo(all.rho, 5);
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
