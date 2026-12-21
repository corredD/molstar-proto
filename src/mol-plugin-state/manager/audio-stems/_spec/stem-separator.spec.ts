/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { StemEventValues } from '../../audio-routing';
import { StemRetryDelaysMs, StemSeparator } from '../stem-separator';

const Names = ['drums', 'bass', 'other', 'vocals'];

describe('stem separator', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
        it(`keeps its levels finite after one worker energy of ${bad}`, () => {
            // the constructor only stores its arguments: no audio context needed
            const sep: any = new StemSeparator({} as any, {} as any, {} as any, () => { });
            sep.model = 'htdemucs';
            const post = (times: number[], e: (s: string, i: number) => number) => sep.onWorkerMessage({
                type: 'stems', model: 'htdemucs', times: Float64Array.from(times), computeMs: 1, audioMs: 1, epoch: sep.epoch,
                energies: Object.fromEntries(Names.map(s => [s, Float32Array.from(times.map((_, i) => e(s, i)))])),
            });
            post([0, 0.1, 0.2], (s, i) => s === 'bass' && i === 1 ? bad : 0.01);
            post([0.3, 0.4, 0.5, 0.6, 0.7], () => 0.01);
            for (const t of [0.05, 0.35, 0.65]) {
                for (const v of Object.values(sep.sample(t, 16, 20, 180) as Record<string, number>)) expect(Number.isFinite(v)).toBe(true);
            }
            // after the bad frame left the interpolation, the quiet stems are not stuck at 0
            const levels = sep.sample(0.65, 16, 20, 180) as Record<string, number>;
            expect(levels.drums).toBeGreaterThan(0);
        });
    }

    describe('setModel edges', () => {
        const saved: any = {};
        let workers: { messages: any[] }[];
        let taps: { messages: any[] }[];

        beforeEach(() => {
            workers = [];
            taps = [];
            for (const k of ['Worker', 'AudioWorkletNode', 'Blob']) saved[k] = (globalThis as any)[k];
            saved.createObjectURL = URL.createObjectURL;
            saved.revokeObjectURL = URL.revokeObjectURL;
            (globalThis as any).Worker = class {
                messages: any[] = [];
                constructor() { workers.push(this); }
                postMessage(m: any) { this.messages.push(m); }
                terminated = false;
                terminate() { this.terminated = true; }
                onerror: any = null;
            };
            (globalThis as any).AudioWorkletNode = class {
                messages: any[] = [];
                port = { onmessage: null as any, postMessage: (m: any) => this.messages.push(m) };
                constructor() { taps.push(this); }
                connect() { }
            };
            (globalThis as any).Blob = class { };
            URL.createObjectURL = () => 'blob:fake';
            URL.revokeObjectURL = () => { };
        });
        afterEach(() => {
            for (const k of ['Worker', 'AudioWorkletNode', 'Blob']) (globalThis as any)[k] = saved[k];
            URL.createObjectURL = saved.createObjectURL;
            URL.revokeObjectURL = saved.revokeObjectURL;
        });

        function make(retryDelaysMs: number[] = []) {
            const modules: { resolve: () => void, reject: (e: any) => void }[] = [];
            const context: any = {
                audioWorklet: { addModule: () => new Promise<void>((resolve, reject) => modules.push({ resolve, reject })) },
                createGain: () => ({ gain: { value: 1 }, connect() { } }),
                destination: {},
            };
            const source: any = { connect() { } };
            const statuses: string[] = [];
            const sep = new StemSeparator(context, source, { workerUrl: 'w.js', wasmPath: '', localBaseUrls: [], retryDelaysMs }, s => statuses.push(s.state));
            return { sep, modules, statuses };
        }
        const types = () => workers[0].messages.map(m => m.type);
        const flush = () => new Promise(r => setTimeout(r, 0));

        it('Off while the tap loads: no load after the unload, the tap stays off', async () => {
            const { sep, modules } = make();
            const p1 = sep.setModel('htdemucs', 'wasm');
            await flush();
            await sep.setModel(undefined, 'wasm');
            modules[0].resolve();
            await p1;
            expect(types()).toEqual(['unload']);
            expect(taps.every(t => !t.messages.some(m => m.on === true))).toBe(true);
        });

        it('another provider while the tap loads: only the last request loads', async () => {
            const { sep, modules } = make();
            const p1 = sep.setModel('htdemucs', 'webgpu');
            await flush();
            const p2 = sep.setModel('htdemucs', 'wasm');
            modules[0].resolve();
            await Promise.all([p1, p2]);
            const loads = workers[0].messages.filter(m => m.type === 'load');
            expect(loads.map(m => m.executionProvider)).toEqual(['wasm']);
        });

        it('null control: Off after the load completed still unloads and turns the tap off', async () => {
            const { sep, modules } = make();
            const p = sep.setModel('htdemucs', 'wasm');
            await flush();
            modules[0].resolve();
            await p;
            expect(types()).toEqual(['load']);
            expect(taps[0].messages).toEqual([{ on: true }]);
            await sep.setModel(undefined, 'wasm');
            expect(types()).toEqual(['load', 'unload']);
            expect(taps[0].messages).toEqual([{ on: true }, { on: false }]);
        });

        it('listening: the flag follows each load, and goes to the worker as it changes', async () => {
            const { sep, modules } = make();
            sep.setListening(true);
            const p = sep.setModel('htdemucs', 'wasm');
            await flush();
            modules[0].resolve();
            await p;
            expect(types()).toEqual(['load', 'listen']);
            expect(workers[0].messages[1].on).toBe(true);
            sep.setListening(true);
            sep.setListening(false);
            expect(types()).toEqual(['load', 'listen', 'listen']);
            expect(workers[0].messages[2].on).toBe(false);
        });

        it('the audio delay goes to the worker as it changes, and after each load', async () => {
            const { sep, modules } = make();
            sep.setDelay(25);
            const p = sep.setModel('htdemucs', 'wasm');
            await flush();
            modules[0].resolve();
            await p;
            expect(types()).toEqual(['load', 'delay']);
            expect(workers[0].messages[1].seconds).toBe(25);
            sep.setDelay(25);
            sep.setDelay(12);
            expect(types()).toEqual(['load', 'delay', 'delay']);
            expect(workers[0].messages[2].seconds).toBe(12);
        });

        it('a failed tap setup retries when the model is picked again after Off', async () => {
            const { sep, modules, statuses } = make();
            const p1 = sep.setModel('htdemucs', 'wasm');
            await flush();
            modules[0].reject(new Error('no worklet'));
            await p1;
            expect(sep.currentStatus.state).toBe('error');
            await sep.setModel(undefined, 'wasm');
            statuses.length = 0;
            const p2 = sep.setModel('htdemucs', 'wasm');
            await flush();
            expect(modules.length).toBe(2);
            // the old code left the status at error: the retry shows as loading
            expect(sep.currentStatus.state).toBe('loading');
            modules[1].resolve();
            await p2;
            expect(types()).toEqual(['unload', 'load']);
        });

        it('retry after a failure loads the same model again on a fresh worker (Ludo, 2026-12-01: the Failed badge retries)', async () => {
            const { sep, modules } = make();
            const p1 = sep.setModel('htdemucs', 'webgpu');
            await flush();
            modules[0].reject(new Error('no worklet'));
            await p1;
            expect(sep.currentStatus.state).toBe('error');
            (workers[0] as any).terminate = () => { (workers[0] as any).terminated = true; };
            const p2 = sep.retry();
            await flush();
            expect(sep.currentStatus.state).toBe('loading');
            modules[1].resolve();
            await p2;
            expect((workers[0] as any).terminated).toBe(true);
            expect(workers.length).toBe(2);
            expect(workers[1].messages.map(m => [m.type, m.model, m.executionProvider])).toEqual([['load', 'htdemucs', 'webgpu']]);
        });

        it('retry does nothing unless the model failed', async () => {
            const { sep, modules } = make();
            await sep.retry();
            expect(workers.length).toBe(0);
            const p1 = sep.setModel('htdemucs', 'wasm');
            await flush();
            modules[0].resolve();
            await p1;
            await sep.retry();
            expect(workers.length).toBe(1);
            expect(types()).toEqual(['load']);
        });

        it('request, Off, then the tap fails: the final status is off and no error is emitted', async () => {
            const { sep, modules, statuses } = make();
            const p1 = sep.setModel('htdemucs', 'wasm');
            await flush();
            await sep.setModel(undefined, 'wasm');
            modules[0].reject(new Error('no worklet'));
            await p1;
            expect(sep.currentStatus.state).toBe('off');
            expect(statuses).not.toContain('error');
        });

        it('the same request, Off, the same request again during the tap load: one load after the last unload, the tap on once', async () => {
            const { sep, modules } = make();
            const p1 = sep.setModel('htdemucs', 'wasm');
            await flush();
            await sep.setModel(undefined, 'wasm');
            const p2 = sep.setModel('htdemucs', 'wasm');
            await flush();
            modules[0].resolve();
            await Promise.all([p1, p2]);
            const t = types();
            expect(t.filter(x => x === 'load').length).toBe(1);
            expect(t.lastIndexOf('load')).toBeGreaterThan(t.lastIndexOf('unload'));
            expect(taps[0].messages.filter(m => m.on === true).length).toBe(1);
        });

        it('the download\'s progress comes into the status, and a new load (a retry) starts without it', async () => {
            const { sep, modules } = make();
            const p1 = sep.setModel('htdemucs', 'wasm');
            await flush();
            modules[0].resolve();
            await p1;
            const download = { files: 3, filesTotal: 22, bytes: 18e6, bytesTotal: 125886563, cached: false };
            (sep as any).onWorkerMessage({ type: 'status', state: 'loading', model: 'htdemucs', message: 'HTDemucs: 3 of 22 files', download });
            expect(sep.currentStatus.download).toEqual(download);
            (sep as any).onWorkerMessage({ type: 'status', state: 'error', model: 'htdemucs', message: 'HTTP 503' });
            expect(sep.currentStatus.download).toBeUndefined();
            (sep as any).onWorkerMessage({ type: 'status', state: 'loading', model: 'htdemucs', download });
            (workers[0] as any).terminate = () => { };
            (sep as any).status.state = 'error';
            const p2 = sep.retry();
            expect(sep.currentStatus.state).toBe('loading');
            expect(sep.currentStatus.download).toBeUndefined();
            modules[1]?.resolve();
            await p2;
            // Off clears it too
            (sep as any).onWorkerMessage({ type: 'status', state: 'loading', model: 'htdemucs', download });
            await sep.setModel(undefined, 'wasm');
            expect(sep.currentStatus.download).toBeUndefined();
        });

        it('the status is emitted only when it changes: the same worker status twice emits once', async () => {
            const emitted: any[] = [];
            const context: any = { audioWorklet: { addModule: async () => { } }, createGain: () => ({ gain: { value: 1 }, connect() { } }), destination: {} };
            const sep = new StemSeparator(context, { connect() { } } as any, { workerUrl: 'w.js', wasmPath: '', localBaseUrls: [] }, s => emitted.push(s));
            await sep.setModel('htdemucs', 'wasm');
            const n = emitted.length;
            const msg = { type: 'status', state: 'loading', model: 'htdemucs', message: 'Loading HTDemucs' };
            (sep as any).onWorkerMessage(msg);
            (sep as any).onWorkerMessage(msg);
            expect(emitted.length - n).toBe(0);
            const download = { files: 1, filesTotal: 22, bytes: 6e6, bytesTotal: 125886563, cached: false };
            (sep as any).onWorkerMessage({ ...msg, download });
            (sep as any).onWorkerMessage({ ...msg, download: { ...download, files: 2, bytes: 12e6 } });
            expect(emitted.length - n).toBe(2);
        });

        describe('the model load retries by itself (Ludo, 2026-12-20: one "Failed to fetch" cost the stems for the visit)', () => {
            const fail = (sep: StemSeparator, message = 'TypeError: Failed to fetch') => (sep as any).onWorkerMessage({ type: 'status', state: 'error', model: 'htdemucs', message });
            const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
            const loads = () => workers.map(w => w.messages.filter(m => m.type === 'load').length);

            async function started(delays = [5, 10]) {
                const h = make(delays);
                const p = h.sep.setModel('htdemucs', 'wasm');
                await flush();
                h.modules[0].resolve();
                await p;
                return h;
            }

            it('a failure before any runner: says it retries (still loading), loads again on a fresh worker after the delay', async () => {
                const { sep, statuses } = await started();
                fail(sep);
                expect(sep.currentStatus.state).toBe('loading');
                expect(sep.currentStatus.message).toMatch(/retrying/);
                expect(sep.currentStatus.message).toMatch(/Failed to fetch/);
                expect(statuses).not.toContain('error');
                expect(workers.length).toBe(1);
                await wait(40);
                expect(workers.length).toBe(2);
                expect(workers[0].terminated).toBe(true);
                expect(loads()).toEqual([1, 1]);
                expect(sep.currentStatus.state).toBe('loading');
            });

            it('twice at most, then the error stays (the Retry badge)', async () => {
                const { sep, statuses } = await started();
                fail(sep);
                await wait(40);
                fail(sep);
                await wait(60);
                expect(workers.length).toBe(3);
                fail(sep);
                expect(sep.currentStatus.state).toBe('error');
                expect(sep.currentStatus.message).not.toMatch(/retrying/);
                await wait(60);
                expect(workers.length).toBe(3);
                expect(statuses.filter(s => s === 'error').length).toBe(1);
            });

            it('a failure after the runner was made (a run failed) is not retried', async () => {
                const { sep } = await started();
                (sep as any).onWorkerMessage({ type: 'status', state: 'ready', model: 'htdemucs', message: 'HTDemucs on wasm' });
                fail(sep, 'run failed');
                expect(sep.currentStatus.state).toBe('error');
                await wait(40);
                expect(workers.length).toBe(1);
            });

            it('a dead worker (onerror) before any runner is retried too', async () => {
                const { sep } = await started();
                workers[0].onerror({ message: 'boom' });
                expect(sep.currentStatus.state).toBe('loading');
                expect(sep.currentStatus.message).toMatch(/retrying/);
                await wait(40);
                expect(workers.length).toBe(2);
            });

            it('Off during the wait: nothing loads', async () => {
                const { sep } = await started();
                fail(sep);
                await sep.setModel(undefined, 'wasm');
                await wait(40);
                expect(workers.length).toBe(1);
                expect(sep.currentStatus.state).toBe('off');
            });

            it('another provider during the wait: the new request loads once, the old retry never fires', async () => {
                const { sep } = await started();
                fail(sep);
                await sep.setModel('htdemucs', 'webgpu');
                await wait(40);
                const all = workers.flatMap(w => w.messages.filter(m => m.type === 'load').map(m => m.executionProvider));
                expect(all).toEqual(['wasm', 'webgpu']);
            });

            it('the Retry button during the wait does nothing (it is loading): one reload, not two', async () => {
                const { sep } = await started();
                fail(sep);
                await sep.retry();
                await wait(40);
                expect(workers.length).toBe(2);
                expect(loads()).toEqual([1, 1]);
            });

            it('one failure counts once: the worker that posted the error and then died (onerror) does not use up the second retry', async () => {
                const { sep } = await started();
                fail(sep);
                workers[0].onerror({ message: 'x' });
                expect(sep.currentStatus.message).toMatch(/1 of 2/);
                await wait(40);
                expect(workers.length).toBe(2);
                fail(sep);
                expect(sep.currentStatus.message).toMatch(/2 of 2/);
                // the second retry's timer must not run into the next test
                await wait(40);
            });

            it('dispose during the wait: nothing loads', async () => {
                const { sep } = await started();
                fail(sep);
                (sep as any).tap = undefined;
                (sep as any).tapSink = undefined;
                sep.dispose();
                await wait(40);
                expect(workers.length).toBe(1);
            });

            it('the Retry button after the retries ran out starts with a fresh count', async () => {
                const { sep } = await started();
                fail(sep);
                await wait(40);
                fail(sep);
                await wait(60);
                fail(sep);
                expect(sep.currentStatus.state).toBe('error');
                const p = sep.retry();
                await flush();
                fail(sep);
                expect(sep.currentStatus.message).toMatch(/retrying/);
                await p;
                await wait(40);
                expect(workers.length).toBe(5);
            });

            it('the default is two retries, about 2 s then 5 s', async () => {
                const sep = new StemSeparator({} as any, {} as any, { workerUrl: 'w.js', wasmPath: '', localBaseUrls: [] }, () => { });
                expect(StemRetryDelaysMs).toEqual([2000, 5000]);
                expect((sep as any).retryDelays).toEqual(StemRetryDelaysMs);
            });
        });

        it('null control: the success path calls addModule once', async () => {
            const { sep, modules } = make();
            const p = sep.setModel('htdemucs', 'wasm');
            await flush();
            modules[0].resolve();
            await p;
            await sep.setModel(undefined, 'wasm');
            const p2 = sep.setModel('htdemucs', 'wasm');
            await p2;
            expect(modules.length).toBe(1);
            expect(taps.length).toBe(1);
        });
    });
});

