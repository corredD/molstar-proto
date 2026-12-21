/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Splits the playing audio into stems (drums, bass, other, vocals) with a separation model in a worker, for the
 * visuals only. The audio is tapped before the delay the listener hears it through; a stem's level at the time being
 * heard is read from the timeline the worker fills, ahead by at least the model's latency. The stem events (kicks,
 * snare/hats, bass notes) the worker finds are kept per kind and fire once, on the first frame that reaches them.
 */

import type { StemEventValues } from '../audio-routing';
import { EventHoldBackS, StemEventKinds } from './stem-events';
import { StemModelId, StemModels, StemName, StemNames } from './stem-models';
import type { StemPlayer } from './stem-player';
import type { StemModelDownload, StemWorkerRequest, StemWorkerResponse } from './stem-worker-protocol';

export type StemLevels = Record<StemName, number>;

export type StemSeparatorStatus = {
    model?: StemModelId,
    state: 'off' | 'loading' | 'warming' | 'running' | 'error',
    message?: string,
    executionProvider?: 'webgpu' | 'wasm',
    /** the last run's compute time over the audio it covered: below 1 keeps up */
    loadFactor?: number,
    /** seconds of audio separated ahead of what is heard (negative: behind) */
    headroom?: number,
    /** seconds of audio the last run left without events (the model fell behind the window): 0 when it kept up */
    lostMs?: number,
    /** how long after its first audio was heard the last run arrived (a run slower than the delay allows): 0 on time */
    lateMs?: number,
    /** while loading: the model's files so far (none before the first lands; cleared by a new load, Off, ready or an error) */
    download?: StemModelDownload,
};

export type StemSeparatorOptions = {
    workerUrl: string,
    wasmPath: string,
    /** base URLs to try, in order, before the model's remote one; each gets `<model id>/` appended */
    localBaseUrls: string[],
    /** the waits before each automatic retry of a load that failed before any runner was made (default `StemRetryDelaysMs`) */
    retryDelaysMs?: number[],
};

/** a load that fails before any runner is made (a hiccup in the fetch) is tried again twice: after about 2 s, then 5 s (Ludo, 2026-12-20) */
export const StemRetryDelaysMs = [2000, 5000];

const TapProcessorSource = `
class StemTap extends AudioWorkletProcessor {
    constructor() {
        super();
        this.size = 4096;
        this.l = new Float32Array(this.size);
        this.r = new Float32Array(this.size);
        this.n = 0;
        this.t0 = 0;
        this.on = false;
        this.port.onmessage = (e) => { this.on = !!e.data.on; this.n = 0; };
    }
    process(inputs) {
        const input = inputs[0];
        if (!this.on || !input || input.length === 0) return true;
        const left = input[0], right = input[1] || input[0];
        if (this.n === 0) this.t0 = currentTime;
        this.l.set(left, this.n);
        this.r.set(right, this.n);
        this.n += left.length;
        if (this.n >= this.size) {
            this.port.postMessage({ left: this.l, right: this.r, time: this.t0, sampleRate }, [this.l.buffer, this.r.buffer]);
            this.l = new Float32Array(this.size);
            this.r = new Float32Array(this.size);
            this.n = 0;
        }
        return true;
    }
}
registerProcessor('molstar-stem-tap', StemTap);
`;

/** How long the timeline is kept, seconds */
const TimelineSeconds = 90;
/** the mix's running peak falls this fast, dB per second */
const PeakDecayDbPerSecond = 0.6;
/**
 * A stem's level: its dB within this range under its reference (its own running peak, never more than
 * ReferenceBelowMixDb under the mix's), squared. An absolute loudness: how much a stem just rose is the routes' Hits
 * mode, not the stem's
 */
const LevelRangeDb = 24;
const ReferenceBelowMixDb = 15;
/** the drums keep their hits: instant attack, a short release, whatever the band smoothing */
const DrumsReleaseMs = 160;

/** each kind's events kept: 90 s at the kicks' minimum gap is 1000 */
const EventCapacity = 2048;
/**
 * An event's value: its dBFS within EventRangeDb under its kind's loud level (the strongest lately, falling
 * PeakDecayDbPerSecond, never under EventLoudFloorDbfs), so the song's hardest kicks read 1 and 9 dB softer 0.5
 */
