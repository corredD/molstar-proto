/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { createRecorder, formatElapsed, MaxRecordingMs, pickRecordingMime, RecorderPorts, recordingFileName, RecordingMimeTypes } from '../recorder';

describe('recorder, pure parts', () => {
    it('picks the first supported mime type in order: vp9,opus, vp8,opus, webm, mp4; undefined when none', () => {
        expect(RecordingMimeTypes).toEqual(['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']);
        expect(pickRecordingMime(() => true)).toBe('video/webm;codecs=vp9,opus');
        expect(pickRecordingMime(m => m !== 'video/webm;codecs=vp9,opus')).toBe('video/webm;codecs=vp8,opus');
        expect(pickRecordingMime(m => m === 'video/webm' || m === 'video/mp4')).toBe('video/webm');
        expect(pickRecordingMime(m => m === 'video/mp4')).toBe('video/mp4'); // Safari
        expect(pickRecordingMime(() => false)).toBeUndefined();
        const asked: string[] = [];
        pickRecordingMime(m => { asked.push(m); return m === 'video/webm'; });
        expect(asked).toEqual(RecordingMimeTypes.slice(0, 3));
    });

    it('names the file votr-<model>-<preset>-<yyyy-mm-dd-hhmmss>.<ext>, slugged, local time, the extension from the mime type', () => {
        const date = new Date(2026, 11, 3, 9, 5, 7); // local time: the name does not depend on the time zone
        expect(recordingFileName('7K00', 'Drums & Bass Burst', date, 'video/webm;codecs=vp9,opus')).toBe('votr-7k00-drums-bass-burst-2026-12-03-090507.webm');
        expect(recordingFileName('HK97 capsid', 'Ludo  #1', date, 'video/mp4')).toBe('votr-hk97-capsid-ludo-1-2026-12-03-090507.mp4');
        expect(recordingFileName('', '--', date, 'video/webm')).toBe('votr-scene-custom-2026-12-03-090507.webm');
    });

    it('formats the elapsed time as m:ss; the cap is 10 minutes', () => {
        expect(formatElapsed(0)).toBe('0:00');
        expect(formatElapsed(999)).toBe('0:00');
        expect(formatElapsed(9_500)).toBe('0:09');
        expect(formatElapsed(61_000)).toBe('1:01');
        expect(MaxRecordingMs).toBe(10 * 60 * 1000);
        expect(formatElapsed(MaxRecordingMs)).toBe('10:00');
    });
});

type FakeTrack = { kind: string, stopped: boolean, stop(): void, clone(): FakeTrack };
function track(kind: string, clones?: FakeTrack[]): FakeTrack {
    const t: FakeTrack = {
        kind, stopped: false,
        stop() { t.stopped = true; },
        clone() { const c = track(kind); clones?.push(c); return c; },
    };
    return t;
}

