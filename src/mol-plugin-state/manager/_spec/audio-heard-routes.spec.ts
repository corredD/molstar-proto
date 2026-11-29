/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioReactiveAnimationManager, AudioReactivePorts } from '../audio-reactive-animation';
import { createAudioRoute } from '../audio-routing';

/** the manager hands the router the stems heard on their own only while the stem player has muted the mix */
describe('AudioReactiveAnimationManager: routes react to what is heard', () => {
    it('a mix route rests once the mix is muted by a stem on, not at the click; a stem off again brings it back', async () => {
        // the mix's analyser reads 0.3, the stems' (heard) analyser 0.9
        const makeAnalyser = (level: number, spectrum: number) => ({
            fftSize: 2048, smoothingTimeConstant: 0,
            get frequencyBinCount() { return this.fftSize / 2; },
            connect() { }, disconnect() { },
            getFloatTimeDomainData(out: Float32Array) { for (let i = 0; i < out.length; i++) out[i] = i % 2 ? level : -level; },
            getByteFrequencyData(out: Uint8Array) { out.fill(spectrum); },
        });
        const analysers = [makeAnalyser(0.3, 40), makeAnalyser(0.9, 200)];
        const ctx = {
            sampleRate: 48_000, currentTime: 0, state: 'running', destination: {},
            createAnalyser: () => analysers[made++],
            createMediaElementSource: () => ({ connect() { }, disconnect() { } }),
            createDelay: () => ({ delayTime: { value: 0, setValueAtTime() { } }, connect() { }, disconnect() { } }),
            createGain: () => ({ gain: { value: 1 }, connect() { }, disconnect() { } }),
            resume: async () => { }, close: async () => { },
        };
        let now = 0, made = 0;
        const ports: AudioReactivePorts = { createContext: () => ctx as unknown as AudioContext, outputClock: () => ({ now: () => now, latency: () => 0 }) };
        const audio = {
            src: 'fake://song', paused: true, ended: false, currentTime: 0,
            play: async () => { audio.paused = false; }, pause: () => { audio.paused = true; }, removeAttribute() { }, load() { },
        };
        const manager = new AudioReactiveAnimationManager({} as ConstructorParameters<typeof AudioReactiveAnimationManager>[0], ports);
        manager.state.audioPlayer.next(audio as unknown as HTMLAudioElement);
        await manager.play();
        manager.setRoutes([createAudioRoute({ enabled: true, source: 'amplitude', mode: 'level', target: 'symAxis', gain: 4, floor: 0, releaseMs: 0 })]);

        // the stem player's clock: the mix is muted from context time 5 (the first chunk's heard time)
        const player = (manager as unknown as { stemPlayer: { mutesMixAt(t: number): boolean } }).stemPlayer;
        let listening = false;
        player.mutesMixAt = t => listening && t >= 5;
        const step = (to: number) => { while (now < to) { now += 0.016; manager.tick(now * 1000); } };

        const peak = () => Math.max(...manager.state.status.value.visualization.waveform.map(Math.abs));
        const bars = () => Math.max(...manager.state.status.value.visualization.spectrum);
        step(1);
        expect(manager.drives.symAxis).toBeGreaterThan(0);
        expect(peak()).toBeCloseTo(0.3);
        // the speaker is on, the first chunk not yet heard: the mix is heard, the route lives
        listening = true;
        manager.state.stemListen.next({ drums: true, bass: false, other: false, vocals: false });
        step(4);
        expect(manager.drives.symAxis).toBeGreaterThan(0);
        expect(peak()).toBeCloseTo(0.3);
        // what the overlay reads: the mix is not muted yet, so its routes and its pulse are still drawn
        expect(manager.state.status.value.mixMuted).toBe(false);
        const mixBars = bars();
        step(5.5);
        expect(manager.drives.symAxis).toBe(0);
        // the bars and the waveform read the stems as heard, not the mix
        expect(peak()).toBeCloseTo(0.9);
        expect(bars()).toBeGreaterThan(mixBars);
        expect(manager.state.status.value.mixMuted).toBe(true);
        // all off: the mix is back, the route too
        listening = false;
        manager.state.stemListen.next({ drums: false, bass: false, other: false, vocals: false });
        step(6);
        expect(manager.drives.symAxis).toBeGreaterThan(0);
        expect(peak()).toBeCloseTo(0.3);
        expect(manager.state.status.value.mixMuted).toBe(false);
        manager.dispose();
    });

    it('a listened stem\'s routes rest while the model has not covered what is heard (the stems are the muted mix\'s band stand-ins)', async () => {
        const analyser = (level: number) => ({
            fftSize: 2048, smoothingTimeConstant: 0,
            get frequencyBinCount() { return this.fftSize / 2; },
            connect() { }, disconnect() { },
            getFloatTimeDomainData(out: Float32Array) { for (let i = 0; i < out.length; i++) out[i] = i % 2 ? level : -level; },
            getByteFrequencyData(out: Uint8Array) { out.fill(100); },
        });
        const analysers = [analyser(0.3), analyser(0.3)];
        let made = 0, now = 0;
        const ctx = {
            sampleRate: 48_000, currentTime: 0, state: 'running', destination: {},
            createAnalyser: () => analysers[made++],
            createMediaElementSource: () => ({ connect() { }, disconnect() { } }),
            createDelay: () => ({ delayTime: { value: 0, setValueAtTime() { } }, connect() { }, disconnect() { } }),
            createGain: () => ({ gain: { value: 1 }, connect() { }, disconnect() { } }),
            resume: async () => { }, close: async () => { },
        };
        const ports: AudioReactivePorts = { createContext: () => ctx as unknown as AudioContext, outputClock: () => ({ now: () => now, latency: () => 0 }) };
        const audio = {
            src: 'fake://song', paused: true, ended: false, currentTime: 0,
            play: async () => { audio.paused = false; }, pause: () => { audio.paused = true; }, removeAttribute() { }, load() { },
        };
        const manager = new AudioReactiveAnimationManager({} as ConstructorParameters<typeof AudioReactiveAnimationManager>[0], ports);
        manager.state.audioPlayer.next(audio as unknown as HTMLAudioElement);
        await manager.play();
        manager.setRoutes([createAudioRoute({ enabled: true, source: 'stemBass', mode: 'level', target: 'symAxis', gain: 4, floor: 0, releaseMs: 0 })]);
        const player = (manager as unknown as { stemPlayer: { mutesMixAt(t: number): boolean } }).stemPlayer;
        let muted = false;
        player.mutesMixAt = () => muted;
        const step = (to: number) => { while (now < to) { now += 0.016; manager.tick(now * 1000); } };
        step(1);
        // no model separates: the stems are the mix's band stand-ins, the route moves with the mix
        expect(manager.drives.symAxis).toBeGreaterThan(0);
        muted = true;
        manager.state.stemListen.next({ drums: false, bass: true, other: false, vocals: false });
        step(2);
        // the mix is muted and nothing separated covers what is heard: silence, the route rests
        expect(manager.state.status.value.stemsSeparated).toBe(false);
        expect(manager.drives.symAxis).toBe(0);
        manager.dispose();
    });
});
