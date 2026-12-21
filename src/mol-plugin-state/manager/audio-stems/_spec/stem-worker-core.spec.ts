/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { mulberry32 } from '../../_spec/audio-pipeline-helper';
import { LinearResampler } from '../dsp';
import { EventHoldBackS, StemEventDetector, StemEventKinds } from '../stem-events';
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

describe('stem worker core: the download\'s progress', () => {
    type File = { bytes: number, cached: boolean };
    /** a core whose runner, per base URL, lands `files` (through onFile) and then loads, or fails */
    function setupFiles(perBase: Record<string, { files: File[], fail?: boolean }>) {
        const posted: StemWorkerResponse[] = [];
        let landing: (() => void) | undefined;
        const core = new StemWorkerCore({
            post: m => posted.push(m),
            prepare: (_, ep) => ep,
            createRunner: async (_id, baseUrl, _ep, onFile) => {
                const plan = perBase[baseUrl];
                for (const f of plan.files) {
                    // a test can hold the load between two files
                    await new Promise<void>(r => { landing = r; if (!holding) r(); });
                    onFile(f);
                }
                if (plan.fail) throw new Error(`${baseUrl}: not here`);
                return fakeRunner().runner;
            },
            now: () => 0,
        });
        let holding = false;
        const hold = (on: boolean) => { holding = on; if (!on) landing?.(); };
        const loading = () => posted.filter(m => m.type === 'status' && m.state === 'loading') as Extract<StemWorkerResponse, { type: 'status' }>[];
        return { core, posted, loading, hold };
    }
    const load = (baseUrls: string[]): StemWorkerRequest => ({ type: 'load', model: 'htdemucs', baseUrls, executionProvider: 'wasm', wasmPath: '' });
    const info = StemModels.htdemucs;

    it('reports each file as it lands: the files and bytes so far, of the model\'s files and stated size', async () => {
        const { core, loading } = setupFiles({ 'remote/': { files: [{ bytes: 6e6, cached: false }, { bytes: 5e6, cached: false }] } });
        core.handle(load(['remote/']));
        await flush();
        const ls = loading();
        // before any file: no progress, nothing said of where the bytes come from
        expect(ls[0].download).toBeUndefined();
        expect(ls.slice(1).map(m => m.download)).toEqual([
            { files: 1, filesTotal: info.files.length, bytes: 6e6, bytesTotal: info.downloadBytes, cached: false },
            { files: 2, filesTotal: info.files.length, bytes: 11e6, bytesTotal: info.downloadBytes, cached: false },
        ]);
    });

    it('says the bytes came from the cache only while every file did', async () => {
        const { core, loading } = setupFiles({ 'remote/': { files: [{ bytes: 1, cached: true }, { bytes: 1, cached: false }, { bytes: 1, cached: true }] } });
        core.handle(load(['remote/']));
        await flush();
        expect(loading().slice(1).map(m => m.download!.cached)).toEqual([true, false, false]);
    });

    it('the message names the model and where the bytes come from, never a base URL', async () => {
        const { core, loading } = setupFiles({
            'https://site.example/models/stems/htdemucs/': { files: [], fail: true },
            'remote/': { files: [{ bytes: 1, cached: true }] },
        });
        core.handle(load(['https://site.example/models/stems/htdemucs/', 'remote/']));
        await flush();
        const messages = loading().map(m => m.message!);
        for (const m of messages) {
            expect(m).toContain(info.label);
            expect(m).not.toMatch(/https?:|remote\//);
        }
        expect(messages[messages.length - 1]).toMatch(/cache/);
    });

    it('a base URL that fails after a file landed leaves no progress behind: the next one counts from 0', async () => {
        const { core, loading } = setupFiles({
            'local/': { files: [{ bytes: 900, cached: false }], fail: true },
            'remote/': { files: [{ bytes: 5e6, cached: false }] },
        });
        core.handle(load(['local/', 'remote/']));
        await flush();
        const downloads = loading().map(m => m.download);
        // local: none, then its file; remote: none, then its own file counted from 0
        expect(downloads.map(d => d?.files)).toEqual([undefined, 1, undefined, 1]);
        expect(downloads[3]!.bytes).toBe(5e6);
    });

    it('a load that was unloaded posts no progress for the files that land after', async () => {
        const { core, posted, hold } = setupFiles({ 'remote/': { files: [{ bytes: 1, cached: false }, { bytes: 1, cached: false }] } });
        hold(true);
        core.handle(load(['remote/']));
        await flush();
        core.handle({ type: 'unload' });
        const before = posted.length;
        hold(false);
        await flush();
        hold(false);
        await flush();
        expect(posted.slice(before).filter(m => m.type === 'status' && m.download)).toEqual([]);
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

/**
 * the worker as a stream buffer (lane stem-live): audio waits in a FIFO bounded by the heard delay and the runs take it
 * oldest first, so a slow run eats headroom and the next ones catch up, with nothing dropped inside the delay
 */
describe('stem worker core: the stream buffer', () => {
    const SR = 44100, block = 4096;
    const model: StemModelId = 'htdemucs';
    const W = StemModels[model].windowSamples;
    const H = Math.round(EventHoldBackS * SR);

    /** a runner whose runs the test finishes, each with the window as drums and bass (zeros: no events, but the regions) and a frame every hop */
    function streamSetup(delayS?: number, hurried?: (boolean | undefined)[]) {
        const posted: StemWorkerResponse[] = [];
        const pending: { resolve(r: StemRunResult): void, left: Float32Array }[] = [];
        let nowMs = 0;
        const core = new StemWorkerCore({
            post: m => posted.push(m),
            prepare: (_, ep) => ep,
            createRunner: async () => ({
                run(left: Float32Array, _r?: Float32Array, _a?: number, _all?: boolean, hurry?: boolean) {
                    hurried?.push(hurry);
                    return new Promise<StemRunResult>(resolve => pending.push({ resolve, left }));
                },
                async dispose() { },
            }),
            now: () => nowMs,
        });
        core.handle({ type: 'load', model, baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
        if (delayS !== undefined) core.handle({ type: 'delay', seconds: delayS });
        let time = 0;
        const frames = Math.floor((W - 512) / 1024) + 1;
        const full = (): StemRunResult => ({
            centers: Float64Array.from({ length: frames }, (_, i) => i * 1024 + 512),
            energies: Object.fromEntries(StemNames.map(s => [s, new Float32Array(frames).fill(1)])) as StemRunResult['energies'],
            audio: { drums: new Float32Array(W), bass: new Float32Array(W) },
        });
        return {
            core, posted, pending,
            /** `seconds` of audio arrive (the clock of the context and of the worker's `now` move with them) */
            async feed(seconds: number) {
                for (let n = 0; n < Math.round(seconds * SR); n += block) {
                    core.handle({ type: 'audio', left: new Float32Array(block), right: new Float32Array(block), sampleRate: SR, time });
                    time += block / SR;
                    nowMs += block / SR * 1000;
                    await flush();
                }
            },
            /** the oldest run in flight finishes, `computeS` after it started: the clock stands for it */
            async finish() {
                const run = pending.shift()!;
                run.resolve(full());
                await flush();
            },
            stems: () => posted.filter((m): m is Extract<StemWorkerResponse, { type: 'stems' }> => m.type === 'stems'),
        };
    }

    it('a slow run (1.5 windows) then fast ones: nothing is dropped, the next run takes the oldest audio, regions and frames tile', async () => {
        const s = streamSetup(30);
        await flush();
        await s.feed(5 + 0.1);
        expect(s.pending.length).toBe(1);
        // the first run takes 1.5 windows: that much audio arrives meanwhile
        await s.feed(1.5 * W / SR);
        await s.finish();
        await flush();
        // the next run starts at once, on the audio the first left
        expect(s.pending.length).toBe(1);
        await s.finish();
        await s.feed(1);
        while (s.pending.length) await s.finish();
        const stems = s.stems();
        expect(stems.length).toBeGreaterThanOrEqual(3);
        for (const m of stems) expect(m.lostMs ?? 0).toBe(0);
        for (let i = 1; i < stems.length; i++) {
            expect(Math.abs(stems[i].events!.from - stems[i - 1].events!.until)).toBeLessThan(1e-9);
            // the levels' frames tile too (each run's grid is its window's: a hop, give or take one): in order, none missing
            const prev = stems[i - 1].times, cur = stems[i].times;
            const step = cur[0] - prev[prev.length - 1];
            expect(step).toBeGreaterThan(0);
            expect(step).toBeLessThanOrEqual(2 * 1024 / SR + 1e-9);
        }
        // no run advances more than the window less the hold-back
        for (const m of stems) expect(m.events!.until - m.events!.from).toBeLessThanOrEqual((W - H) / SR + 1e-9);
    });

    it('a backlog past the delay less a run\'s compute drops its oldest audio once, as a hole the run reports', async () => {
        const s = streamSetup(14);
        await flush();
        await s.feed(5.1);
        // each run takes 10 s (the worker's clock): the budget is 14 - 10 s
        await s.feed(10);
        await s.finish();
        await s.feed(10);
        await s.finish();
        await s.feed(0.2);
        const stems = s.stems();
        expect(stems.length).toBe(2);
        const gap = stems[1].events!.from - stems[0].events!.until;
        expect(gap).toBeGreaterThan(1);
        expect(Math.abs((stems[1].lostMs ?? 0) / 1000 - gap)).toBeLessThan(0.05);
        // the floor is the chunk (D less the 10 s run leaves under it): it keeps one chunk of the 10 s that waited
        expect(stems[1].events!.until - stems[1].events!.from).toBeCloseTo(5, 3);
        // what it kept is what the delay can still use: the run's start is within the delay of the newest audio
        expect(s.pending.length).toBe(1);
    });

    it('one slow run does not make the next drop audio that would arrive in time (the compute estimate is a median of the last runs)', async () => {
        const s = streamSetup(25);
        await flush();
        await s.feed(5.1);
        // runs of 7 s, a spike of 15 s, then 7 s again: the backlog of the spike (15 s) is within 25 - 7 - 1 - the hold-back
        for (const c of [7, 7, 7, 7, 15, 7]) {
            await s.feed(c);
            await s.finish();
        }
        for (const m of s.stems()) expect(m.lostMs ?? 0).toBe(0);
        expect(s.stems().length).toBe(6);
    });

    it('a run that arrives after its audio is heard says how late (lateMs), whether or not audio was dropped', async () => {
        const s = streamSetup(14);
        await flush();
        await s.feed(5.1);
        // the first run takes 20 s: its region's start (the stream's start) was due 14 s after it entered
        await s.feed(20);
        await s.finish();
        const m = s.stems()[0];
        expect(m.lostMs ?? 0).toBe(0);
        // (5.1 s + 20 s of audio arrived) less the delay, 14 s, less the hold-back's share: about 11.5 s
        expect(m.lateMs).toBeGreaterThan(11 * 1000);
        expect(m.lateMs).toBeLessThan(12 * 1000);
        // a run on time says nothing
        await s.feed(0.2);
        await s.finish();
        expect(s.stems()[1]?.lateMs ?? 0).toBe(0);
    });

    it('a run hurries (no pauses for the renderer) while another waits behind it, and not when it has caught up', async () => {
        const hurried: (boolean | undefined)[] = [];
        const s = streamSetup(60, hurried);
        await flush();
        await s.feed(5.1);
        // 14 s arrive while the first run goes: the second takes 7.45 s of them with 6.5 s still waiting, the third the rest
        await s.feed(14);
        await s.finish();
        await s.finish();
        expect(s.pending.length).toBe(1);
        expect(hurried).toEqual([false, true, false]);
    });

    it('the delay keeps a second of slack: a backlog that would arrive with no time to spare is dropped', async () => {
        const s = streamSetup(14);
        await flush();
        await s.feed(5.1);
        // the first run takes 6.5 s (the clock moves with the audio): 6.5 s wait; 14 - 6.5 - the hold-back leaves 7.15 s, less the slack 6.15
        await s.feed(6.5);
        await s.finish();
        await s.feed(0.1);
        const m = s.stems()[0];
        expect(m).toBeDefined();
        expect(s.pending.length).toBe(1);
        await s.finish();
        expect(s.stems()[1].lostMs ?? 0).toBeGreaterThan(0);
    });

    it('a reset in the middle of a backlog drops all of it', async () => {
        const s = streamSetup(25);
        await flush();
        await s.feed(5.1);
        await s.feed(12);
        s.core.handle({ type: 'reset', epoch: 1 });
        await s.finish();
        await flush();
        // the run in flight was started under the old epoch; no run follows it on the old audio
        expect(s.pending.length).toBe(0);
        const before = s.stems().length;
        await s.feed(5.2);
        expect(s.pending.length).toBe(1);
        await s.finish();
        const m = s.stems()[before];
        expect(m.epoch).toBe(1);
        expect(m.lostMs ?? 0).toBe(0);
    });
});

describe('the backlog gathered while the model downloaded (Ludo, 2026-12-20)', () => {
    it('a run starts as soon as the runner is made, without more audio (a paused song sends none)', async () => {
        const posted: StemWorkerResponse[] = [];
        const f = fakeRunner();
        let release!: () => void;
        const gate = new Promise<void>(r => { release = r; });
        const core = new StemWorkerCore({
            post: m => posted.push(m),
            prepare: (_, ep) => ep,
            createRunner: async () => { await gate; return f.runner; },
            now: () => 0,
        });
        core.handle({ type: 'delay', seconds: 25 });
        core.handle({ type: 'load', model: 'htdemucs', baseUrls: ['local/'], executionProvider: 'wasm', wasmPath: '' });
        // the load has begun (the model is set); the download is under way
        await new Promise(r => setTimeout(r, 0));
        let time = 0;
        const block = 4096;
        for (let i = 0; i < StemModels.htdemucs.chunkSamples * 2; i += block) {
            core.handle({ type: 'audio', left: new Float32Array(block), right: new Float32Array(block), sampleRate: 44100, time });
            time += block / 44100;
        }
        expect(f.runs.length).toBe(0);
        release();
        await new Promise(r => setTimeout(r, 10));
        expect(posted.some(m => m.type === 'status' && m.state === 'ready')).toBe(true);
        expect(f.runs.length).toBe(1);
    });
});
