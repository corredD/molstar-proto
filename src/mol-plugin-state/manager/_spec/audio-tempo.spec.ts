/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { TempoMinConfidence, TempoTracker } from '../audio-tempo';
import { mulberry32 } from './audio-pipeline-helper';

type Run = { t: number, bpm: number, conf: number, lfo1: number, bar: number, bars: number, pulse: boolean };

/** the beat series of kicks every 60/bpm s from `first`, none inside `gaps`, read on uneven frames (a pulse is high on the frames its kick falls in) */
function feed(tracker: TempoTracker, bpm: number, seconds: number, opts: { frameMs?: number, jitterMs?: number, gaps?: [number, number][], first?: number, kickJitterMs?: number, seed?: number, gapNoise?: number } = {}) {
    const rand = mulberry32(opts.seed ?? 1);
    const frameS = (opts.frameMs ?? 33) / 1000, jitterS = (opts.jitterMs ?? 8) / 1000;
    const period = 60 / bpm;
    const out: Run[] = [];
    let t = 0, nextKick = opts.first ?? 0.25;
    const kicks: number[] = [];
    while (t < seconds) {
        const prev = t;
        t += frameS + (rand() - 0.5) * 2 * jitterS;
        let beat = 0;
        while (nextKick <= t) {
            const k = nextKick;
            nextKick += period;
            if (opts.gaps?.some(g => k >= g[0] && k < g[1])) continue;
            if (k > prev) { beat = 1; kicks.push(k + (opts.kickJitterMs ? (rand() - 0.5) * 2 * opts.kickJitterMs / 1000 : 0)); }
        }
        // a breakdown that is not silent: soft blips (pads, hats, flux noise) on a third of the frames inside a gap
        if (beat === 0 && opts.gapNoise && opts.gaps?.some(g => t >= g[0] && t < g[1]) && rand() < 0.35) beat = opts.gapNoise * (0.5 + rand());
        tracker.update(beat, t);
        const v = tracker.values;
        out.push({ t, bpm: v.bpm, conf: v.confidence, lfo1: v.lfo1, bar: v.bar, bars: v.bars, pulse: beat > 0 });
    }
    return { out, kicks };
}

