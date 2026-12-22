/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { getDefaultAudioRoutes } from '../../../mol-plugin-state/manager/audio-routing';
import { runAudioPipeline, songMix } from '../../../mol-plugin-state/manager/_spec/audio-pipeline-helper';
import { balanceShift, feedSongDetector, IcyTitleReader, SongChangeDetector, SongChangeParams, SongChangeReason } from '../song-change';

const FrameMs = 33;

/** feeds `seconds` of frames with these band levels and loudness; returns the changes found */
function play(detector: SongChangeDetector, seconds: number, bands: number[], loudness = 0.3) {
    for (let t = 0; t < seconds * 1000; t += FrameMs) detector.feed(bands, loudness, FrameMs);
}

describe('song change', () => {
    const bassy = [0.6, 0.8, 0.3, 0.2, 0.1, 0.05];
    const bright = [0.05, 0.1, 0.2, 0.4, 0.7, 0.6];

    it('finds a gap of silence between two songs, not before the minimum song length', () => {
        const found: SongChangeReason[] = [];
        const d = new SongChangeDetector(r => found.push(r));
        play(d, 10, bassy);
        play(d, 1, bassy, 0);
        play(d, 2, bassy);
        expect(found).toEqual([]);
        play(d, SongChangeParams.minSongMs / 1000, bassy);
        play(d, 1, bassy, 0);
        play(d, 1, bassy);
        expect(found).toEqual(['gap']);
    });

    it('finds a lasting shift of the spectrum balance, and not the same song going on', () => {
        const found: SongChangeReason[] = [];
        const d = new SongChangeDetector(r => found.push(r));
        play(d, SongChangeParams.minSongMs / 1000 + 30, bassy);
        expect(found).toEqual([]);
        play(d, 15, bright);
        expect(found).toEqual(['shift']);
    });

    it('measures the shift as a normalized L1 between the two windows', () => {
        const a = Float32Array.from([0.5, 0.5]), b = Float32Array.from([1, 0]);
        expect(balanceShift([a, a, b], 1, 1, 1)).toBeCloseTo(1);
        expect(balanceShift([a, a, a], 1, 1, 1)).toBe(0);
    });
});

describe('song change fed from the audio status (the app\'s feed)', () => {
    /** a song playing for 80 s, paused 3-5 s and resumed, heard `latency` late; the changes the status feed finds */
    function resumeRun(latency: number) {
        const found: SongChangeReason[] = [];
        const detector = new SongChangeDetector(r => found.push(r));
        (detector as unknown as { sinceChangeMs: number }).sinceChangeMs = 80000;
        let sub: { unsubscribe(): void } | undefined, lastFeedMs = 0;
        runAudioPipeline(songMix(), getDefaultAudioRoutes(), {
            paused: [[3, 5]], outputLatency: latency, durationS: 8,
            onFrame: ({ index, manager: m }) => {
                if (index !== 0) return;
                sub = m.state.status.subscribe(s => {
                    lastFeedMs = feedSongDetector(detector, s, (m as unknown as { lastTickMs: number }).lastTickMs, lastFeedMs);
                });
            },
        });
        sub?.unsubscribe();
        return found;
    }

    it('a resume heard 0.7 s late is not a gap between songs (the silence still heard is not fed as playing)', () => {
        expect(resumeRun(0.7)).toEqual([]);
    });

    it('latency 0: a 2 s pause is not a gap either (unchanged)', () => {
        expect(resumeRun(0)).toEqual([]);
    });
});

/** an ICY stream body: `metaint` bytes of audio, then each title as a metadata block */
function icyBody(metaint: number, titles: string[]) {
    const chunks: number[] = [];
    for (const t of titles) {
        for (let i = 0; i < metaint; i++) chunks.push(0);
        const text = Array.from(new TextEncoder().encode(`StreamTitle='${t}';`));
        const blocks = Math.ceil(text.length / 16);
        chunks.push(blocks, ...text, ...new Array(blocks * 16 - text.length).fill(0));
    }
    return new Uint8Array(chunks);
}

describe('stream titles (Ludo, 2026-12-01: the new model came 25 s early)', () => {
    const realFetch = global.fetch;
    afterEach(() => {
        global.fetch = realFetch;
        jest.useRealTimers();
    });
    function serve(titles: string[]) {
        global.fetch = (async () => new Response(icyBody(8, titles), { headers: { 'icy-metaint': '8' } })) as typeof fetch;
    }
    async function flush() {
        for (let i = 0; i < 20; i++) await Promise.resolve();
    }

    it('a new title is reported when it is heard, the audio delay after the stream sends it', async () => {
        jest.useFakeTimers();
        serve(['A', 'B']);
        const reader = new IcyTitleReader();
        const heard: string[] = [];
        expect(await reader.start('http://radio', t => heard.push(t), () => 25000)).toBe(true);
        await flush();
        jest.advanceTimersByTime(24900);
        expect(heard).toEqual([]);
        jest.advanceTimersByTime(200);
        expect(heard).toEqual(['B']);
        reader.stop();
    });

    it('a title still waiting to be heard is dropped on stop', async () => {
        jest.useFakeTimers();
        serve(['A', 'B']);
        const reader = new IcyTitleReader();
        const heard: string[] = [];
        await reader.start('http://radio', t => heard.push(t), () => 25000);
        await flush();
        reader.stop();
        jest.advanceTimersByTime(30000);
        expect(heard).toEqual([]);
    });

    it('no delay: the title is reported at once', async () => {
        serve(['A', 'B']);
        const reader = new IcyTitleReader();
        const heard: string[] = [];
        await reader.start('http://radio', t => heard.push(t), () => 0);
        await flush();
        await new Promise(r => setTimeout(r, 0));
        expect(heard).toEqual(['B']);
        reader.stop();
    });

    it('the song already playing is given at once, apart from the changes; the end of the stream when it is heard (Ludo, 2026-12-21)', async () => {
        jest.useFakeTimers();
        serve(['A', 'B']);
        const reader = new IcyTitleReader();
        const log: string[] = [];
        await reader.start('http://radio', t => log.push(`new ${t}`), () => 25000, { current: t => log.push(`now ${t}`), ended: () => log.push('ended') });
        await flush();
        expect(log).toEqual(['now A']);
        jest.advanceTimersByTime(25100);
        expect(log).toEqual(['now A', 'new B', 'ended']);
        reader.stop();
    });

    it('a title keeps its apostrophes', async () => {
        serve(["Queen - Don't Stop Me Now", "Guns N' Roses - Sweet Child O' Mine"]);
        const reader = new IcyTitleReader();
        const log: string[] = [];
        await reader.start('http://radio', t => log.push(t), () => 0, { current: t => log.push(t) });
        await flush();
        await new Promise(r => setTimeout(r, 0));
        expect(log).toEqual(["Queen - Don't Stop Me Now", "Guns N' Roses - Sweet Child O' Mine"]);
        reader.stop();
    });
});