const EventRangeDb = 18;
const EventLoudFloorDbfs = -30;
/** frames further apart than this (a stall, a jump) fire only the last frame's span: no backlog */
const EventMaxSpanS = 0.25;
/**
 * events stay live this long past their coverage's end: a run a little late (a model that only just keeps up) does not
 * flip the stand-in routes on for a moment each run. The hold-back (events stop that much before the levels) and some
 * slack: the stand-ins come in about when the levels fall behind too
 */
const EventLiveGraceS = EventHoldBackS + 0.15;

/** runs further apart than this leave a hole (seams of a 48 kHz context cross by microseconds) */
const EventHoleEpsS = 1e-3;
/** the holes kept, the oldest dropped: a model that always falls behind makes one per run */
const EventHoleCapacity = 64;

/** one kind's events, a ring in time order */
class EventRing {
    readonly times = new Float64Array(EventCapacity);
    readonly values = new Float32Array(EventCapacity);
    head = 0;
    count = 0;
    loud = EventLoudFloorDbfs;
    lastTime = NaN;

    private index(k: number) {
        return (this.head + k) % EventCapacity;
    }

    timeAt(k: number) {
        return this.times[this.index(k)];
    }

    clear() {
        this.head = this.count = 0;
        this.loud = EventLoudFloorDbfs;
        this.lastTime = NaN;
    }

    /**
     * in time order: the last run's last event can be dated after the next run's first (dated up to 60 ms after its
     * peak, the next up to 40 ms before), so it shifts back past the later ones
     */
    push(time: number, dbfs: number) {
        const dt = Number.isFinite(this.lastTime) ? Math.max(0, time - this.lastTime) : 0;
        this.lastTime = Number.isFinite(this.lastTime) ? Math.max(this.lastTime, time) : time;
        this.loud = Math.max(dbfs, this.loud - PeakDecayDbPerSecond * dt, EventLoudFloorDbfs);
        const value = Math.min(1, Math.max(0, (dbfs - this.loud + EventRangeDb) / EventRangeDb));
        if (this.count === EventCapacity) {
            this.head = this.index(1);
            this.count--;
        }
        let k = this.count++;
        while (k > 0 && this.timeAt(k - 1) > time) {
            const a = this.index(k), b = this.index(k - 1);
            this.times[a] = this.times[b];
            this.values[a] = this.values[b];
            k--;
        }
        const i = this.index(k);
        this.times[i] = time;
        this.values[i] = value;
    }

    /** the strongest value of the events in (from, to] */
    max(from: number, to: number) {
        let lo = 0, hi = this.count;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (this.timeAt(mid) <= from) lo = mid + 1; else hi = mid;
        }
        let v = 0;
        for (let k = lo; k < this.count; k++) {
            const i = this.index(k);
            if (this.times[i] > to) break;
            if (this.values[i] > v) v = this.values[i];
        }
        return v;
    }
}

function applyAttackRelease(previous: number, target: number, dtMs: number, attackMs: number, releaseMs: number) {
    if (dtMs <= 0) return target;
    const tc = target >= previous ? attackMs : releaseMs;
    if (tc <= 0) return target;
    return previous + (target - previous) * (1 - Math.exp(-dtMs / tc));
}

export class StemSeparator {
    private worker?: Worker;
    private tap?: AudioWorkletNode;
    private tapSink?: GainNode;
    private tapLoading?: Promise<void>;
    private model?: StemModelId;
    private request = 0;
    private requestedExecutionProvider?: 'webgpu' | 'wasm';
    private status: StemSeparatorStatus = { state: 'off' };
    private readonly retryDelays: number[];
    /** the automatic retries made for the current load */
    private loadFailures = 0;
    /** whether this load made a runner (a later failure is a run's, not the fetch's: not retried by itself) */
    private runnerMade = false;
    private retryTimer?: ReturnType<typeof setTimeout>;

    // the timeline: frame times (audio-context seconds) and each stem's energy, in time order
    private times: number[] = [];
    private energies: Record<StemName, number[]> = { drums: [], bass: [], other: [], vocals: [] };

    private peaks: Record<StemName, number> = { drums: -120, bass: -120, other: -120, vocals: -120 };
    private mixPeak = -120;
    private levels: StemLevels = { drums: 0, bass: 0, other: 0, vocals: 0 };
    private lastSampleTime = -1;

