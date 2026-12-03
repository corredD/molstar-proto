/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioReactiveAnimationManager, AudioReactivePorts } from '../audio-reactive-animation';

/** the record tap: what is heard (the mix, the stems) reaches the speakers through one bus, and the recorder taps that bus */
describe('AudioReactiveAnimationManager record tap', () => {
    function setup() {
        const log: string[] = [];
        type Node = { name: string, connect(n: Node): void, disconnect(n?: Node): void };
        const node = (name: string, extra: object = {}): Node => ({
            name, ...extra,
            connect(n: Node) { log.push(`${name}->${n.name}`); },
            disconnect(n?: Node) { log.push(n ? `${name}-x-${n.name}` : `${name}-x-all`); },
        });
        const analyserOf = (name: string) => node(name, {
            fftSize: 2048, smoothingTimeConstant: 0, get frequencyBinCount() { return 1024; },
            getFloatTimeDomainData() { }, getByteFrequencyData() { },
        });
        let analysers = 0, delays = 0, gains = 0, recDestinations = 0;
        const stream = { id: 'rec-stream' };
        const ctx = {
            sampleRate: 48_000, currentTime: 0, state: 'running', destination: node('destination'),
            createAnalyser: () => analyserOf(++analysers === 1 ? 'analyser' : 'heard'),
            createMediaElementSource: () => node('source'),
            createDelay: () => node(`delay${++delays}`, { delayTime: { value: 0, setValueAtTime() { } } }),
            // made in order: the output bus, the mix gain, the stem player's four, the analysis's silent sink
            createGain: () => {
                const n = ++gains;
                return node(n === 1 ? 'bus' : n === 2 ? 'mix' : n <= 6 ? `stem${n - 3}` : 'sink', { gain: { value: 1 } });
            },
            createMediaStreamDestination: () => { recDestinations++; return node('rec', { stream }); },
            resume: async () => { }, close: async () => { },
        };
        const ports: AudioReactivePorts = { createContext: () => ctx as unknown as AudioContext, outputClock: () => ({ now: () => 0, latency: () => 0 }) };
        const audio = {
            src: 'fake://song', paused: true, ended: false, currentTime: 0,
            play: async () => { audio.paused = false; }, pause: () => { audio.paused = true; }, removeAttribute() { }, load() { },
        };
        const manager = new AudioReactiveAnimationManager({} as ConstructorParameters<typeof AudioReactiveAnimationManager>[0], ports);
        manager.state.audioPlayer.next(audio as unknown as HTMLAudioElement);
        return { manager, log, stream, recDestinations: () => recDestinations };
    }

    it('the mix gain and the stems reach the speakers only through the bus; the silent sink stays on the speakers', async () => {
        const { manager, log } = setup();
        await manager.play();
        expect(log).toContain('bus->destination');
        expect(log).toContain('mix->bus');
        for (let i = 0; i < 4; i++) {
            expect(log).toContain(`stem${i}->bus`);
            expect(log).toContain(`stem${i}->heard`);
            expect(log).not.toContain(`stem${i}->destination`);
        }
        expect(log).not.toContain('mix->destination');
        expect(log).toContain('sink->destination');
        expect(log.filter(l => l.endsWith('->destination'))).toEqual(['bus->destination', 'sink->destination']);
        manager.dispose();
    });

    it('recordStream: undefined before play; then one stream destination, tapped on the bus once, the same stream each call', async () => {
        const t = setup();
        expect(t.manager.recordStream()).toBeUndefined();
        expect(t.recDestinations()).toBe(0);
        await t.manager.play();
        expect(t.recDestinations()).toBe(0); // made only when asked for
        const a = t.manager.recordStream(), b = t.manager.recordStream();
        expect(a).toBe(t.stream);
        expect(b).toBe(a);
        expect(t.recDestinations()).toBe(1);
        expect(t.log.filter(l => l === 'bus->rec')).toEqual(['bus->rec']);
        // nothing else feeds the record destination: it records what the speakers play
        expect(t.log.filter(l => l.endsWith('->rec'))).toEqual(['bus->rec']);
        t.log.length = 0;
        t.manager.dispose();
        expect(t.log).toContain('rec-x-all');
        expect(t.log).toContain('bus-x-all');
    });
});