describe('stem separator: stem events', () => {
    /** a separator with HTDemucs loaded (no worker, no tap: the constructor only stores its arguments) */
    function make() {
        const sep: any = new StemSeparator({} as any, {} as any, {} as any, () => { });
        sep.model = 'htdemucs';
        const post = (from: number, until: number, events: [time: number, dbfs: number, kind: number][], epoch: number = sep.epoch) => sep.onWorkerMessage({
            type: 'stems', model: 'htdemucs', times: new Float64Array(0), computeMs: 1, audioMs: 1, epoch,
            energies: Object.fromEntries(Names.map(s => [s, new Float32Array(0)])),
            events: {
                from, until,
                times: Float64Array.from(events.map(e => e[0])), dbfs: Float32Array.from(events.map(e => e[1])), kinds: Uint8Array.from(events.map(e => e[2])),
            },
        });
        const out: StemEventValues = { kick: 0, snare: 0, bassNote: 0, live: false };
        /** the frames from t0 by dt, each sampled: the kick value of each */
        const run = (t0: number, n: number, dt = 1 / 60) => {
            const kicks: number[] = [];
            for (let i = 0; i < n; i++) {
                sep.sampleEvents(t0 + i * dt, dt * 1000, out);
                kicks.push(out.kick);
            }
            return kicks;
        };
        return { sep: sep as StemSeparator & { model: unknown }, post, out, run };
    }

    it('an event fires on the first sample whose time reaches it, once; one on a boundary fires once', () => {
        const { post, run } = make();
        // 1.005 between two frames; 1.1 exactly on a frame (1 + 6 / 60)
        post(0, 5, [[1.005, -10, 0], [1 + 6 / 60, -10, 0]]);
        const kicks = run(1, 12);
        expect(kicks.map(v => v > 0 ? 1 : 0)).toEqual([0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
    });

    it('a jump back or past 0.25 s fires nothing it skipped; a resume fires no backlog', () => {
        const { sep, post, out, run } = make();
        post(0, 9, [[1.2, -10, 0], [2.5, -10, 0], [4.0, -10, 0]]);
        run(1, 3);
        // a jump past 0.25 s: the kick at 1.2 is skipped, not fired late
        expect(run(1.5, 3).some(v => v > 0)).toBe(false);
        // a jump back: nothing it already passed fires again
        run(1.6, 1);
        expect(run(1.21, 1)[0]).toBe(0);
        // paused across the kick at 2.5 (frames that do not sample), then resumed: no backlog
        run(2.3, 2);
        sep.skipEvents();
        sep.sampleEvents(2.7, 16, out);
        expect(out.kick).toBe(0);
        // the next kick still fires
        expect(run(3.9, 12).some(v => v > 0)).toBe(true);
    });

    it('reset, seek, model change and Off empty the events', async () => {
        for (const clear of [
            (sep: any) => sep.reset(), // a seek resets the separator too
            async (sep: any) => { sep.options = { localBaseUrls: [] }; sep.ensureWorker = () => { }; sep.ensureTap = async () => { }; await sep.setModel('scnet', 'wasm'); },
            async (sep: any) => { await sep.setModel(undefined, 'wasm'); },
        ]) {
            const { sep, post, out } = make();
            (sep as any).setStatus = () => { };
            post(0, 9, [[1.2, -10, 0]]);
            await clear(sep);
            (sep as any).model = 'htdemucs';
            sep.sampleEvents(1.19, 16, out);
            expect(sep.sampleEvents(1.21, 16, out)).toBe(false);
            expect(out.kick).toBe(0);
        }
    });

    it('a run posted before a reset (in transit when it came) is dropped: its events and its coverage', () => {
        const { sep, post, out } = make();
        const before = (sep as any).epoch;
        sep.reset();
        post(0, 5, [[4, -10, 0]], before);
        sep.sampleEvents(3.99, 10, out);
        expect(sep.sampleEvents(4.005, 10, out)).toBe(false);
        expect(out.kick).toBe(0);
        // the reset's own epoch goes to the worker, which echoes it on the runs after it
        post(0, 5, [[4.5, -10, 0]]);
        sep.sampleEvents(4.49, 10, out);
        sep.sampleEvents(4.505, 10, out);
        expect(out.kick).toBeGreaterThan(0);
    });

    it('an event dated past its run\'s end (its peak inside it) stays when the next run starts there', () => {
        const { post, run } = make();
        post(0, 5, [[5.02, -10, 0]]);
        post(5, 7, [[6, -10, 0]]);
        const kicks = run(4.99, 4);
        expect(kicks.some(v => v > 0)).toBe(true);
    });

    it('a frame past the coverage (the model just behind) uses up no event: it fires once the next run is in', () => {
        const { post, out, sep } = make();
        post(5, 10, [[9.995, -10, 0]]);
        const fired: number[] = [];
        sep.sampleEvents(9.99, 16, out); fired.push(out.kick);
        sep.sampleEvents(10.006, 16, out); fired.push(out.kick);
        post(10, 15, []);
        sep.sampleEvents(10.022, 16, out); fired.push(out.kick);
        expect(fired.filter(v => v > 0).length).toBe(1);
    });

    it('events of two runs whose dates cross (the last run\'s dated late, the next one\'s early) both fire, in time order', () => {
        const { post, out, sep } = make();
        post(0, 5, [[5.058, -10, 0]]);
        post(5, 7, [[5.050, -10, 0]]);
        const fired: number[] = [];
        for (const t of [5.045, 5.055, 5.065, 5.075]) { sep.sampleEvents(t, 10, out); fired.push(out.kick > 0 ? 1 : 0); }
        expect(fired).toEqual([0, 1, 1, 0]);
    });

    it('a model that only just keeps up (each run 0.2 s late) never flips live; a real stall flips it once', () => {
        const { post, out, sep } = make();
        let until = 2, flips = 0, wasLive = false;
        post(0, until, []);
        for (let i = 60; i < 30 * 60; i++) {
            const at = i / 60;
            // the next run comes 0.2 s after its predecessor's until is heard, none from 15 to 18 s (a stall)
            if (at >= until + 0.2 && !(at >= 15 && at < 18)) { post(until, until + 2, []); until += 2; }
            const live = sep.sampleEvents(at, 1000 / 60, out);
            if (wasLive && !live) flips++;
            wasLive = live;
        }
        expect(flips).toBe(1);
    });

    it('so does one when the next run starts a few µs early (a 48 kHz context: the resampler\'s rounding)', () => {
        const { post, run } = make();
        post(0, 5, [[5.02, -10, 0]]);
        post(5 - 5e-6, 7, [[6, -10, 0]]);
        expect(run(4.99, 4).some(v => v > 0)).toBe(true);
    });

    it('a hole between two runs (the model fell behind and lost audio) is not live; the grace never carries across it', () => {
        const { post, out, sep } = make();
        post(0, 5, [[1, -10, 0]]);
        // the next run starts 3 s after the last one's end: [5, 8) has no events
        post(8, 13, [[9, -10, 0]]);
        for (const at of [5.2, 6.5, 7.9]) expect(sep.sampleEvents(at, 16, out)).toBe(false);
        for (const at of [4.9, 8.1, 12.9]) expect(sep.sampleEvents(at, 16, out)).toBe(true);
        // the kick before the hole and the one after it fire; nothing fires inside it
        expect(out.kick).toBe(0);
    });

    it('a hole is not live even when the frames reach it before the next run is in (grace, then the run arrives)', () => {
        const { post, out, sep } = make();
        post(0, 5, []);
        // the frames walk past the end with no run: live for the grace, then not
        const lives: boolean[] = [];
        for (let at = 4.9; at < 6; at += 0.1) lives.push(sep.sampleEvents(at, 100, out));
        post(8, 13, []);
        expect(sep.sampleEvents(6.1, 100, out)).toBe(false);
        expect(sep.sampleEvents(7.5, 100, out)).toBe(false);
        expect(sep.sampleEvents(8.2, 100, out)).toBe(true);
        expect(lives[0]).toBe(true);
        expect(lives[lives.length - 1]).toBe(false);
    });

    it('runs that join (a seam, or a few µs early) leave no hole; a hole clears with the timeline', () => {
        const { sep, post, out } = make();
        post(0, 5, []);
        post(5 - 5e-6, 10, []);
        post(10 + 5e-4, 15, []);
        for (const at of [4.99999, 5.0001, 9.9999, 10.0002, 12]) expect(sep.sampleEvents(at, 16, out)).toBe(true);
        post(20, 25, []);
        expect(sep.sampleEvents(17, 16, out)).toBe(false);
        sep.reset();
        post(30, 35, []);
        // the first run since the clear starts the coverage: nothing before it, no stale hole after it
        expect(sep.sampleEvents(32, 16, out)).toBe(true);
    });

    it('the status carries the audio the worker lost, and clears when a run keeps up', () => {
        const statuses: any[] = [];
        const sep: any = new StemSeparator({} as any, {} as any, {} as any, s => statuses.push({ ...s }));
        sep.model = 'htdemucs';
        const post = (lostMs?: number) => sep.onWorkerMessage({
            type: 'stems', model: 'htdemucs', times: new Float64Array(0), computeMs: 1, audioMs: 1, epoch: sep.epoch, lostMs,
            energies: Object.fromEntries(Names.map(s => [s, new Float32Array(0)])),
        });
        post(1200);
        expect(statuses[statuses.length - 1].lostMs).toBe(1200);
        post(0);
        expect(statuses[statuses.length - 1].lostMs).toBe(0);
        post();
        expect(statuses[statuses.length - 1].lostMs).toBe(0);
    });

    it('strength: at the loud level reads 1, 9 dB under reads 0.5, under the floor reads 0', () => {
        const { post, out, sep } = make();
        post(0, 9, [[1, -6, 0], [1.5, -15, 0], [2, -30, 0], [2.5, -50, 2]]);
        const at = (t: number) => { sep.sampleEvents(t - 0.01, 10, out); sep.sampleEvents(t, 10, out); return out; };
        expect(at(1).kick).toBeCloseTo(1, 5);
        // 0.6 dB/s of decay over 0.5 s: the loud level is -6.3
        expect(at(1.5).kick).toBeCloseTo((-15 + 6.3 + 18) / 18, 5);
        expect(at(2).kick).toBe(0);
        // the bass's own loud level: it starts at the floor (-30)
        expect(at(2.5).bassNote).toBe(0);
    });

    it('sampleEvents returns live only within the coverage (a grace past its end), and not without a model', () => {
        const { sep, post, out } = make();
        expect(sep.sampleEvents(0.5, 16, out)).toBe(false);
        post(0, 2, []);
        expect(sep.sampleEvents(1.9, 16, out)).toBe(true);
        expect(out.live).toBe(true);
        // a little past it (a run a little late): still live, so the stand-ins do not flap; past the grace, not
        expect(sep.sampleEvents(2.1, 16, out)).toBe(true);
        expect(sep.sampleEvents(2.6, 16, out)).toBe(false);
        expect(out.live).toBe(false);
        // before the coverage starts: not live (the first run after a clear covers from its from)
        expect(sep.sampleEvents(-0.1, 16, out)).toBe(false);
        (sep as any).model = undefined;
        expect(sep.sampleEvents(1.5, 16, out)).toBe(false);
    });
});

describe('stem separator: listening chunks', () => {
    function make() {
        const player = { chunks: [] as any[], resets: 0, schedule(c: any) { this.chunks.push(c); }, reset() { this.resets++; } };
        const sep: any = new StemSeparator({} as any, {} as any, {} as any, () => { }, player as any);
        sep.model = 'htdemucs';
        const post = (epoch: number, listen?: any) => sep.onWorkerMessage({
            type: 'stems', model: 'htdemucs', times: new Float64Array(0), computeMs: 1, audioMs: 1, epoch, listen,
            energies: Object.fromEntries(Names.map(s => [s, new Float32Array(0)])),
        });
        return { sep, player, post };
    }

    it('hands a chunk of the current epoch to the player, and drops one posted before a reset', () => {
        const { sep, player, post } = make();
        const chunk = { time: 1, samples: {} };
        post(sep.epoch, chunk);
        expect(player.chunks).toEqual([chunk]);
        const old = sep.epoch;
        sep.reset();
        post(old, chunk);
        expect(player.chunks.length).toBe(1);
    });

    it('a reset or a model change stops what the player scheduled', async () => {
        const { sep, player } = make();
        sep.reset();
        expect(player.resets).toBe(1);
        await sep.setModel(undefined, 'wasm');
        expect(player.resets).toBe(2);
    });
});
