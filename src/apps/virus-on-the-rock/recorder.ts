/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Rec: a live recording of the Mol* canvas and the sound that is heard (the audio manager's recordStream), downloaded
 * as a file when it stops (D17). The recorder takes narrow ports; createBrowserRecorderPorts wires them on a page.
 */

import { BehaviorSubject } from 'rxjs';

/** the mime types tried, in order (the first the browser records wins; Safari records mp4 only) */
export const RecordingMimeTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

/** a recording stops itself after this long: its chunks are kept in memory */
export const MaxRecordingMs = 10 * 60 * 1000;

const CaptureFps = 60;
/** a chunk a second (kept in memory only: a reload or a closed tab loses the take) */
const TimesliceMs = 1000;
const ElapsedPollMs = 250;
/** the download reads the object URL after the click returns: it is revoked later */
const RevokeAfterMs = 1000;

export function pickRecordingMime(isTypeSupported: (mime: string) => boolean): string | undefined {
    for (const mime of RecordingMimeTypes) {
        if (isTypeSupported(mime)) return mime;
    }
    return void 0;
}

function slug(text: string, fallback: string) {
    const s = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s || fallback;
}

function pad2(n: number) {
    return n < 10 ? `0${n}` : `${n}`;
}

/** votr-<model>-<preset>-<yyyy-mm-dd-hhmmss>.<webm|mp4>, the date in local time */
export function recordingFileName(model: string, preset: string, date: Date, mime: string) {
    const day = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
    const time = `${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
    const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
    return `votr-${slug(model, 'scene')}-${slug(preset, 'custom')}-${day}-${time}.${ext}`;
}

/** m:ss */
export function formatElapsed(ms: number) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

export type RecorderState = {
    recording: boolean,
    /** whole seconds since start, 0 when not recording */
    elapsedMs: number,
    /** the browser records video (MediaRecorder and a mime type it takes) */
    supported: boolean,
}

export type RecorderPorts = {
    /** the canvas to record (undefined: nothing to record yet) */
    canvas: () => { captureStream(fps: number): MediaStream } | undefined,
    /** the sound that is heard; undefined when no sound is loaded */
    recordStream: () => MediaStream | undefined,
    /** undefined: no MediaRecorder */
    isTypeSupported: ((mime: string) => boolean) | undefined,
    createRecorder: (stream: MediaStream, mime: string, on: { data(blob: Blob): void, stop(): void }) => { start(timesliceMs: number): void, stop(): void },
    now: () => number,
    timer: {
        setTimeout(fn: () => void, ms: number): unknown,
        clearTimeout(handle: unknown): void,
        setInterval(fn: () => void, ms: number): unknown,
        clearInterval(handle: unknown): void,
    },
    objectUrl: { create(blob: Blob): string, revoke(url: string): void },
    download: (url: string, fileName: string) => void,
    /** what the file name says */
    labels: () => { model: string, preset: string },
    pageHide: { add(listener: () => void): void, remove(listener: () => void): void },
}

export type Recorder = {
    readonly state: BehaviorSubject<RecorderState>,
    /** starts a recording; ignored while one runs or when not supported */
    start(): void,
    /** stops the recording and downloads it (when its last chunk is in); ignored when idle */
    stop(): void,
    dispose(): void,
}

export function createRecorder(ports: RecorderPorts): Recorder {
    const mime = ports.isTypeSupported ? pickRecordingMime(ports.isTypeSupported) : void 0;
    const state = new BehaviorSubject<RecorderState>({ recording: false, elapsedMs: 0, supported: mime !== void 0 });

    let active: { stop(): void } | undefined;
    let startedAt = 0, capTimer: unknown, elapsedTimer: unknown;

    const emit = (recording: boolean, elapsedMs: number) => {
        const s = state.value;
        if (s.recording !== recording || s.elapsedMs !== elapsedMs) state.next({ recording, elapsedMs, supported: s.supported });
    };
    const onElapsed = () => emit(true, Math.floor((ports.now() - startedAt) / 1000) * 1000);
    const onPageHide = () => stop();

    function start() {
        if (active || !mime || state.value.recording) return;
        const canvas = ports.canvas();
        if (!canvas) return;
        const stream = canvas.captureStream(CaptureFps);
        // a clone of the heard track: the tap is kept for the next recording, and this one's tracks are stopped at its end
        const sound = ports.recordStream()?.getAudioTracks()[0];
        if (sound) stream.addTrack(sound.clone());
        const chunks: Blob[] = [];
        const stopTracks = () => { for (const t of stream.getTracks()) t.stop(); };
        let recorder: ReturnType<RecorderPorts['createRecorder']>;
        try {
            recorder = ports.createRecorder(stream, mime, {
                data: blob => { if (blob.size > 0) chunks.push(blob); },
                stop: () => {
                    stopTracks();
                    if (active === recorder) {
                        active = void 0;
                        release(); // the recorder stopped by itself (an error, the tracks ended)
                    }
                    if (chunks.length === 0) return;
                    const url = ports.objectUrl.create(new Blob(chunks, { type: mime }));
                    chunks.length = 0;
                    const { model, preset } = ports.labels();
                    ports.download(url, recordingFileName(model, preset, new Date(startedAt), mime));
                    ports.timer.setTimeout(() => ports.objectUrl.revoke(url), RevokeAfterMs);
                },
            });
            recorder.start(TimesliceMs);
        } catch (e) {
            stopTracks();
            throw e;
        }
        active = recorder;
        startedAt = ports.now();
        capTimer = ports.timer.setTimeout(stop, MaxRecordingMs);
        elapsedTimer = ports.timer.setInterval(onElapsed, ElapsedPollMs);
        ports.pageHide.add(onPageHide);
        emit(true, 0);
    }

    function stop() {
        if (!state.value.recording) return;
        release();
        active?.stop();
    }

    /** the timers and the listener of a recording off, the state at rest (safe to call twice) */
    function release() {
        ports.timer.clearTimeout(capTimer);
        ports.timer.clearInterval(elapsedTimer);
        ports.pageHide.remove(onPageHide);
        emit(false, 0);
    }

    return {
        state,
        start,
        stop,
        dispose() {
            stop();
            state.complete();
        },
    };
}

/** the ports on a page: `canvas` is the plugin's canvas element */
export function createBrowserRecorderPorts(
    canvas: () => HTMLCanvasElement | undefined,
    recordStream: () => MediaStream | undefined,
    labels: () => { model: string, preset: string },
): RecorderPorts {
    const hasRecorder = typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
    return {
        canvas,
        recordStream,
        isTypeSupported: hasRecorder ? mime => MediaRecorder.isTypeSupported(mime) : void 0,
        createRecorder: (stream, mimeType, on) => {
            const recorder = new MediaRecorder(stream, { mimeType });
            recorder.ondataavailable = e => on.data(e.data);
            recorder.onstop = () => on.stop();
            return recorder;
        },
        now: () => Date.now(),
        timer: {
            setTimeout: (fn, ms) => setTimeout(fn, ms),
            clearTimeout: h => clearTimeout(h as ReturnType<typeof setTimeout>),
            setInterval: (fn, ms) => setInterval(fn, ms),
            clearInterval: h => clearInterval(h as ReturnType<typeof setInterval>),
        },
        objectUrl: { create: blob => URL.createObjectURL(blob), revoke: url => URL.revokeObjectURL(url) },
        download: (url, fileName) => {
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            a.click();
        },
        labels,
        pageHide: {
            add: l => window.addEventListener('pagehide', l),
            remove: l => window.removeEventListener('pagehide', l),
        },
    };
}