    /** the stem events, by StemEventKinds */
    private eventRings = StemEventKinds.map(() => new EventRing());
    /** the time the worker's events cover from (the first run's from since the last clear; NaN: none yet) and up to */
    private eventsFrom = NaN;
    private eventsUntil = -Infinity;
    /** the stretches no run covered (the worker lost the audio), [from, to) in time order */
    private readonly holeFrom = new Float64Array(EventHoleCapacity);
    private readonly holeTo = new Float64Array(EventHoleCapacity);
    private holeCount = 0;
    /** the time the events were last read up to (NaN: start again from the next frame's span) */
    private eventsReadUntil = NaN;
    /** the clock time of the last read, before its shift (NaN: none) */
    private eventsReadAt = NaN;
    /** whether events were live on the last read (live holds through EventLiveGraceS past the coverage) */
    private eventsLive = false;
    /** bumped at each clear (a reset, a model change, Off) and sent with load and reset: a run posted before is dropped */
    private epoch = 0;

    /** whether any stem is listened to: the worker returns the stems' audio (sent again after each load) */
    private listening = false;
    /** the audio delay the listener hears, seconds (0: none): the worker's stream buffer is bounded by it (sent again after each load) */
    private delayS = 0;

    /** `player`: plays the stems the worker returns while listening; reset with the timeline */
    constructor(private context: AudioContext, private source: AudioNode, private options: StemSeparatorOptions, private onStatus: (s: StemSeparatorStatus) => void, private player?: Pick<StemPlayer, 'schedule' | 'reset'>) {
        this.retryDelays = options.retryDelaysMs ?? StemRetryDelaysMs;
    }

    get currentStatus() {
        return this.status;
    }

    /** the status's one write path: emitted only when a field changes */
    private setStatus(status: Partial<StemSeparatorStatus>) {
        if ((Object.keys(status) as (keyof StemSeparatorStatus)[]).every(k => status[k] === this.status[k])) return;
        this.status = { ...this.status, ...status };
        this.onStatus(this.status);
    }

    private post(message: StemWorkerRequest, transfer?: Transferable[]) {
        this.worker?.postMessage(message, transfer ?? []);
    }

    private ensureWorker() {
        if (this.worker) return this.worker;
        const worker = new Worker(this.options.workerUrl, { type: 'module' });
        worker.onmessage = (e: MessageEvent<StemWorkerResponse>) => this.onWorkerMessage(e.data);
        worker.onerror = (e) => { if (this.worker === worker) this.fail(`Stem worker failed: ${e.message}`); };
        this.worker = worker;
        return worker;
    }

