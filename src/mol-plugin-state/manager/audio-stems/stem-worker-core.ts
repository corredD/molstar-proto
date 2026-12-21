/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The stem worker's logic, apart from its runtime: keeps the captured audio (resampled to 44.1 kHz) in a stream buffer bounded by
 * the heard delay and runs the model on it oldest first, each run covering up to the window less the event hold-back, and posts the stem
 * energies of that region's frames with the audio-context time of each, and the stem events found in the separated drums and bass
 * (EventHoldBackS behind the window's end: their detector looks that far ahead). `stem-worker.ts` wires it to onnxruntime-web and the
 * worker's messages.
 */

import { LinearResampler, StemSampleRate } from './dsp';
import { EventContextS, EventHoldBackS, StemEventDetector } from './stem-events';
import { StemModelId, StemModels, StemNames, StemRunner, StemRunResult } from './stem-models';
import type { StemModelDownload, StemWorkerEvents, StemWorkerListen, StemWorkerRequest, StemWorkerResponse } from './stem-worker-protocol';

/**
 * a run is counted to deliver this much sooner than its measured compute (a frame stall, a slower run than the last ones):
 * the backlog is bounded by the delay less the compute less this. Measured: without it the stream ran at 0.3-0.7 s past
 * its deadline (headed, HTDemucs, delay 25 s)
 */
const DeliverySlackS = 1;
/** the runs the compute estimate (their median) is taken over: one slow run (a stall) does not make the next drop audio */
const ComputeRuns = 5;

export type StemExecutionProvider = 'webgpu' | 'wasm';

const megabytes = (bytes: number) => Math.round(bytes / 1e6);

/** the loading message once files have landed: the model, how many of its files, and where they came from */
function downloadMessage(label: string, d: StemModelDownload) {
    const files = `${d.files} of ${d.filesTotal} files`;
    return d.cached ? `${label}: ${files} read from this browser's cache`
        : `${label}: ${files} downloaded, ${megabytes(d.bytes)} of ${megabytes(d.bytesTotal)} MB`;
}

export type StemWorkerPorts = {
    post(message: StemWorkerResponse, transfer?: Transferable[]): void,
    /** sets the runtime up for a load; the provider it can run (wasm when WebGPU was asked for and there is no GPU) */
    prepare(wasmPath: string, executionProvider: StemExecutionProvider): StemExecutionProvider,
    /** `onFile`: called as each of the model's files lands (once per file: not again for a refetch of refused bytes) */
    createRunner(id: StemModelId, baseUrl: string, executionProvider: StemExecutionProvider, onFile: (file: { bytes: number, cached: boolean }) => void): Promise<StemRunner>,
    /** milliseconds, for the compute time of a run */
    now(): number,
};

export class StemWorkerCore {
    private runner?: StemRunner;
    private model?: StemModelId;
    private generation = 0;
    private busy = false;
    /**
     * the model run in flight, settled either way: a runner is disposed only after it, since releasing the sessions of
     * a running model breaks onnxruntime's wasm runtime (a model switch mid-run, stem study 2026-11-27)
     */
    private inflight: Promise<void> = Promise.resolve();

    /**
     * The stream buffer: the captured audio at 44.1 kHz in a ring, the newest `ringL.length` samples, bounded by the heard
     * delay and not by the window (a slow run leaves audio waiting, and the runs after it take it oldest first). Samples are
     * counted from the start of the stream since the last reset (`totalSamples`): absolute indexes, zeros before the first
     */
    private ringL = new Float32Array(0);
    private ringR = new Float32Array(0);
    /** the absolute sample the next run's region starts at: the regions tile, each ends where the next starts */
    private done = 0;
    /** the audio delay the listener hears, seconds (0: not told): the backlog a run can still deliver in time is bounded by it */
    private delayS = 0;
    /** the compute time of the last runs, seconds (ComputeRuns of them): the part of the delay a run in flight takes is their (upper) median */
    private readonly computes: number[] = [];
    private computeS = 0;
    /** audio-context time just after the window's last sample */
    private windowEndTime = 0;
    private expectedInputTime = -1;
    private resamplers?: [LinearResampler, LinearResampler];
    private inputSampleRate = 0;
    /** samples written since the window started (its absolute clock: the stem events' frames sit on its hop grid) */
    private totalSamples = 0;
    /** bumped when the window starts again: a run that straddles it posts no events */
    private windowEpoch = 0;
    private events?: StemEventDetector;
    /** the separator's epoch, from the last load or reset: each run posts the one it started under */
    private requestEpoch = 0;
    /** whether any stem is listened to: the runs return the four stems' audio */
    private listening = false;

    // loads run one after another (onnxruntime's WebGPU backend creates one session at a time); a queued load that a
    // newer request replaced is skipped
    private loading = Promise.resolve();
    private latestRequest = 0;

    constructor(private ports: StemWorkerPorts) { }

    handle(msg: StemWorkerRequest) {
        switch (msg.type) {
            case 'load': {
                this.requestEpoch = msg.epoch ?? 0;
                const request = ++this.latestRequest;
                this.loading = this.loading.then(() => request === this.latestRequest
                    ? this.load(msg.model, msg.baseUrls, msg.executionProvider, msg.wasmPath)
                    : void 0);
                break;
            }
            case 'unload':
                this.latestRequest++;
                this.generation++;
                this.model = undefined;
                this.events = undefined;
                this.resetWindow();
                if (this.runner) {
                    const old = this.runner;
                    this.runner = undefined;
                    void this.inflight.then(() => old.dispose());
                }
                break;
            case 'reset':
                this.requestEpoch = msg.epoch ?? 0;
                this.resetWindow();
                break;
            case 'listen':
                this.listening = msg.on;
                break;
            case 'delay':
                this.delayS = msg.seconds;
                this.resetWindow();
                break;
            case 'audio': {
                if (!this.model) return;
                if (msg.sampleRate !== this.inputSampleRate || !this.resamplers) {
                    this.inputSampleRate = msg.sampleRate;
                    const ratio = msg.sampleRate / StemSampleRate;
                    this.resamplers = [new LinearResampler(ratio), new LinearResampler(ratio)];
                }
                // a gap (a suspended context, a seek) starts the window again
                if (this.expectedInputTime >= 0 && Math.abs(msg.time - this.expectedInputTime) > 0.25) this.resetWindow();
                this.expectedInputTime = msg.time + msg.left.length / msg.sampleRate;
                this.append(this.resamplers[0].process(msg.left), this.resamplers[1].process(msg.right));
                this.windowEndTime = this.expectedInputTime;
                void this.maybeRun();
                break;
            }
        }
    }

    /** the backlog the stream may hold, samples: the delay less the run that has to deliver it, the slack and the hold-back, at least a chunk */
    private backlogLimit(info: typeof StemModels[StemModelId]) {
        const H = Math.round(EventHoldBackS * StemSampleRate);
        if (this.delayS <= 0) return info.windowSamples - H;
        return Math.max(info.chunkSamples, Math.round((this.delayS - this.computeS - DeliverySlackS) * StemSampleRate) - H);
    }

    private resetWindow() {
        const info = this.model ? StemModels[this.model] : undefined;
        const H = Math.round(EventHoldBackS * StemSampleRate);
        const cap = info ? info.windowSamples + H + Math.round(EventContextS * StemSampleRate) + 2 * 4096
            + (this.delayS > 0 ? Math.max(info.chunkSamples, Math.round(this.delayS * StemSampleRate)) : info.windowSamples) : 0;
        if (this.ringL.length !== cap) {
            this.ringL = new Float32Array(cap);
            this.ringR = new Float32Array(cap);
        }
        this.done = -H;
        this.expectedInputTime = -1;
        this.resamplers?.forEach(r => r.reset());
        this.totalSamples = 0;
        this.windowEpoch++;
        this.events?.reset();
    }

    private append(l: Float32Array, r: Float32Array) {
        const cap = this.ringL.length;
        if (cap === 0) return;
        // longer than the ring (never: a tap block is 4096 samples): its newest part
        const k = Math.min(l.length, cap), skip = l.length - k;
        let at = (this.totalSamples + skip) % cap;
        for (let i = 0; i < k;) {
            const n = Math.min(k - i, cap - at);
            this.ringL.set(l.subarray(skip + i, skip + i + n), at);
            this.ringR.set(r.subarray(skip + i, skip + i + n), at);
            i += n;
            at = (at + n) % cap;
        }
        this.totalSamples += l.length;
    }

    /** the stream's samples [from, from + out.length) into `out`: zeros where there are none (before the stream, or past the ring) */
    private readWindow(from: number, outL: Float32Array, outR: Float32Array) {
        const cap = this.ringL.length, end = from + outL.length;
        const first = Math.max(from, 0, this.totalSamples - cap);
        outL.fill(0, 0, Math.max(0, first - from));
        outR.fill(0, 0, Math.max(0, first - from));
        for (let a = first; a < end;) {
            const at = a % cap, n = Math.min(end - a, cap - at);
            outL.set(this.ringL.subarray(at, at + n), a - from);
            outR.set(this.ringR.subarray(at, at + n), a - from);
            a += n;
        }
    }

    private async load(id: StemModelId, baseUrls: string[], executionProvider: StemExecutionProvider, wasmPath: string) {
        const gen = ++this.generation;
        if (this.runner) {
            const old = this.runner;
            this.runner = undefined;
            await this.inflight;
            await old.dispose();
        }
        this.model = id;
        // another model's runs say nothing of this one's compute
        this.computes.length = 0;
        this.computeS = 0;
        if (this.events?.windowSamples !== StemModels[id].windowSamples) this.events = new StemEventDetector(StemModels[id].windowSamples);
        this.resetWindow();
        const ep = this.ports.prepare(wasmPath, executionProvider);
        let lastError: unknown;
        const info = StemModels[id];
        for (const baseUrl of baseUrls) {
            // where the bytes come from is known once the first file lands: until then the model alone
            this.ports.post({ type: 'status', state: 'loading', model: id, message: `Loading ${info.label}` });
            // each base URL counts from 0: a failed one leaves no progress behind
            const download: StemModelDownload = { files: 0, filesTotal: info.files.length, bytes: 0, bytesTotal: info.downloadBytes, cached: true };
            const onFile = (file: { bytes: number, cached: boolean }) => {
                if (gen !== this.generation) return;
                download.files++;
                download.bytes += file.bytes;
                download.cached = download.cached && file.cached;
                this.ports.post({ type: 'status', state: 'loading', model: id, message: downloadMessage(info.label, download), download: { ...download } });
            };
            try {
                const r = await this.ports.createRunner(id, baseUrl, ep, onFile);
                if (gen !== this.generation) {
                    await r.dispose();
                    return;
                }
                this.runner = r;
                this.ports.post({ type: 'status', state: 'ready', model: id, message: `${StemModels[id].label} on ${ep}`, executionProvider: ep });
                // the audio gathered during the download (and a paused song sends no more): its first run starts now
                void this.maybeRun();
                return;
            } catch (e) {
                lastError = e;
            }
        }
        if (gen === this.generation) this.ports.post({ type: 'status', state: 'error', model: id, message: `${lastError}` });
    }

    /** the four stems' audio over [from, to) of the window, copied (the runner's buffers are reused), or nothing if the runner gave less */
    private listenChunk(audio: StemRunResult['audio'], from: number, to: number, time: number): StemWorkerListen | undefined {
        if (!audio?.drums || !audio.bass || !audio.other || !audio.vocals || to <= from) return undefined;
        // copied (the runner's buffers are reused), and finite: an fp16 model can emit NaN or Infinity, which would be a click
        // at full scale while the mix is muted
        const copy = (a: Float32Array) => {
            const out = a.slice(from, to);
            for (let i = 0; i < out.length; i++) if (!Number.isFinite(out[i])) out[i] = 0;
            return out;
        };
        return { time, samples: { drums: copy(audio.drums), bass: copy(audio.bass), other: copy(audio.other), vocals: copy(audio.vocals) } };
    }

    private async maybeRun() {
        if (this.busy || !this.runner || !this.model) return;
        const info = StemModels[this.model];
        const sr = StemSampleRate, W = info.windowSamples;
        // the events of the peaks in [done, done + len) look EventHoldBackS ahead: the samples that wait are those before
        // the newest hold-back
        const holdBack = Math.round(EventHoldBackS * sr);
        let backlog = this.totalSamples - holdBack - this.done;
        if (backlog < info.chunkSamples) return;
        this.busy = true;
        const gen = this.generation;
        const model = this.model;
        // the audio that could not be delivered in time (the delay less a run's compute) is dropped, oldest first: no events
        // there, and the run reports it
        const limit = this.backlogLimit(info);
        const lost = Math.max(0, backlog - limit);
        this.done += lost;
        backlog -= lost;
        const lostSamples = lost;
        // the region: at most the window less the hold-back; the window starts a context before it where the backlog leaves
        // room (the events' detector warms up on it), as late as the newest audio allows
        const len = Math.min(backlog, W - holdBack);
        const ctx = Math.max(0, Math.min(Math.round(EventContextS * sr), W - holdBack - len));
        const rs = this.done, re = rs + len;
        const total = this.totalSamples, endTime = this.windowEndTime;
        const windowEnd = Math.min(rs - ctx + W, total), ws = windowEnd - W;
        this.done = re;
        const epoch = this.windowEpoch, requestEpoch = this.requestEpoch;
        const consumed = len;
        const eventsFrom = rs - ws, eventsTo = re - ws;
        // the audio-context time of an absolute sample
        const timeOf = (abs: number) => endTime - (total - abs) / sr;
        const lostMs = lostSamples / sr * 1000;
        const audioFrom = Math.max(0, eventsFrom - Math.round(EventContextS * sr));
        const l = new Float32Array(W), r = new Float32Array(W);
        this.readWindow(ws, l, r);
        const listening = this.listening;
        // another run is already waiting after this one: no pauses for the renderer, catch up
        const hurry = this.totalSamples - holdBack - this.done >= info.chunkSamples;
        const t0 = this.ports.now();
        try {
            const run = this.runner.run(l, r, audioFrom, listening, hurry);
            this.inflight = run.then(() => { }, () => { });
            const result = await run;
            if (gen !== this.generation) return;
            let events: StemWorkerEvents | undefined;
            const audio = result.audio;
            if (audio?.drums && audio.bass && this.events && epoch === this.windowEpoch) {
                const batch = this.events.run(audio.drums, audio.bass, ws, eventsFrom, eventsTo, audioFrom);
                const times = new Float64Array(batch.count);
                for (let i = 0; i < batch.count; i++) times[i] = timeOf(batch.at[i]);
                events = {
                    from: timeOf(rs),
                    until: timeOf(re),
                    times, dbfs: batch.dbfs.slice(0, batch.count), kinds: batch.kinds.slice(0, batch.count),
                };
            }
            const listen = listening && epoch === this.windowEpoch ? this.listenChunk(audio, eventsFrom, eventsTo, timeOf(rs)) : undefined;
            // the levels' frames are the events' region's, EventHoldBackS later (they reach the window's end)
            const from = eventsFrom + holdBack, to = eventsTo + holdBack;
            const keep: number[] = [];
            for (let i = 0; i < result.centers.length; i++) {
                const c = result.centers[i];
                if (c >= from && c < to) keep.push(i);
            }
            const times = new Float64Array(keep.length);
            const energies = {} as Record<typeof StemNames[number], Float32Array>;
            for (const s of StemNames) energies[s] = new Float32Array(keep.length);
            keep.forEach((i, j) => {
                times[j] = timeOf(ws + result.centers[i]);
                for (const s of StemNames) energies[s][j] = result.energies[s][i];
            });
            const computeMs = this.ports.now() - t0;
            this.computes.push(computeMs / 1000);
            if (this.computes.length > ComputeRuns) this.computes.shift();
            this.computeS = [...this.computes].sort((a, b) => a - b)[this.computes.length >> 1];
            // how late the run came: its region's start was due (heard) `delay` after it entered, and the newest audio is now
            const lateMs = this.delayS > 0 ? Math.max(0, (this.windowEndTime - (timeOf(rs) + this.delayS)) * 1000) : 0;
            const transfer: Transferable[] = [times.buffer, ...StemNames.map(s => energies[s].buffer)];
            if (events) transfer.push(events.times.buffer, events.dbfs.buffer, events.kinds.buffer);
            if (listen) transfer.push(...StemNames.map(s => listen.samples[s].buffer));
            this.ports.post({ type: 'stems', model, times, energies, computeMs, audioMs: consumed / sr * 1000, epoch: requestEpoch, events, lostMs, lateMs, listen }, transfer);
        } catch (e) {
            // a run cancelled by a newer load or Off says nothing; an error is its own model's, never the next one's
            if (gen === this.generation) this.ports.post({ type: 'status', state: 'error', model, message: `${e}` });
        } finally {
            this.busy = false;
        }
        // audio may have piled up while the model ran
        void this.maybeRun();
    }
}