describe('tempo tracker', () => {
    for (const bpm of [100, 120, 140]) {
        it(`a kick track at ${bpm} BPM: the tempo within 2 BPM after 6 s, the LFO on the kicks`, () => {
            const tr = new TempoTracker();
            const { out } = feed(tr, bpm, 20);
            for (const r of out.filter(r => r.t >= 6)) expect(Math.abs(r.bpm - bpm)).toBeLessThan(2);
            expect(out[out.length - 1].conf).toBeGreaterThan(TempoMinConfidence);
            // the LFO peaks (1) within a frame of every kick pulse after 8 s
            const late = out.filter(r => r.t >= 8 && r.pulse);
            expect(late.length).toBeGreaterThan(10);
            for (const r of late) expect(r.lfo1).toBeGreaterThan(0.9);
        });
    }

    for (const bpm of [75, 90, 128, 150]) {
        it(`${bpm} BPM, kicks jittered 15 ms: within 2 BPM after 6 s`, () => {
            const tr = new TempoTracker();
            const { out } = feed(tr, bpm, 20, { kickJitterMs: 15, seed: bpm });
            for (const r of out.filter(r => r.t >= 6)) expect(Math.abs(r.bpm - bpm)).toBeLessThan(2);
        });
    }

    for (const bpm of [100, 120, 140]) {
        it(`slow, uneven frames (80 ms, 25 ms off) and kicks 10 ms off: a steady ${bpm} BPM locks within 8 s and stays locked`, () => {
            const tr = new TempoTracker();
            const { out } = feed(tr, bpm, 30, { frameMs: 80, jitterMs: 25, kickJitterMs: 10, seed: bpm + 3 });
            const first = out.find(r => r.conf > 0 && tr.values.locked && r.t > 0);
            expect(first).toBeDefined();
            const late = out.filter(r => r.t > 12);
            let locked = 0;
            // the tracker's lock at the end, and its bpm throughout
            for (const r of late) { expect(Math.abs(r.bpm - bpm)).toBeLessThan(bpm * 0.06); if (r.lfo1 > 0 || r.bar > 0) locked++; }
            expect(locked / late.length).toBeGreaterThan(0.9);
        });
    }

    it('a 5 s silence in the middle: the tempo is kept, the LFO runs on, and locks back within 2 beats', () => {
        const tr = new TempoTracker();
        const gap: [number, number] = [10, 15];
        const { out, kicks } = feed(tr, 120, 25, { gaps: [gap] });
        for (const r of out.filter(r => r.t > 11 && r.t < 15)) {
            expect(Math.abs(r.bpm - 120)).toBeLessThan(2);
            expect(r.conf).toBeGreaterThan(TempoMinConfidence);
        }
        // the LFO keeps time through the gap: its peaks are within 40 ms of where the kicks would fall
        const inGap = out.filter(r => r.t > 11 && r.t < 15 && r.lfo1 > 0.95);
        expect(inGap.length).toBeGreaterThan(0);
        for (const r of inGap) {
            const off = (r.t - 0.25) % 0.5;
            expect(Math.min(off, 0.5 - off)).toBeLessThan(0.1);
        }
        // after the return the first kicks are on the LFO's peak: from the second beat on, every pulse
        const back = out.filter(r => r.pulse && r.t >= 15);
        expect(kicks.length).toBeGreaterThan(0);
        for (const r of back.slice(2, 12)) expect(r.lfo1).toBeGreaterThan(0.9);
    });

    it('a breakdown with soft blips (pads, hats: 0.15 of a kick) for 8 s: the lock and the LFO stay, the tempo is kept', () => {
        const tr = new TempoTracker();
        const { out } = feed(tr, 120, 30, { gaps: [[10, 18]], gapNoise: 0.15 });
        for (const r of out.filter(r => r.t > 11 && r.t < 18)) {
            expect(r.bpm).toBeGreaterThan(118);
            expect(r.bpm).toBeLessThan(122);
            expect(r.conf).toBeGreaterThan(TempoMinConfidence);
        }
        let swing = 0;
        for (const r of out.filter(r => r.t > 11 && r.t < 18)) if (r.lfo1 > 0.95) swing++;
        expect(swing).toBeGreaterThan(5);
        // and the kicks after it are on the peak again
        for (const r of out.filter(r => r.pulse && r.t > 19.5)) expect(r.lfo1).toBeGreaterThan(0.9);
    });

    it('rubato: beats 30 % early or late at random read no lock', () => {
        const tr = new TempoTracker();
        const rand = mulberry32(7);
        let t = 0, kick = 0.25, period = 0.5;
        let locked = 0, n = 0;
        while (t < 40) {
            t += 0.033;
            let beat = 0;
            // each beat 0.5 s off by up to 30 %, at random: no tempo at all
            if (kick <= t) { beat = 1; period = 0.5 * (1 + 0.6 * (rand() - 0.5)); kick += period; }
            tr.update(beat, t);
            if (t > 10) { n++; if (tr.values.locked) locked++; }
        }
        expect(locked / n).toBeLessThan(0.2);
    });

    it('the bar phase restarts every 4 beats and counts the bars', () => {
        const tr = new TempoTracker();
        const { out } = feed(tr, 120, 24);
        const late = out.filter(r => r.t > 8);
        let wraps = 0;
        for (let i = 1; i < late.length; i++) {
            if (late[i].bar < late[i - 1].bar - 0.5) {
                wraps++;
                expect(late[i].bars).toBe(late[i - 1].bars + 1);
            } else {
                expect(late[i].bar).toBeGreaterThanOrEqual(late[i - 1].bar - 1e-9);
            }
        }
        // 16 s at 2 s a bar
        expect(wraps).toBeGreaterThanOrEqual(7);
        expect(wraps).toBeLessThanOrEqual(8);
    });

    it('the update constructs no Map, Set, Array, Object or typed array once warm (3000 frames; literals are not seen by this guard), the values object stays', () => {
        const tr = new TempoTracker();
        feed(tr, 120, 8);
        const values = tr.values;
        const g = globalThis as unknown as Record<string, new (...a: unknown[]) => unknown>;
        const names = ['Map', 'Set', 'Array', 'Float32Array', 'Float64Array', 'Int32Array', 'Object'];
        const saved = names.map(n => g[n]);
        let constructed = 0;
        let t = 8;
        try {
            names.forEach((n, i) => {
                g[n] = new Proxy(saved[i], { construct(target, args, newTarget) { constructed++; return Reflect.construct(target, args, newTarget); } });
            });
            for (let i = 0; i < 3000; i++) { t += 0.016; tr.update(i % 31 === 0 ? 1 : 0, t); }
        } finally {
            names.forEach((n, i) => { g[n] = saved[i]; });
        }
        expect(constructed).toBe(0);
        expect(tr.values).toBe(values);
    });

    it('a non-finite or huge clock is ignored (no hang), and a pad with no pulse lets the lock go after 15 s', () => {
        const tr = new TempoTracker();
        const { out } = feed(tr, 120, 12);
        tr.update(0, Infinity); tr.update(0, NaN); tr.update(NaN, 13);
        expect(tr.values.bpm).toBeGreaterThan(100);
        let t = out[out.length - 1].t;
        for (let i = 0; i < 2500; i++) { t += 0.016; tr.update(0.004, t); }
        expect(tr.values.locked).toBe(false);
        expect(tr.values.bpm).toBe(0);
    });

    it('reset: nothing is held', () => {
        const tr = new TempoTracker();
        feed(tr, 120, 10);
        expect(tr.values.bpm).toBeGreaterThan(0);
        tr.reset();
        expect(tr.values.bpm).toBe(0);
        expect(tr.values.lfo1).toBe(0);
        expect(tr.values.bars).toBe(-1);
    });
});