    private async ensureTap() {
        if (this.tap) return;
        if (!this.tapLoading) {
            this.tapLoading = (async () => {
                const url = URL.createObjectURL(new Blob([TapProcessorSource], { type: 'text/javascript' }));
                try {
                    await this.context.audioWorklet.addModule(url);
                } finally {
                    URL.revokeObjectURL(url);
                }
                const tap = new AudioWorkletNode(this.context, 'molstar-stem-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
                tap.port.onmessage = (e: MessageEvent<{ left: Float32Array, right: Float32Array, time: number, sampleRate: number }>) => {
                    const { left, right, time, sampleRate } = e.data;
                    this.post({ type: 'audio', left, right, time, sampleRate }, [left.buffer, right.buffer]);
                };
                // pulled by the graph through a silent sink
                const sink = this.context.createGain();
                sink.gain.value = 0;
                this.source.connect(tap);
                tap.connect(sink);
                sink.connect(this.context.destination);
                this.tap = tap;
                this.tapSink = sink;
            })();
            // a failed setup must not stay: picking the model again after Off retries it
            this.tapLoading.catch(() => { this.tapLoading = undefined; });
        }
        await this.tapLoading;
    }

    /**
     * The model that failed, loaded again on a fresh worker with the same provider (the app's Failed badge); nothing
     * unless the last load failed
     */
    async retry() {
        if (this.status.state !== 'error') return;
        await this.reload(0);
    }

    /** the current model loaded again on a fresh worker (a worker that failed may be dead), `failures` automatic retries already made */
    private async reload(failures: number) {
        const id = this.model, executionProvider = this.requestedExecutionProvider;
        if (!id || !executionProvider) return;
        this.worker?.terminate();
        this.worker = undefined;
        this.model = undefined;
        await this.setModel(id, executionProvider, failures);
    }

    /**
     * A load failed (the worker's error before any runner, or the worker itself): tried again after a short wait, up to
     * `retryDelays.length` times, the status staying `loading` and saying so; then (or after a runner was made: a run's
     * failure) `error`, and the app's Retry badge. The wait is one timer, cleared by any new request, so a retry never runs twice
     */
    private fail(message: string) {
        const id = this.model;
        if (id && !this.runnerMade && this.loadFailures < this.retryDelays.length) {
            const delay = this.retryDelays[this.loadFailures], n = ++this.loadFailures, request = this.request;
            this.setStatus({ state: 'loading', message: `${StemModels[id].label} failed to load (${message}): retrying in ${Math.max(1, Math.round(delay / 1000))} s (${n} of ${this.retryDelays.length})`, download: undefined });
            // the failed worker is let go now: its own error that follows (a dead worker) is not a second failure
            this.worker?.terminate();
            this.worker = undefined;
            clearTimeout(this.retryTimer);
            this.retryTimer = setTimeout(() => {
                this.retryTimer = undefined;
                if (request === this.request) void this.reload(n);
            }, delay);
            return;
        }
        this.setStatus({ state: 'error', message, download: undefined });
    }

    async setModel(id: StemModelId | undefined, executionProvider: 'webgpu' | 'wasm', failures = 0) {
        // the same request again (any params change calls this): no reload, and no retry of a failed one either; picking
        // the model again after Off retries it
        if (id === this.model && executionProvider === this.requestedExecutionProvider) return;
        const request = ++this.request;
        clearTimeout(this.retryTimer);
        this.retryTimer = undefined;
        this.loadFailures = failures;
        this.runnerMade = false;
        this.model = id;
        this.requestedExecutionProvider = executionProvider;
        this.clearTimeline();
        if (!id) {
            this.tap?.port.postMessage({ on: false });
            this.post({ type: 'unload' });
            this.setStatus({ model: undefined, state: 'off', message: undefined, loadFactor: undefined, headroom: undefined, download: undefined });
            return;
        }
        this.setStatus({ model: id, state: 'loading', message: `Loading ${StemModels[id].label}`, loadFactor: undefined, headroom: undefined, download: undefined });
        try {
            this.ensureWorker();
            await this.ensureTap();
        } catch (e) {
            // a newer request owns the status
            if (request === this.request) this.setStatus({ state: 'error', message: `${e}` });
            return;
        }
        // a newer request (Off, another model or provider, or this one again) came while the tap loaded: it owns the worker and the tap
        if (request !== this.request) return;
        const baseUrls = [...this.options.localBaseUrls.map(u => `${u}${id}/`), StemModels[id].remoteBaseUrl];
        this.post({ type: 'load', model: id, baseUrls, executionProvider, wasmPath: this.options.wasmPath, epoch: this.epoch });
        if (this.listening) this.post({ type: 'listen', on: true });
        if (this.delayS > 0) this.post({ type: 'delay', seconds: this.delayS });
        this.tap?.port.postMessage({ on: true });
    }

    /** whether any stem is listened to: the worker returns the four stems' audio with each run (nothing extra while off) */
    setListening(on: boolean) {
        if (on === this.listening) return;
        this.listening = on;
        this.post({ type: 'listen', on });
    }

    /**
     * the audio delay the listener hears: the audio the worker keeps waiting for a run (the stream buffer) is bounded by it.
     * The worker starts its window again: call `reset` with it when the delay changes
     */
    setDelay(seconds: number) {
        if (seconds === this.delayS) return;
        this.delayS = seconds;
        this.post({ type: 'delay', seconds });
    }

    /** forget the separated audio (a new source, a seek) */
    reset() {
        this.clearTimeline();
        this.post({ type: 'reset', epoch: this.epoch });
    }

    private clearTimeline() {
        this.times = [];
        for (const s of StemNames) this.energies[s] = [];
        this.lastSampleTime = -1;
        for (const s of StemNames) {
            this.peaks[s] = -120;
            this.levels[s] = 0;
        }
        this.mixPeak = -120;
        for (const ring of this.eventRings) ring.clear();
        this.eventsFrom = NaN;
        this.eventsUntil = -Infinity;
        this.holeCount = 0;
        this.eventsReadUntil = NaN;
        this.eventsReadAt = NaN;
        this.eventsLive = false;
        this.player?.reset();
        this.epoch++;
    }

    private onWorkerMessage(msg: StemWorkerResponse) {
        if (msg.model !== this.model) return;
        if (msg.type === 'status') {
            if (msg.state === 'ready') {
                this.runnerMade = true;
                this.setStatus({ state: 'warming', message: msg.message, executionProvider: msg.executionProvider, download: undefined });
            } else if (msg.state === 'error') this.fail(msg.message ?? 'unknown error');
            else this.setStatus({ state: msg.state, message: msg.message, download: msg.download });
            return;
        }
        // a run posted before the last reset or model change (in transit when it came): its audio was flushed
        if (msg.epoch !== this.epoch) return;
        if (msg.listen) this.player?.schedule(msg.listen);
        // frames may overlap the timeline's end when a run covered more than one chunk: keep the newer
        const first = msg.times.length ? msg.times[0] : Infinity;
        while (this.times.length && this.times[this.times.length - 1] >= first) {
            this.times.pop();
            for (const s of StemNames) this.energies[s].pop();
        }
        for (let i = 0; i < msg.times.length; i++) {
            this.times.push(msg.times[i]);
            for (const s of StemNames) {
                // a model can emit NaN or Infinity (fp16 on WebGPU): it would stay in the running peaks for good
                const e = msg.energies[s][i];
                this.energies[s].push(Number.isFinite(e) && e > 0 ? e : 0);
            }
        }
        const oldest = (msg.times[msg.times.length - 1] ?? 0) - TimelineSeconds;
        let drop = 0;
        while (drop < this.times.length && this.times[drop] < oldest) drop++;
        if (drop > 0) {
            this.times.splice(0, drop);
            for (const s of StemNames) this.energies[s].splice(0, drop);
        }
        const events = msg.events;
        if (events) {
            // nothing is dropped: the runs' regions tile (in samples; their context times may cross by a resampled
            // sample at 48 kHz), and an event of the last run may be dated past its until (up to 60 ms after its peak)
            for (let i = 0; i < events.times.length; i++) {
                const ring = this.eventRings[events.kinds[i]];
                const t = events.times[i], db = events.dbfs[i];
                if (ring && Number.isFinite(t) && Number.isFinite(db)) ring.push(t, db);
            }
            if (Number.isNaN(this.eventsFrom)) this.eventsFrom = events.from;
            else if (events.from > this.eventsUntil + EventHoleEpsS) this.addHole(this.eventsUntil, events.from);
            this.eventsUntil = events.until;
        }
        this.setStatus({
            state: 'running',
            lostMs: msg.lostMs ?? 0,
            lateMs: msg.lateMs ?? 0,
            loadFactor: msg.audioMs > 0 ? msg.computeMs / msg.audioMs : undefined,
        });
    }

    private addHole(from: number, to: number) {
        if (this.holeCount === EventHoleCapacity) {
            this.holeFrom.copyWithin(0, 1);
            this.holeTo.copyWithin(0, 1);
            this.holeCount--;
        }
        this.holeFrom[this.holeCount] = from;
        this.holeTo[this.holeCount++] = to;
    }

    private inHole(at: number) {
        for (let k = this.holeCount - 1; k >= 0; k--) {
            if (at >= this.holeTo[k]) return false;
            if (at >= this.holeFrom[k]) return true;
        }
        return false;
    }

    /** the latest time the timeline reaches */
    get coveredUntil() {
        return this.times.length ? this.times[this.times.length - 1] : -Infinity;
    }

    /**
     * Each stem's level (0-1) at audio-context time `time`, smoothed; undefined where the timeline does not reach it
     * (still loading, or the model falling behind)
     */
    sample(time: number, dtMs: number, attackMs: number, releaseMs: number): StemLevels | undefined {
        const n = this.times.length;
        if (!this.model || n < 2 || time < this.times[0] || time > this.times[n - 1]) {
            if (this.model && n > 0) this.status.headroom = this.times[n - 1] - time;
            return undefined;
        }
        // the events stop EventHoldBackS before the levels: the earlier of the two
        this.status.headroom = Math.min(this.times[n - 1], Number.isFinite(this.eventsUntil) ? this.eventsUntil : Infinity) - time;
        // binary search for the frame at or before `time`
        let lo = 0, hi = n - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (this.times[mid] <= time) lo = mid; else hi = mid;
        }
        const t = (time - this.times[lo]) / Math.max(1e-6, this.times[hi] - this.times[lo]);
        const dtSec = this.lastSampleTime >= 0 ? Math.max(0, time - this.lastSampleTime) : 0;
        this.lastSampleTime = time;

        const db: Record<StemName, number> = { drums: 0, bass: 0, other: 0, vocals: 0 };
        let mix = 0;
        for (const s of StemNames) {
            const e = this.energies[s][lo] * (1 - t) + this.energies[s][hi] * t;
            mix += e;
            db[s] = 10 * Math.log10(e + 1e-12);
        }
        const mixDb = 10 * Math.log10(mix + 1e-12);
        this.mixPeak = Math.max(mixDb, this.mixPeak - PeakDecayDbPerSecond * dtSec);
        for (const s of StemNames) {
            this.peaks[s] = Math.max(db[s], this.peaks[s] - PeakDecayDbPerSecond * dtSec);
            const reference = Math.max(this.peaks[s], this.mixPeak - ReferenceBelowMixDb);
            const linear = Math.min(1, Math.max(0, (db[s] - (reference - LevelRangeDb)) / LevelRangeDb));
            const target = linear * linear;
            this.levels[s] = s === 'drums'
                ? applyAttackRelease(this.levels[s], target, dtMs, 0, DrumsReleaseMs)
                : applyAttackRelease(this.levels[s], target, dtMs, attackMs, releaseMs);
        }
        return { ...this.levels };
    }

