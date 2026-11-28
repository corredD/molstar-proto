/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { mulberry32 } from '../../_spec/audio-pipeline-helper';
import { LinearResampler } from '../dsp';
import { StemEventDetector, StemEventKinds } from '../stem-events';
import { StemModelId, StemModels, StemNames, StemRunResult } from '../stem-models';
import { StemWorkerCore } from '../stem-worker-core';
import type { StemWorkerRequest, StemWorkerResponse } from '../stem-worker-protocol';

type Deferred = { promise: Promise<StemRunResult>, resolve(r: StemRunResult): void, reject(e: unknown): void };
function deferred(): Deferred {
    let resolve!: (r: StemRunResult) => void, reject!: (e: unknown) => void;
    const promise = new Promise<StemRunResult>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

/** a runner whose runs finish when the test says, and which notes a dispose while one runs */
function fakeRunner() {
    const runs: Deferred[] = [];
    const state = { running: 0, disposed: false, disposedWhileRunning: false };
    const runner = {
        run() {
            const d = deferred();
            runs.push(d);
            state.running++;
            return d.promise.finally(() => { state.running--; });
        },
        async dispose() {
            if (state.running > 0) state.disposedWhileRunning = true;
            state.disposed = true;
        },
    };
    return { runner, runs, state };
}

/** one frame at the newest sample of the window */
function result(model: StemModelId): StemRunResult {
    const W = StemModels[model].windowSamples;
    return { centers: Float64Array.from([W - 1]), energies: Object.fromEntries(StemNames.map(s => [s, Float32Array.from([1])])) as StemRunResult['energies'] };
}

function setup() {
    const posted: StemWorkerResponse[] = [];
    const runners = new Map<StemModelId, ReturnType<typeof fakeRunner>>();
    const core = new StemWorkerCore({
        post: m => posted.push(m),
        prepare: (_, ep) => ep,
        createRunner: async id => {
            const f = fakeRunner();
            runners.set(id, f);
            return f.runner;
        },
        now: () => 0,
    });
    const load = (model: StemModelId): StemWorkerRequest => ({ type: 'load', model, baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
    let time = 0;
    /** one chunk of the model's audio, 44.1 kHz, in the tap's 4096-sample blocks: enough for a run */
    const feedChunk = (model: StemModelId) => {
        const block = 4096;
        for (let i = 0; i < StemModels[model].chunkSamples; i += block) {
            core.handle({ type: 'audio', left: new Float32Array(block), right: new Float32Array(block), sampleRate: 44100, time });
            time += block / 44100;
        }
    };
    return { core, posted, runners, load, feedChunk };
}

const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const errors = (posted: StemWorkerResponse[]) => posted.filter(m => m.type === 'status' && m.state === 'error');

describe('stem worker core', () => {
    it('runs the model once a chunk of audio has come and posts its frames', async () => {
        const { core, posted, runners, load, feedChunk } = setup();
        core.handle(load('spleeter'));
        await flush();
        feedChunk('spleeter');
        await flush();
        const a = runners.get('spleeter')!;
        expect(a.runs.length).toBe(1);
        a.runs[0].resolve(result('spleeter'));
        await flush();
        expect(posted.filter(m => m.type === 'stems').map(m => m.model)).toEqual(['spleeter']);
    });

    it('a model switch waits for the run in flight before it disposes the old model', async () => {
        const { core, posted, runners, load, feedChunk } = setup();
        core.handle(load('spleeter'));
        await flush();
        feedChunk('spleeter');
        await flush();
        const a = runners.get('spleeter')!;
        expect(a.runs.length).toBe(1);

        core.handle(load('scnet'));
        await flush();
        expect(a.state.disposed).toBe(false);

        a.runs[0].resolve(result('spleeter'));
        await flush();
        expect(a.state.disposed).toBe(true);
        expect(a.state.disposedWhileRunning).toBe(false);
        expect(runners.has('scnet')).toBe(true);
        // the old model's frames are dropped
        expect(posted.filter(m => m.type === 'stems')).toEqual([]);
    });

    it('a run that fails after a switch reports nothing, and never under the new model', async () => {
        const { core, posted, runners, load, feedChunk } = setup();
        core.handle(load('htdemucs'));
        await flush();
        feedChunk('htdemucs');
        await flush();
        core.handle(load('scnet'));
        await flush();
        runners.get('htdemucs')!.runs[0].reject(new Error('RuntimeError: null function'));
        await flush();
        expect(errors(posted)).toEqual([]);
        expect(runners.get('htdemucs')!.state.disposedWhileRunning).toBe(false);
    });

    it('Off waits for the run in flight before it disposes the model', async () => {
        const { core, runners, load, feedChunk } = setup();
        core.handle(load('spleeter'));
        await flush();
        feedChunk('spleeter');
        await flush();
        const a = runners.get('spleeter')!;
        core.handle({ type: 'unload' });
        await flush();
        expect(a.state.disposed).toBe(false);
        a.runs[0].resolve(result('spleeter'));
        await flush();
        expect(a.state.disposed).toBe(true);
        expect(a.state.disposedWhileRunning).toBe(false);
    });

    it('an error of the model that runs is reported under its name', async () => {
        const { core, posted, runners, load, feedChunk } = setup();
        core.handle(load('spleeter'));
        await flush();
        feedChunk('spleeter');
        await flush();
        runners.get('spleeter')!.runs[0].reject(new Error('OrtRun failed'));
        await flush();
        expect(errors(posted).map(m => m.model)).toEqual(['spleeter']);
    });
});

/**
 * drums on the left, bass on the right (an identity separation reads them back): kicks every 0.5 s and hats between,
 * bass notes every second, their loudness drawn at random
 */
function drumsAndBass(seconds: number, SR = 44100) {
    const n = Math.round(seconds * SR);
    const drums = new Float64Array(n), bass = new Float64Array(n);
    const rnd = mulberry32(5);
    for (let t0 = 0.5; t0 < seconds - 0.2; t0 += 0.5) {
        const amp = 0.3 + 0.7 * rnd(), s0 = Math.round(t0 * SR);
        for (let i = 0; i < Math.round(0.12 * SR); i++) {
            const t = i / SR;
            drums[s0 + i] += amp * Math.exp(-t / 0.04) * Math.sin(2 * Math.PI * (50 * t + 1.5 * (1 - Math.exp(-t / 0.03))));
        }
        const h0 = Math.round((t0 + 0.25) * SR), hat = 0.05 + 0.2 * rnd();
        let prev = 0;
        for (let i = 0; i < Math.round(0.02 * SR) && h0 + i < n; i++) {
            const w = rnd() * 2 - 1;
            drums[h0 + i] += hat * Math.exp(-i / SR / 0.006) * (w - prev);
            prev = w;
        }
    }
    for (let t0 = 0.75, k = 0; t0 < seconds - 1; t0 += 1, k++) {
        const f = [55, 82, 65, 73][k % 4], amp = 0.2 + 0.3 * rnd(), s0 = Math.round(t0 * SR);
        for (let i = 0; i < Math.round(0.9 * SR); i++) {
            const t = i / SR;
            // faded out: a cut note's click is a marginal event, one a run's own p95 may read otherwise than the song's
            bass[s0 + i] += amp * Math.min(1, t / 0.005, (0.9 - t) / 0.1) * Math.exp(-t / 0.6) * Math.sin(2 * Math.PI * f * t);
        }
    }
    return { drums: Float32Array.from(drums), bass: Float32Array.from(bass) };
}

/** every event of the whole signal in one run, [time s, dBFS, kind] */
function wholeEvents(drums: Float32Array, bass: Float32Array) {
    const pad = 4096, W = drums.length + 2 * pad;
    const d = new Float32Array(W), b = new Float32Array(W);
    d.set(drums, pad);
    b.set(bass, pad);
    const batch = new StemEventDetector(W).run(d, b, -pad, 0, W);
    const out: [number, number, number][] = [];
    for (let i = 0; i < batch.count; i++) out.push([batch.at[i] / 44100, batch.dbfs[i], batch.kinds[i]]);
    return out;
}

type Events = NonNullable<Extract<StemWorkerResponse, { type: 'stems' }>['events']>;

/** a model that separates nothing: drums are the left channel, bass the right */
function identitySetup(model: StemModelId, sampleRate = 44100) {
    const posted: StemWorkerResponse[] = [];
    const audioFroms: number[] = [];
    const core = new StemWorkerCore({
        post: m => posted.push(m),
        prepare: (_, ep) => ep,
        createRunner: async () => ({
            async run(left: Float32Array, right: Float32Array, audioFrom?: number) {
                audioFroms.push(audioFrom ?? 0);
                return { ...result(model), audio: { drums: left.slice(), bass: right.slice() } };
            },
            async dispose() { },
        }),
        now: () => 0,
    });
    let time = 0, at = 0;
    const block = 4096;
    /** `samples` more of the signal, in the tap's blocks; flushed after each block unless `pileUp` */
    const feed = async (sig: { drums: Float32Array, bass: Float32Array }, samples: number, pileUp = false) => {
        for (const end = at + samples; at + block <= end; at += block) {
            core.handle({ type: 'audio', left: sig.drums.slice(at, at + block), right: sig.bass.slice(at, at + block), sampleRate, time });
            time += block / sampleRate;
            if (!pileUp) await flush();
        }
        await flush();
    };
    const restart = () => { time = 0; at = 0; };
    const events = () => {
        const out: [number, number, number][] = [];
        const batches: Events[] = [];
        for (const m of posted) {
            if (m.type !== 'stems' || !m.events) continue;
            batches.push(m.events);
            for (let i = 0; i < m.events.times.length; i++) out.push([m.events.times[i], m.events.dbfs[i], m.events.kinds[i]]);
        }
        return { out, batches };
    };
    return { core, posted, feed, events, restart, audioFroms };
}

/** the events of kind k inside [t0, t1) */
const within = (ev: [number, number, number][], k: number, t0: number, t1: number) => ev.filter(e => e[2] === k && e[0] >= t0 && e[0] < t1);

function expectSameEvents(got: [number, number, number][], want: [number, number, number][], t0: number, t1: number, tolS = 1e-6) {
    for (let k = 0; k < StemEventKinds.length; k++) {
        const g = within(got, k, t0, t1), w = within(want, k, t0, t1);
        expect(g.length).toBe(w.length);
        w.forEach((e, i) => {
            expect(Math.abs(g[i][0] - e[0])).toBeLessThan(tolS);
            expect(Math.abs(g[i][1] - e[1])).toBeLessThan(0.01);
        });
    }
}

describe('stem worker core: stem events', () => {
    for (const model of ['htdemucs', 'spleeter', 'scnet'] as const) {
        it(`chunk seams: 24 s run by run (${model}: its window and chunk) gives the whole signal's events exactly`, async () => {
            const sig = drumsAndBass(24);
            const { core, feed, events, audioFroms } = identitySetup(model);
            core.handle({ type: 'load', model, baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
            await flush();
            await feed(sig, sig.drums.length);
            const { out, batches } = events();
            expect(batches.length).toBeGreaterThan(2);
            // each run's region starts where the last one's ended: no gap, no overlap
            for (let i = 1; i < batches.length; i++) expect(Math.abs(batches[i].from - batches[i - 1].until)).toBeLessThan(1e-9);
            // the context before the region: at most EventContextS of the window
            const W = StemModels[model].windowSamples;
            for (const a of audioFroms) expect(a).toBeGreaterThanOrEqual(0);
            expect(Math.max(...audioFroms)).toBeLessThan(W);
            expectSameEvents(out, wholeEvents(sig.drums, sig.bass), batches[0].from + 0.3, batches[batches.length - 1].until);
        });
    }

    it('a 48 kHz context: the runs\' regions join within a resampled sample, and their events are the whole signal\'s', async () => {
        const sig = drumsAndBass(24, 48000);
        const { core, feed, events } = identitySetup('spleeter', 48000);
        core.handle({ type: 'load', model: 'spleeter', baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
        await flush();
        await feed(sig, sig.drums.length);
        const { out, batches } = events();
        // the context clock against the resampled sample count: a seam is off by under one 44.1 kHz sample, either way
        for (let i = 1; i < batches.length; i++) expect(Math.abs(batches[i].from - batches[i - 1].until)).toBeLessThan(1 / 44100);
        const ratio = 48000 / 44100;
        const whole = { drums: new LinearResampler(ratio).process(sig.drums), bass: new LinearResampler(ratio).process(sig.bass) };
        expectSameEvents(out, wholeEvents(whole.drums, whole.bass), batches[0].from + 0.3, batches[batches.length - 1].until, 1 / 44100);
    });

    it('a pile-up run (consumed > chunk) repeats no event and loses none inside its context', async () => {
        const sig = drumsAndBass(24);
        const { core, feed, events } = identitySetup('htdemucs');
        core.handle({ type: 'load', model: 'htdemucs', baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
        await flush();
        const C = StemModels.htdemucs.chunkSamples;
        await feed(sig, 2 * C);
        // 1.4 chunks arrive while nothing runs the model (fed without a flush): the next run covers them all
        await feed(sig, 1.4 * C, true);
        await feed(sig, sig.drums.length - 3.4 * C - 4096);
        const { out, batches } = events();
        expect(batches.some(b => b.until - b.from > 1.3 * C / 44100)).toBe(true);
        expectSameEvents(out, wholeEvents(sig.drums, sig.bass), batches[0].from + 0.3, batches[batches.length - 1].until);
    });

    it('a run that falls behind by more than the window less the hold-back leaves a hole, and reports the audio it lost', async () => {
        const sig = drumsAndBass(30);
        const { core, feed, events, posted } = identitySetup('htdemucs');
        core.handle({ type: 'load', model: 'htdemucs', baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
        await flush();
        const C = StemModels.htdemucs.chunkSamples, W = StemModels.htdemucs.windowSamples;
        await feed(sig, 2 * C);
        // 1.6 windows arrive while nothing runs the model: the window holds only the last W of them
        await feed(sig, 1.6 * W, true);
        await feed(sig, 2 * C);
        const { batches } = events();
        const stems = posted.filter(m => m.type === 'stems');
        const lost = stems.map(m => m.type === 'stems' ? m.lostMs ?? 0 : 0);
        // no loss on the runs that kept up
        expect(lost[0]).toBe(0);
        expect(lost[1]).toBe(0);
        // the run after the pile-up: its region starts after the last one's end, by the lost audio
        const k = batches.findIndex((b, i) => i > 0 && b.from - batches[i - 1].until > 0.5);
        expect(k).toBeGreaterThan(0);
        const gap = batches[k].from - batches[k - 1].until;
        expect(lost[k]).toBeGreaterThan(0);
        expect(Math.abs(lost[k] / 1000 - gap)).toBeLessThan(0.1);
        // and none when the next run is on time again
        expect(lost[k + 1] ?? 0).toBe(0);
    });

    it('reset clears the carried gap and the counter', async () => {
        const sig = drumsAndBass(14);
        const a = identitySetup('htdemucs');
        a.core.handle({ type: 'load', model: 'htdemucs', baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
        await flush();
        await a.feed(sig, 9 * 44100);
        a.core.handle({ type: 'reset' });
        a.posted.length = 0;
        a.restart();
        await a.feed(sig, sig.drums.length);

        const b = identitySetup('htdemucs');
        b.core.handle({ type: 'load', model: 'htdemucs', baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
        await flush();
        await b.feed(sig, sig.drums.length);
        expect(a.events().out.length).toBeGreaterThan(10);
        expect(a.events().out).toEqual(b.events().out);
    });

    it('echoes the epoch of the last load or reset; a run started before a reset carries the epoch it started under', async () => {
        const { core, posted, runners, feedChunk } = setup();
        core.handle({ type: 'load', model: 'htdemucs', baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '', epoch: 3 });
        await flush();
        feedChunk('htdemucs');
        await flush();
        core.handle({ type: 'reset', epoch: 4 });
        runners.get('htdemucs')!.runs[0].resolve(result('htdemucs'));
        await flush();
        feedChunk('htdemucs');
        await flush();
        runners.get('htdemucs')!.runs[1].resolve(result('htdemucs'));
        await flush();
        expect(posted.filter(m => m.type === 'stems').map(m => m.type === 'stems' && m.epoch)).toEqual([3, 4]);
    });

    it('a runner result without audio posts no events', async () => {
        const { core, posted, runners, load, feedChunk } = setup();
        core.handle(load('htdemucs'));
        await flush();
        feedChunk('htdemucs');
        await flush();
        runners.get('htdemucs')!.runs[0].resolve(result('htdemucs'));
        await flush();
        const stems = posted.filter(m => m.type === 'stems');
        expect(stems.length).toBe(1);
        expect(stems[0].type === 'stems' && stems[0].events).toBeUndefined();
    });
});

/** a model that separates nothing: drums the left channel, bass the right, other their half sum, vocals their half difference */
function listenSetup(model: StemModelId) {
    const posted: StemWorkerResponse[] = [];
    const asked: (boolean | undefined)[] = [];
    const core = new StemWorkerCore({
        post: m => posted.push(m),
        prepare: (_, ep) => ep,
        createRunner: async () => ({
            async run(left: Float32Array, right: Float32Array, _audioFrom?: number, allStems?: boolean) {
                asked.push(allStems);
                const other = left.map((v, i) => (v + right[i]) / 2), vocals = left.map((v, i) => (v - right[i]) / 2);
                const audio = allStems ? { drums: left.slice(), bass: right.slice(), other, vocals } : { drums: left.slice(), bass: right.slice() };
                return { ...result(model), audio };
            },
            async dispose() { },
        }),
        now: () => 0,
    });
    let time = 0, at = 0;
    const block = 4096;
    const feed = async (sig: { drums: Float32Array, bass: Float32Array }, samples: number) => {
        for (const end = at + samples; at + block <= end; at += block) {
            core.handle({ type: 'audio', left: sig.drums.slice(at, at + block), right: sig.bass.slice(at, at + block), sampleRate: 44100, time });
            time += block / 44100;
            await flush();
        }
    };
    const chunks = () => posted.flatMap(m => m.type === 'stems' && m.listen ? [m.listen] : []);
    return { core, posted, feed, chunks, asked };
}

describe('stem worker core: listening', () => {
    for (const model of ['htdemucs', 'spleeter', 'scnet'] as const) {
        it(`${model}: four stems over exactly the consumed samples (less the hold-back), tiling across runs`, async () => {
            const sig = drumsAndBass(24);
            const { core, feed, chunks } = listenSetup(model);
            core.handle({ type: 'load', model, baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
            core.handle({ type: 'listen', on: true });
            await flush();
            await feed(sig, sig.drums.length);
            const list = chunks();
            expect(list.length).toBeGreaterThan(2);
            for (let i = 1; i < list.length; i++) {
                expect(Math.abs(list[i - 1].time + list[i - 1].samples.drums.length / 44100 - list[i].time)).toBeLessThan(1e-9);
            }
            for (const c of list) {
                const n = c.samples.drums.length;
                for (const name of StemNames) expect(c.samples[name].length).toBe(n);
                const first = Math.round(c.time * 44100);
                for (let i = 0; i < n; i += 997) {
                    const j = first + i, l = j >= 0 && j < sig.drums.length ? sig.drums[j] : 0, r = j >= 0 && j < sig.bass.length ? sig.bass[j] : 0;
                    expect(c.samples.drums[i]).toBeCloseTo(l, 6);
                    expect(c.samples.bass[i]).toBeCloseTo(r, 6);
                    expect(c.samples.other[i]).toBeCloseTo((l + r) / 2, 6);
                    expect(c.samples.vocals[i]).toBeCloseTo((l - r) / 2, 6);
                }
            }
            // the chunks lay down the signal from the second run's region on without a hole: the sum of lengths is
            // the span from the first start to the last end
            const span = list[list.length - 1].time + list[list.length - 1].samples.drums.length / 44100 - list[0].time;
            expect(span * 44100).toBeCloseTo(list.reduce((a, c) => a + c.samples.drums.length, 0), 0);
        });
    }

    it('asks the runner for all four stems only while listening, and posts nothing extra otherwise', async () => {
        const sig = drumsAndBass(24);
        const { core, feed, chunks, asked } = listenSetup('spleeter');
        core.handle({ type: 'load', model: 'spleeter', baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
        await flush();
        await feed(sig, 8 * 44100);
        expect(chunks()).toEqual([]);
        expect(asked.length).toBeGreaterThan(0);
        expect(asked.every(a => !a)).toBe(true);
        core.handle({ type: 'listen', on: true });
        const before = asked.length;
        await feed(sig, 8 * 44100);
        expect(asked.slice(before).every(a => a === true)).toBe(true);
        const n = chunks().length;
        expect(n).toBeGreaterThan(0);
        core.handle({ type: 'listen', on: false });
        await feed(sig, 8 * 44100);
        expect(chunks().length).toBe(n);
    });

    it('a run that straddles a reset posts no listening chunk', async () => {
        const { core, posted, runners, load, feedChunk } = setup();
        core.handle(load('spleeter'));
        core.handle({ type: 'listen', on: true });
        await flush();
        feedChunk('spleeter');
        await flush();
        core.handle({ type: 'reset' });
        const W = StemModels.spleeter.windowSamples;
        const full = new Float32Array(W);
        runners.get('spleeter')!.runs[0].resolve({ ...result('spleeter'), audio: { drums: full, bass: full, other: full, vocals: full } });
        await flush();
        const stems = posted.filter(m => m.type === 'stems');
        expect(stems.length).toBe(1);
        expect(stems[0].type === 'stems' && stems[0].listen).toBeUndefined();
    });

    it('a NaN or Infinity from the model reaches the speakers as 0', async () => {
        const { core, posted, runners, load, feedChunk } = setup();
        core.handle(load('spleeter'));
        core.handle({ type: 'listen', on: true });
        await flush();
        feedChunk('spleeter');
        await flush();
        const W = StemModels.spleeter.windowSamples;
        const mk = () => new Float32Array(W).fill(0.5);
        const other = mk(), vocals = mk();
        // inside the region (the last 0.35 s of the window are held back)
        other[W - 20000] = NaN;
        vocals[W - 20000] = Infinity;
        runners.get('spleeter')!.runs[0].resolve({ ...result('spleeter'), audio: { drums: mk(), bass: mk(), other, vocals } });
        await flush();
        const listen = posted.flatMap(m => m.type === 'stems' && m.listen ? [m.listen] : [])[0];
        expect(listen).toBeDefined();
        for (const name of StemNames) for (const v of listen.samples[name]) expect(Number.isFinite(v)).toBe(true);
        expect(listen.samples.other[listen.samples.other.length - 20000 + Math.round(0.35 * 44100)]).toBe(0);
    });

    it('the chunk is a copy: the runner reuses its buffers', async () => {
        const { core, posted, runners, load, feedChunk } = setup();
        core.handle(load('spleeter'));
        core.handle({ type: 'listen', on: true });
        await flush();
        const W = StemModels.spleeter.windowSamples;
        const buf = new Float32Array(W).fill(0.25);
        const audio = { drums: buf, bass: buf, other: buf, vocals: buf };
        feedChunk('spleeter');
        await flush();
        runners.get('spleeter')!.runs[0].resolve({ ...result('spleeter'), audio });
        await flush();
        buf.fill(0.75);
        const first = posted.flatMap(m => m.type === 'stems' && m.listen ? [m.listen] : [])[0];
        expect(first.samples.drums[0]).toBe(0.25);
    });
});