/** a recorder on fakes: a canvas, a sound stream (or none), a MediaRecorder that hands a chunk each timeslice, a clock */
function setup(options: { audio?: boolean, supported?: (mime: string) => boolean } = {}) {
    let now = 1000;
    const timers = new Map<number, { fn: () => void, at: number, every?: number }>();
    let nextTimer = 0;
    const advance = (ms: number) => {
        const end = now + ms;
        for (; ;) {
            let next: [number, { fn: () => void, at: number, every?: number }] | undefined;
            for (const e of timers) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e;
            if (!next) break;
            now = next[1].at;
            if (next[1].every) next[1].at += next[1].every; else timers.delete(next[0]);
            next[1].fn();
        }
        now = end;
    };

    const clones: FakeTrack[] = [];
    const videoTracks: FakeTrack[] = [];
    const canvasStreams: { tracks: FakeTrack[] }[] = [];
    const audioTrack = track('audio', clones);
    const sound = options.audio ? { getAudioTracks: () => [audioTrack] } : undefined;
    const fps: number[] = [];
    const canvas = {
        captureStream(f: number) {
            fps.push(f);
            const v = track('video');
            videoTracks.push(v);
            const s = { tracks: [v], getTracks: () => s.tracks, addTrack(t: FakeTrack) { s.tracks.push(t); } };
            canvasStreams.push(s);
            return s as unknown as MediaStream;
        },
    };

    const selfStops: (() => void)[] = [];
    const recorders: { mime: string, timeslice?: number, stopped: boolean, stream: { tracks: FakeTrack[] } }[] = [];
    let chunk = 0;
    const urls = { made: [] as { url: string, blob: Blob }[], revoked: [] as string[] };
    const downloads: { url: string, fileName: string }[] = [];
    const pagehide = new Set<() => void>();

    const ports: RecorderPorts = {
        canvas: () => canvas,
        recordStream: () => sound as unknown as MediaStream | undefined,
        isTypeSupported: options.supported === void 0 ? (m => m === 'video/webm;codecs=vp8,opus') : options.supported,
        createRecorder: (stream, mime, on) => {
            const r = { mime, timeslice: void 0 as number | undefined, stopped: false, stream: stream as unknown as { tracks: FakeTrack[] } };
            recorders.push(r);
            let interval = -1;
            selfStops.push(() => { timers.delete(interval); on.data(new Blob(['x'])); on.stop(); });
            return {
                start(timeslice: number) {
                    r.timeslice = timeslice;
                    interval = ++nextTimer;
                    timers.set(interval, { fn: () => on.data(new Blob([`c${chunk++}`])), at: now + timeslice, every: timeslice });
                },
                stop() {
                    r.stopped = true;
                    timers.delete(interval);
                    // the last chunk comes before the stop event (both later than the call)
                    timers.set(++nextTimer, { fn: () => { on.data(new Blob([`c${chunk++}`])); on.stop(); }, at: now });
                },
            };
        },
        now: () => now,
        timer: {
            setTimeout: (fn, ms) => { timers.set(++nextTimer, { fn, at: now + ms }); return nextTimer; },
            clearTimeout: h => { timers.delete(h as number); },
            setInterval: (fn, ms) => { timers.set(++nextTimer, { fn, at: now + ms, every: ms }); return nextTimer; },
            clearInterval: h => { timers.delete(h as number); },
        },
        objectUrl: {
            create: blob => { const url = `blob:${urls.made.length}`; urls.made.push({ url, blob }); return url; },
            revoke: url => { urls.revoked.push(url); },
        },
        download: (url, fileName) => { downloads.push({ url, fileName }); },
        labels: () => ({ model: '7K00', preset: 'Night' }),
        pageHide: {
            add: l => { pagehide.add(l); },
            remove: l => { pagehide.delete(l); },
        },
    };
    const recorder = createRecorder(ports);
    const states: { recording: boolean, elapsedMs: number, supported: boolean }[] = [];
    recorder.state.subscribe(s => states.push(s));
    return { recorder, advance, now: () => now, timers, fps, videoTracks, audioTrack, clones, canvasStreams, recorders, urls, downloads, pagehide, states, selfStops };
}