    /**
     * The events heard over the span from the last call to `at` (audio-context time), into `out`: each kind's strongest
     * (0-1), 0 for a kind with none. The span starts again (the last `dtMs`) after `skipEvents`, a jump back or a gap
     * over EventMaxSpanS, so a late frame fires nothing it skipped. Returns whether events are live: a model, and `at`
     * within what its runs covered (EventLiveGraceS past its end once live, never across a hole the worker lost audio
     * in). Allocates nothing
     */
    sampleEvents(at: number, dtMs: number, out: StemEventValues, shiftS = 0) {
        const last = this.eventsReadUntil;
        // the gap is the clock's, not the read point's: a change of the shift alone never starts the span again
        const restart = !Number.isFinite(last) || !(at - this.eventsReadAt <= EventMaxSpanS);
        this.eventsReadAt = at;
        at += shiftS;
        const from = restart ? at - dtMs / 1000 : Math.min(last, at);
        this.eventsReadUntil = Number.isFinite(last) ? Math.max(last, at) : at;
        // within what the runs covered: before the first run's from (a model switched with the delay kept) the audio
        // being heard has no events, and the stand-ins carry it. Past its end, live a grace longer: a frame there
        // still reads the events in the ring (those the last run dated up to its until and past it), and those of a
        // late run that were due before it arrived are lost (a late run loses its events)
        const covered = !!this.model && at >= this.eventsFrom;
        const live = this.eventsLive = covered && !this.inHole(at) && (at <= this.eventsUntil || (this.eventsLive && at <= this.eventsUntil + EventLiveGraceS));
        out.live = live;
        if (!live) {
            out.kick = out.snare = out.bassNote = 0;
            return false;
        }
        const r = this.eventRings;
        out.kick = r[0].max(from, at);
        out.snare = r[1].max(from, at);
        out.bassNote = r[2].max(from, at);
        return true;
    }

    /** a frame that does not read the events: the next one starts its span again */
    skipEvents() {
        this.eventsReadUntil = NaN;
        this.eventsReadAt = NaN;
    }

    dispose() {
        this.request++;
        clearTimeout(this.retryTimer);
        this.tap?.port.postMessage({ on: false });
        this.tap?.disconnect();
        this.tapSink?.disconnect();
        this.worker?.terminate();
        this.worker = undefined;
    }
}
