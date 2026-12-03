/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioOutputClock } from '../audio-presented-frame';
import { AudioReactiveAnimationManager, AudioReactivePorts, getAnalysisLeadSeconds } from '../audio-reactive-animation';

/** the ports seam: the manager makes its context and reads its clock only through the ports it is given */
describe('AudioReactiveAnimationManager ports', () => {
    it('play() makes the context through createContext; tick reads the clock the outputClock port gives for it', async () => {
        let level = 0;
        const analyser = {
            fftSize: 2048, smoothingTimeConstant: 0,
            get frequencyBinCount() { return this.fftSize / 2; },
            connect() { }, disconnect() { },
            getFloatTimeDomainData(out: Float32Array) { for (let i = 0; i < out.length; i++) out[i] = i % 2 ? level : -level; },
            getByteFrequencyData(out: Uint8Array) { out.fill(0); },
        };
        const ctx = {
            sampleRate: 48_000, currentTime: 0, state: 'running', destination: {},
            createAnalyser: () => analyser,
            createMediaElementSource: () => ({ connect() { }, disconnect() { } }),
            createDelay: () => ({ delayTime: { value: 0, setValueAtTime() { } }, connect() { }, disconnect() { } }),
            createGain: () => ({ gain: { value: 1 }, connect() { }, disconnect() { } }),
            resume: async () => { }, close: async () => { },
        };
        const frameS = 0.016, k = 3;
        let now = 0;
        const clock: AudioOutputClock = { now: () => now, latency: () => (k + 0.5) * frameS };
        const made: unknown[] = [], clocked: unknown[] = [];
        const ports: AudioReactivePorts = {
            createContext: () => { made.push(ctx); return ctx as unknown as AudioContext; },
            outputClock: c => { clocked.push(c); return clock; },
        };
        const audio = {
            src: 'fake://song', paused: true, ended: false, currentTime: 0,
            play: async () => { audio.paused = false; }, pause: () => { audio.paused = true; }, removeAttribute() { }, load() { },
        };

        const manager = new AudioReactiveAnimationManager({} as ConstructorParameters<typeof AudioReactiveAnimationManager>[0], ports);
        manager.state.audioPlayer.next(audio as unknown as HTMLAudioElement);
        await manager.play();
        expect(made).toEqual([ctx]);

        const live: number[] = [], heard: number[] = [];
        for (let i = 0; i < 40; i++) {
            now = (i + 1) * frameS;
            level = 0.1 * (i % 5);
            manager.tick(now * 1000);
            live.push((manager as unknown as { currentFrame: { amplitude: number } }).currentFrame.amplitude);
            heard.push(manager.frame.amplitude);
        }
        expect(clocked).toEqual([ctx]); // one clock per context, resolved once
        expect(heard.slice(k + 1)).toEqual(live.slice(0, live.length - k - 1)); // (k + 0.5) frames late: k + 1 entries
        expect(live.some((a, i) => a !== heard[i])).toBe(true);
        expect(manager.state.status.value.heardPlaying).toBe(true);
        manager.dispose();
    });
    it('stop, a new source and clear flush both delay lines (heard, analysed): the source -> delay links alone are cut, new delays (the params\' times) go in their place', async () => {
        const log: string[] = [];
        type Node = { name: string, connect(n: Node): void, disconnect(n?: Node): void };
        const node = (name: string, extra: object = {}): Node => ({
            name, ...extra,
            connect(n: Node) { log.push(`${name}->${n.name}`); },
            disconnect(n?: Node) { log.push(n ? `${name}-x-${n.name}` : `${name}-x-all`); },
        });
        const analyser = node('analyser', {
            fftSize: 2048, smoothingTimeConstant: 0, get frequencyBinCount() { return 1024; },
            getFloatTimeDomainData() { }, getByteFrequencyData() { },
        });
        let delays = 0, gains = 0, analysers = 0, sink: (Node & { gain: { value: number } }) | undefined;
        const delayNodes: (Node & { delayTime: { value: number } })[] = [];
        const ctx = {
            sampleRate: 48_000, currentTime: 0, state: 'running', destination: node('destination'),
            // the mix's analyser, then the one the stems' gains feed (what is heard, for the bars while the mix is muted)
            createAnalyser: () => ++analysers === 1 ? analyser : node('heard', { fftSize: 2048, smoothingTimeConstant: 0, get frequencyBinCount() { return 1024; }, getFloatTimeDomainData() { }, getByteFrequencyData() { } }),
            createMediaElementSource: () => node('source'),
            createDelay: () => {
                const d = node(`delay${++delays}`, { delayTime: { value: 0, setValueAtTime() { } } }) as Node & { delayTime: { value: number } };
                delayNodes.push(d);
                return d;
            },
            // made in order: the output bus, the mix gain, the stem player's four, the analysis's silent sink
            createGain: () => {
                const n = ++gains, g = node(n === 1 ? 'bus' : n === 2 ? 'mix' : n <= 6 ? `stem${n - 3}` : 'sink', { gain: { value: 1 } }) as Node & { gain: { value: number } };
                if (n > 6) sink = g;
                return g;
            },
            resume: async () => { }, close: async () => { },
        };
        const ports: AudioReactivePorts = { createContext: () => ctx as unknown as AudioContext, outputClock: () => ({ now: () => 0, latency: () => 0 }) };
        const audio = {
            src: 'fake://song', paused: true, ended: false, currentTime: 0,
            play: async () => { audio.paused = false; }, pause: () => { audio.paused = true; }, removeAttribute() { }, load() { },
        };
        const manager = new AudioReactiveAnimationManager({} as ConstructorParameters<typeof AudioReactiveAnimationManager>[0], ports);
        manager.state.audioPlayer.next(audio as unknown as HTMLAudioElement);
        await manager.play();
        // what is heard: source -> delay -> mix gain -> bus -> speakers (the stems play beside it, into the bus too); what is
        // analysed: source -> analysis delay -> analyser -> silent sink
        expect(log).toEqual(['source->delay1', 'bus->destination', 'delay1->mix', 'mix->bus', 'stem0->bus', 'stem0->heard', 'stem1->bus', 'stem1->heard', 'stem2->bus', 'stem2->heard', 'stem3->bus', 'stem3->heard',
            'source->delay2', 'delay2->analyser', 'analyser->sink', 'sink->destination', 'heard->sink']);
        // the analysis branch reaches the speakers only through a silent sink: else it is heard the lead ahead (a pre-echo)
        expect(sink!.gain.value).toBe(0);
        const flushed = (heard: number, analysed: number) => [
            `source-x-delay${heard}`, `delay${heard}-x-all`, `source->delay${analysed + 1}`, `delay${analysed + 1}->mix`,
            `source-x-delay${analysed}`, `delay${analysed}-x-all`, `source->delay${analysed + 2}`, `delay${analysed + 2}->analyser`,
        ];
        // a delay of 6 s with lookahead; the fake's setValueAtTime leaves .value as it was (a browser shows it a render
        // quantum later): the new nodes take the delays from the params, not the old nodes' value
        manager.setParams({ lookahead: true, stemDelaySeconds: 6 });
        const times = [6, 6 - getAnalysisLeadSeconds(manager.state.params.value, 48_000)];
        expect([delayNodes[0].delayTime.value, delayNodes[1].delayTime.value]).toEqual([0, 0]);

        log.length = 0;
        manager.stop();
        expect(log).toEqual(flushed(1, 2));
        expect([delayNodes[2].delayTime.value, delayNodes[3].delayTime.value]).toEqual(times);

        log.length = 0;
        // a new source (loadUrl): the element already has its metadata
        const g = globalThis as unknown as { HTMLMediaElement?: unknown };
        const hadMediaElement = 'HTMLMediaElement' in g, mediaElement = g.HTMLMediaElement;
        g.HTMLMediaElement = { HAVE_METADATA: 1 };
        (audio as unknown as { readyState: number }).readyState = 4;
        (audio as unknown as { addEventListener(): void }).addEventListener = () => { };
        try {
            await manager.loadUrl('fake://next');
        } finally {
            if (hadMediaElement) g.HTMLMediaElement = mediaElement; else delete g.HTMLMediaElement;
        }
        expect(log.slice(0, 8)).toEqual(flushed(3, 4));
        expect([delayNodes[4].delayTime.value, delayNodes[5].delayTime.value]).toEqual(times);

        log.length = 0;
        manager.clear();
        expect(log).toEqual(flushed(5, 6));
        expect([delayNodes[6].delayTime.value, delayNodes[7].delayTime.value]).toEqual(times);
        manager.dispose();
    });
    it('a heard delay changed while playing flushes both lines and primes (silence, then the new delay); a lead-only change flushes nothing', async () => {
        const log: string[] = [];
        type Node = { name: string, connect(n: Node): void, disconnect(n?: Node): void };
        const node = (name: string, extra: object = {}): Node => ({
            name, ...extra,
            connect(n: Node) { log.push(`${name}->${n.name}`); },
            disconnect(n?: Node) { log.push(n ? `${name}-x-${n.name}` : `${name}-x-all`); },
        });
        const analyser = node('analyser', {
            fftSize: 2048, smoothingTimeConstant: 0, get frequencyBinCount() { return 1024; },
            getFloatTimeDomainData(out: Float32Array) { for (let i = 0; i < out.length; i++) out[i] = i % 2 ? 0.1 : -0.1; },
            getByteFrequencyData(out: Uint8Array) { out.fill(0); },
        });
        let delays = 0, now = 0;
        const ctx = {
            sampleRate: 48_000, currentTime: 0, state: 'running', destination: node('destination'),
            createAnalyser: () => analyser,
            createMediaElementSource: () => node('source'),
            createDelay: () => node(`delay${++delays}`, { delayTime: { value: 0, setValueAtTime(v: number) { this.value = v; } } }),
            // the output bus, the mix gain, the stem player's four, the analysis's silent sink
            createGain: (() => { let n = 0; return () => node(++n === 1 ? 'bus' : n === 2 ? 'mix' : n <= 6 ? `stem${n - 3}` : 'sink', { gain: { value: 1 } }); })(),
            resume: async () => { }, close: async () => { },
        };
        const ports: AudioReactivePorts = { createContext: () => ctx as unknown as AudioContext, outputClock: () => ({ now: () => now, latency: () => 0 }) };
        const audio = {
            src: 'fake://song', paused: true, ended: false, currentTime: 0,
            play: async () => { audio.paused = false; }, pause: () => { audio.paused = true; }, removeAttribute() { }, load() { },
        };
        const manager = new AudioReactiveAnimationManager({} as ConstructorParameters<typeof AudioReactiveAnimationManager>[0], ports);
        manager.state.audioPlayer.next(audio as unknown as HTMLAudioElement);
        manager.setParams({ lookahead: true }); // D 0.25 s
        await manager.play();
        const frameS = 0.016;
        let frame = 0;
        const heardUntil = (seconds: number) => {
            const heard: [number, boolean][] = [];
            for (const end = now + seconds; now < end - 1e-9;) {
                now = ++frame * frameS;
                ctx.currentTime = now;
                manager.tick(now * 1000);
                heard.push([now, manager.state.status.value.heardPlaying]);
            }
            return heard;
        };
        heardUntil(0.5);
        expect(manager.state.status.value.heardPlaying).toBe(true);

        // the lead alone (trim): the analysis delay moves, nothing is flushed, still heard
        log.length = 0;
        manager.setParams({ lookaheadTrimMs: 5 });
        expect(log).toEqual([]);
        expect(heardUntil(0.1).every(([, h]) => h)).toBe(true);

        // the heard delay (0.25 -> 2 s): what the lines held was delayed by the old D, so both are flushed; the new D is
        // heard after its silence, D from the change
        log.length = 0;
        const changedAt = now;
        manager.setParams({ stemDelaySeconds: 2 });
        expect(log).toEqual(['source-x-delay1', 'delay1-x-all', 'source->delay3', 'delay3->mix', 'source-x-delay2', 'delay2-x-all', 'source->delay4', 'delay4->analyser']);
        const heard = heardUntil(2.2);
        for (const [t, h] of heard) expect([t, h]).toEqual([t, t >= changedAt + frameS + 2 - 1e-9]);
        manager.dispose();
    });

    describe('heardInMs', () => {
        /** a manager on a fake context and a fake clock, the element unpaused by play(); ticks at 60 fps */
        function setup(params: Parameters<AudioReactiveAnimationManager['setParams']>[0], readyState?: number) {
            let now = 0, frame = 0;
            const node = () => ({ connect() { }, disconnect() { } });
            const ctx = {
                sampleRate: 48_000, currentTime: 0, state: 'running', destination: node(),
                createAnalyser: () => ({
                    ...node(), fftSize: 2048, smoothingTimeConstant: 0, get frequencyBinCount() { return 1024; },
                    getFloatTimeDomainData(out: Float32Array) { for (let i = 0; i < out.length; i++) out[i] = i % 2 ? 0.1 : -0.1; },
                    getByteFrequencyData(out: Uint8Array) { out.fill(0); },
                }),
                createMediaElementSource: node,
                createDelay: () => ({ ...node(), delayTime: { value: 0, setValueAtTime(v: number) { this.value = v; } } }),
                createGain: () => ({ ...node(), gain: { value: 1 } }),
                resume: async () => { }, suspend: async () => { }, close: async () => { },
            };
            const ports: AudioReactivePorts = { createContext: () => ctx as unknown as AudioContext, outputClock: () => ({ now: () => now, latency: () => 0 }) };
            const audio = {
                src: 'fake://song', paused: true, ended: false, currentTime: 0, readyState,
                play: async () => { audio.paused = false; }, pause: () => { audio.paused = true; }, removeAttribute() { }, load() { },
            };
            const manager = new AudioReactiveAnimationManager({} as ConstructorParameters<typeof AudioReactiveAnimationManager>[0], ports);
            manager.state.audioPlayer.next(audio as unknown as HTMLAudioElement);
            manager.setParams(params);
            const emitted: number[] = [];
            const sub = manager.state.status.subscribe(s => emitted.push(s.heardInMs));
            /** ticks for `seconds`, the clock at k / 60 (not exact in binary); returns [time, heardInMs] per tick */
            const run = (seconds: number) => {
                const out: [number, number][] = [];
                for (const end = frame + Math.round(seconds * 60); frame < end;) {
                    now = ++frame / 60;
                    ctx.currentTime = now;
                    manager.tick(now * 1000);
                    out.push([now, manager.state.status.value.heardInMs]);
                }
                return out;
            };
            const dispose = () => { sub.unsubscribe(); manager.dispose(); };
            return { manager, audio, emitted, run, dispose, now: () => now };
        }

        it('delay 25 s, play: about 25 000, falling in 100 ms steps to 0 at the primed time (rounded up: 0 is heard)', async () => {
            const t = setup({ lookahead: true, stemDelaySeconds: 25 });
            t.run(424 / 60); // loaded, not playing; primed at frame 425, where (now + 25) - now is one ulp over 25
            expect(t.emitted.every(ms => ms === 0)).toBe(true);
            await t.manager.play();
            const ticks = t.run(26);
            const primedAt = ticks[0][0] + 25; // primed on the first tick that sees the element playing
            expect(ticks[0][1]).toBe(25_000); // one ulp over 25 s is not 25 100
            for (const [now, ms] of ticks) {
                expect(ms % 100).toBe(0);
                const left = Math.max(0, (primedAt - now) * 1000);
                expect([now, ms >= left - 1e-6 && ms < left + 100]).toEqual([now, true]);
                expect([now, ms === 0]).toEqual([now, now >= primedAt - 1e-9]);
            }
            // a pause reads 0 (not playing)
            t.audio.paused = true;
            t.run(0.1);
            expect(t.manager.state.status.value.heardInMs).toBe(0);
            t.dispose();
        });

        it('delay 0 (no lookahead, no model): always 0', async () => {
            const t = setup({ lookahead: false });
            await t.manager.play();
            expect(t.run(1).every(([, ms]) => ms === 0)).toBe(true);
            expect(t.emitted.every(ms => ms === 0)).toBe(true);
            t.dispose();
        });

        it('emitted on change, at most once per 100 ms step, and no more emissions than the 32 ms throttle with delay 0', async () => {
            const count = async (params: Parameters<AudioReactiveAnimationManager['setParams']>[0]) => {
                const t = setup(params);
                await t.manager.play();
                t.run(1); // into the priming
                t.emitted.length = 0;
                t.run(1);
                const changes = t.emitted.filter((ms, i) => i > 0 && ms !== t.emitted[i - 1]);
                const total = t.emitted.length;
                t.dispose();
                return { changes, total };
            };
            const primed = await count({ lookahead: true, stemDelaySeconds: 25 });
            // 10 steps of 100 ms in 1 s (an edge may land at either end), each 100 lower than the last
            expect(primed.changes.length).toBeGreaterThanOrEqual(9);
            expect(primed.changes.length).toBeLessThanOrEqual(11);
            primed.changes.forEach((ms, i) => { if (i > 0) expect(primed.changes[i - 1] - ms).toBe(100); });
            const baseline = await count({ lookahead: false });
            expect(primed.total).toBeLessThanOrEqual(baseline.total + 1);
        });

        it('a stream that buffers (readyState < HAVE_FUTURE_DATA) after play holds the priming: the music is heard D after its data comes', async () => {
            const t = setup({ lookahead: true, stemDelaySeconds: 25 }, 0);
            await t.manager.play();
            const buffering = t.run(3);
            expect(buffering.every(([, ms]) => ms === 25_000)).toBe(true); // the line is fed silence: the bar waits
            t.audio.readyState = 4;
            const dataAt = t.now(); // the last tick that held: the data came after it
            const ticks = t.run(26);
            for (const [now, ms] of ticks) expect([now, ms === 0]).toEqual([now, now >= dataAt + 25 - 1e-9]);
            // the data came: a later stall does not hold a line that holds sound
            t.audio.readyState = 2;
            t.run(0.1);
            expect(t.manager.state.status.value.heardInMs).toBe(0);
            t.dispose();
        });
    });
});