describe('recorder', () => {
    it('records the canvas at 60 fps and the heard audio (a clone of its track), 1 s timeslices; the second call stops and downloads, the URL revoked after', async () => {
        const t = setup({ audio: true });
        expect(t.recorder.state.value).toEqual({ recording: false, elapsedMs: 0, supported: true });
        t.recorder.start();
        expect(t.fps).toEqual([60]);
        expect(t.recorders.length).toBe(1);
        expect(t.recorders[0].mime).toBe('video/webm;codecs=vp8,opus');
        expect(t.recorders[0].timeslice).toBe(1000);
        expect(t.recorders[0].stream.tracks.map(k => k.kind)).toEqual(['video', 'audio']);
        expect(t.recorders[0].stream.tracks[1]).toBe(t.clones[0]); // a clone: the kept tap's track is not stopped later
        expect(t.recorder.state.value.recording).toBe(true);
        expect(t.pagehide.size).toBe(1);

        t.advance(3_500);
        expect(t.recorder.state.value.elapsedMs).toBe(3_000); // whole seconds
        t.recorder.stop();
        expect(t.recorder.state.value.recording).toBe(false);
        expect(t.recorders[0].stopped).toBe(true);
        expect(t.downloads).toEqual([]); // the last chunk is not in yet
        t.advance(0);
        expect(t.downloads).toEqual([{ url: 'blob:0', fileName: expect.stringMatching(/^votr-7k00-night-\d{4}-\d{2}-\d{2}-\d{6}\.webm$/) }]);
        const blob = t.urls.made[0].blob;
        expect(blob.type).toBe('video/webm;codecs=vp8,opus');
        expect(await blob.text()).toBe('c0c1c2c3'); // three timeslices and the last chunk
        expect(t.urls.revoked).toEqual([]);
        t.advance(5_000);
        expect(t.urls.revoked).toEqual(['blob:0']);
        // the tracks captured are stopped, the tap's own is not; no listener or timer is left
        expect(t.videoTracks[0].stopped).toBe(true);
        expect(t.clones[0].stopped).toBe(true);
        expect(t.audioTrack.stopped).toBe(false);
        expect(t.pagehide.size).toBe(0);
        expect(t.timers.size).toBe(0);
    });

    it('a second recording still has the audio: the tap\'s track lives on', () => {
        const t = setup({ audio: true });
        t.recorder.start();
        t.advance(1_000);
        t.recorder.stop();
        t.advance(2_000);
        t.recorder.start();
        expect(t.recorders[1].stream.tracks.map(k => k.kind)).toEqual(['video', 'audio']);
        expect(t.recorders[1].stream.tracks[1]).toBe(t.clones[1]);
        expect(t.audioTrack.stopped).toBe(false);
        t.recorder.stop();
    });

    it('no sound loaded: records the canvas alone', () => {
        const t = setup({ audio: false });
        t.recorder.start();
        expect(t.recorders[0].stream.tracks.map(k => k.kind)).toEqual(['video']);
        t.recorder.stop();
    });

    it('a start while recording is ignored; a stop while idle does nothing', () => {
        const t = setup({ audio: true });
        t.recorder.stop();
        expect(t.recorders.length).toBe(0);
        t.recorder.start();
        t.recorder.start();
        expect(t.recorders.length).toBe(1);
        expect(t.fps).toEqual([60]);
        expect(t.pagehide.size).toBe(1);
    });

    it('stops itself at the 10 minute cap and downloads', () => {
        const t = setup({ audio: true });
        t.recorder.start();
        t.advance(MaxRecordingMs - 1);
        expect(t.recorder.state.value.recording).toBe(true);
        t.advance(1);
        expect(t.recorders[0].stopped).toBe(true);
        expect(t.recorder.state.value).toEqual({ recording: false, elapsedMs: 0, supported: true });
        expect(t.downloads.length).toBe(1);
        // elapsed was emitted once a second, not more
        expect(t.states.filter(s => s.recording).length).toBeLessThanOrEqual(MaxRecordingMs / 1000 + 1);
    });

    it('a MediaRecorder that stops by itself (error, tracks ended) saves the take and resets the state, timers and listener', () => {
        const t = setup({ audio: true });
        t.recorder.start();
        t.advance(2_000);
        t.selfStops[0]();
        expect(t.downloads.length).toBe(1);
        expect(t.recorder.state.value.recording).toBe(false);
        expect(t.pagehide.size).toBe(0);
        expect(t.timers.size).toBe(1); // only the URL revoke
        t.recorder.start();
        expect(t.recorders.length).toBe(2); // the next click starts
    });

    it('stops on pagehide', () => {
        const t = setup({ audio: true });
        t.recorder.start();
        t.advance(2_000);
        for (const l of Array.from(t.pagehide)) l();
        expect(t.recorders[0].stopped).toBe(true);
        expect(t.recorder.state.value.recording).toBe(false);
        expect(t.pagehide.size).toBe(0);
    });

    it('unsupported (no mime type the browser records): supported false, start does nothing', () => {
        const t = setup({ audio: true, supported: () => false });
        expect(t.recorder.state.value.supported).toBe(false);
        t.recorder.start();
        expect(t.fps).toEqual([]);
        expect(t.recorders.length).toBe(0);
    });

    it('dispose stops a recording and completes the state', () => {
        const t = setup({ audio: true });
        let completed = false;
        t.recorder.state.subscribe({ complete: () => { completed = true; } });
        t.recorder.start();
        t.recorder.dispose();
        expect(t.recorders[0].stopped).toBe(true);
        expect(t.pagehide.size).toBe(0);
        expect(completed).toBe(true);
    });
});
