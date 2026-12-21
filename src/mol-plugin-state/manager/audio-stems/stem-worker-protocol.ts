/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Messages between the stem separator and its worker.
 */

import type { StemEnergies, StemModelId, StemName } from './stem-models';

export type StemWorkerRequest =
    /** `epoch`: the separator's, echoed on the runs after it (a run posted before a reset or a load is dropped) */
    | { type: 'load', model: StemModelId, baseUrls: string[], executionProvider: 'webgpu' | 'wasm', wasmPath: string, epoch?: number }
    | { type: 'unload' }
    | { type: 'reset', epoch?: number }
    /** whether any stem is being listened to: each run then also returns the four stems' audio (StemWorkerListen) */
    | { type: 'listen', on: boolean }
    /** the audio delay the listener hears, seconds: the stream the worker keeps waiting is bounded by it (and the window starts again) */
    | { type: 'delay', seconds: number }
    /** captured audio at the context's rate; `time`: the audio-context time of its first sample */
    | { type: 'audio', left: Float32Array, right: Float32Array, sampleRate: number, time: number };

/**
 * A model load's files so far, from the base URL being tried: how many landed of the model's files, their bytes of its
 * stated size (StemModelInfo.downloadBytes), and whether every one came from the browser's cache
 */
export type StemModelDownload = { files: number, filesTotal: number, bytes: number, bytesTotal: number, cached: boolean };

export type StemWorkerResponse =
    /** `download`: while loading, after each of the model's files lands (none before the first) */
    | { type: 'status', state: 'loading' | 'ready' | 'error', model: StemModelId, message?: string, executionProvider?: 'webgpu' | 'wasm', download?: StemModelDownload }
    /**
     * one run's frames: the audio-context time of each frame's centre and each stem's energy there; with `events`, the
     * stem events of [from, until) (audio-context seconds; `kinds` indexes StemEventKinds, each kind in time order);
     * `epoch`: the last load's or reset's when the run started; `lostMs`: the audio since the last run that the window
     * could not hold (the run before this one took longer than the window less the hold-back): it has no events;
     * `lateMs`: how long after its first audio was heard (the delay past it) this run arrived (against the newest audio received, so about a tap block, 0.1 s, under): 0 on time
     */
    | { type: 'stems', model: StemModelId, times: Float64Array, energies: StemEnergies, computeMs: number, audioMs: number, epoch: number, events?: StemWorkerEvents, lostMs?: number, lateMs?: number, listen?: StemWorkerListen };

/**
 * The four stems' audio of the samples one run consumed (less the events' hold-back): 44.1 kHz mono, `time` the
 * audio-context time of the first sample (the clock of `times`). The runs' regions tile by sample
 */
export type StemWorkerListen = { time: number, samples: Record<StemName, Float32Array> };

export type StemWorkerEvents = { from: number, until: number, times: Float64Array, dbfs: Float32Array, kinds: Uint8Array };
