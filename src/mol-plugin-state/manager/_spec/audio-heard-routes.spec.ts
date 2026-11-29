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
        const analyser = {
            fftSize: 2048, smoothingTimeConstant: 0,
            get frequencyBinCount() { return this.fftSize / 2; },
            connect() { }, disconnect() { },
            getFloatTimeDomainData(out: Float32Array) { for (let i = 0; i < out.length; i++) out[i] = i % 2 ? 0.3 : -0.3; },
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
        let now = 0;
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

        step(1);
        expect(manager.drives.symAxis).toBeGreaterThan(0);
        // the speaker is on, the first chunk not yet heard: the mix is heard, the route lives
        listening = true;
        manager.state.stemListen.next({ drums: true, bass: false, other: false, vocals: false });
        step(4);
        expect(manager.drives.symAxis).toBeGreaterThan(0);
        step(5.5);
        expect(manager.drives.symAxis).toBe(0);
        // all off: the mix is back, the route too
        listening = false;
        manager.state.stemListen.next({ drums: false, bass: false, other: false, vocals: false });
        step(6);
        expect(manager.drives.symAxis).toBeGreaterThan(0);
        manager.dispose();
    });
});
