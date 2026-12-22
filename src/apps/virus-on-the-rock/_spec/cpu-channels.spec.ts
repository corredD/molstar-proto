/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { Sphere3D } from '../../../mol-math/geometry/primitives/sphere3d';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import { Clip } from '../../../mol-util/clip';
import { Color } from '../../../mol-util/color';
import { ValueCell } from '../../../mol-util/value-cell';
import { getAudioReactivePreset, getPresetRoutes } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { kickTrack, runAudioPipeline } from '../../../mol-plugin-state/manager/_spec/audio-pipeline-helper';
import { createAudioRoute } from '../../../mol-plugin-state/manager/audio-routing';
import { getClipPlaneProps } from '../clip-plane';
import { CpuChannelDrives, CpuChannelRenderObject, CpuChannels, CpuChannelTarget } from '../cpu-channels';

/**
 * Characterization of the CPU channels as app.tsx ran them from `didDraw` at e5e30d568 (`updateAudioReactiveClips`,
 * `updateAudioCameraZoom`, `updateAudioCameraMotion`, `updateAudioOpacity`, `updateAudioBackground`). Expected values
 * are worked by hand from that code's constants; the clock starts at 10 s, since its timestamps start at 0 ms.
 */
const T = 10000;

/** an in-memory CpuChannelTarget: a camera looking down -z from 10 Å, a list of render objects, the call log */
class FakeTarget implements CpuChannelTarget {
    readonly calls: string[] = [];
    readonly camera = { fov: 0.8, position: Vec3.create(0, 0, 10), target: Vec3.create(0, 0, 0), up: Vec3.create(0, 1, 0) };
    background: Color | undefined = undefined;
    objects: CpuChannelRenderObject[] = [];

    getCamera() { this.calls.push('getCamera'); return this.camera; }
    setCameraFov(fov: number) { this.calls.push('setCameraFov'); this.camera.fov = fov; }
    setCameraPosition(position: Vec3) { this.calls.push('setCameraPosition'); Vec3.copy(this.camera.position, position); }
    setBackgroundColor(color: Color) { this.calls.push('setBackgroundColor'); this.background = color; }
    getRenderObjects() { this.calls.push('getRenderObjects'); return this.objects; }

    /** the camera's turn about its up axis (y), from its start on +z */
    get angle() { return Math.atan2(this.camera.position[0], this.camera.position[2]); }
}

function zeroDrives(): CpuChannelDrives {
    return { clipPosition: 0, clipSize: 0, cameraZoom: 0, cameraSpin: 0, cameraRock: 0, cameraStep: 0, cameraStepEach: 0, background: 0, opacity: 0 };
}

function setup() {
    const target = new FakeTarget();
    const drives = zeroDrives();
    const clock = { now: T };
    const clip = { enabled: false, scale: 1 };
    const bars = { value: -1 };
    const channels = new CpuChannels({
        drives: () => drives,
        clipEnabled: () => clip.enabled,
        clipScale: () => clip.scale,
        now: () => clock.now,
        target,
        bars: () => bars.value,
    });
    /** `n` frames, `ms` apart */
    const frames = (n: number, ms = 100) => {
        for (let i = 0; i < n; i++) {
            clock.now += ms;
            channels.update();
        }
    };
    return { target, drives, clock, clip, bars, channels, frames };
}

function renderObject(alpha = 1): CpuChannelRenderObject & { values: { alpha: ValueCell<number> } } {
    return {
        state: { visible: true, alphaFactor: 1, opaque: true, writeDepth: true },
        values: { alpha: ValueCell.create(alpha) },
    };
}

/** a render object with two clip objects: a plane at (1, 2, 3), normal +y, and a sphere of scale 2 at the origin */
function clipObject() {
    const values = {
        alpha: ValueCell.create(1),
        dClipObjectCount: ValueCell.create(2),
        uClipObjectType: ValueCell.create(new Int32Array([1, 2])),
        uClipObjectRotation: ValueCell.create(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1])),
        uClipObjectPosition: ValueCell.create(new Float32Array([1, 2, 3, 0, 0, 0])),
        uClipObjectScale: ValueCell.create(new Float32Array([1, 1, 1, 2, 2, 2])),
    };
    return { state: { visible: true, alphaFactor: 1, opaque: true, writeDepth: true }, values };
}

describe('cpu channels', () => {
    describe('camera zoom', () => {
        it('narrows the field of view by 0.08 per unit of drive, at most 0.3', () => {
            const { target, drives, frames } = setup();
            drives.cameraZoom = 2;
            frames(1);
            expect(target.camera.fov).toBeCloseTo(0.8 * 0.84, 6);
            drives.cameraZoom = 5;
            frames(1);
            expect(target.camera.fov).toBeCloseTo(0.8 * 0.7, 6);
        });

        it('gives the field of view back when its drive stops', () => {
            const { target, drives, frames } = setup();
            drives.cameraZoom = 2;
            frames(1);
            drives.cameraZoom = 0;
            frames(1);
            expect(target.camera.fov).toBe(0.8);
            target.calls.length = 0;
            frames(5);
            expect(target.calls).toEqual([]);
        });
    });

    describe('camera spin and rock', () => {
        it('spins 0.5 rad per second at a drive of 1', () => {
            const { target, drives, frames } = setup();
            drives.cameraSpin = 1;
            frames(1); // the first frame has no time step
            frames(10);
            expect(target.angle).toBeCloseTo(0.5, 5);
        });

        it('rocks 0.25 rad per unit of drive over a 4 s period', () => {
            const { target, drives, frames } = setup();
            drives.cameraRock = 2;
            frames(1);
            frames(10);
            expect(target.angle).toBeCloseTo(0.5, 5);
            frames(10);
            expect(target.angle).toBeCloseTo(0, 5);
            frames(10);
            expect(target.angle).toBeCloseTo(-0.5, 5);
            frames(10);
            expect(target.angle).toBeCloseTo(0, 5);
        });

        it('steps the camera a quarter turn on every 16th rise of its drive, eased over 1.6 s (no tempo lock, no section: the old step)', () => {
            const { target, drives, frames } = setup();
            const rise = () => {
                drives.cameraStep = 1;
                frames(1);
                drives.cameraStep = 0;
                frames(4);
            };
            for (let i = 0; i < 15; i++) rise();
            expect(target.calls).not.toContain('setCameraPosition');
            rise();
            frames(16);
            expect(target.angle).toBeCloseTo(Math.PI / 4, 5);
            for (let i = 0; i < 15; i++) rise();
            frames(20);
            expect(target.angle).toBeCloseTo(Math.PI / 4, 5);
            rise();
            frames(20);
            expect(target.angle).toBeCloseTo(Math.PI / 2, 5);
        });

        it('with a tempo lock the step counts bars: the turn starts on the frame bar 4 begins, rises are not counted', () => {
            const { target, drives, bars, frames } = setup();
            drives.cameraStep = 0.5;
            // the lock comes at bar 0 (no turn), a bar is 2 s
            bars.value = 0;
            frames(1);
            for (let b = 1; b <= 3; b++) {
                frames(19);
                bars.value = b;
                frames(1);
            }
            frames(19);
            expect(target.calls).not.toContain('setCameraPosition');
            // bar 4 starts: the camera moves on that very frame
            bars.value = 4;
            frames(1);
            expect(target.calls).toContain('setCameraPosition');
            expect(target.angle).toBeGreaterThan(0);
            frames(16);
            expect(target.angle).toBeCloseTo(Math.PI / 4, 5);
            // rises of the drive count for nothing while locked
            for (let i = 0; i < 20; i++) { drives.cameraStep = 1; frames(1); drives.cameraStep = 0; frames(4); }
            frames(20);
            expect(target.angle).toBeCloseTo(Math.PI / 4, 5);
        });

        it('with a tempo lock and the route off (no drive), the bars turn nothing; the lock lost, rises count again', () => {
            const { target, drives, bars, frames } = setup();
            bars.value = 0;
            frames(1);
            for (let b = 1; b <= 8; b++) { bars.value = b; frames(20); }
            expect(target.calls).not.toContain('setCameraPosition');
            bars.value = -1;
            frames(1);
            const rise = () => { drives.cameraStep = 1; frames(1); drives.cameraStep = 0; frames(4); };
            for (let i = 0; i < 16; i++) rise();
            frames(20);
            expect(target.angle).toBeCloseTo(Math.PI / 4, 5);
        });

        it('with a tempo lock, a route switched off stops the turns (after 2.5 s)', () => {
            const { target, drives, bars, frames } = setup();
            drives.cameraStep = 1;
            bars.value = 0;
            frames(1);
            for (let b = 1; b <= 3; b++) { bars.value = b; frames(20); }
            drives.cameraStep = 0;
            frames(30);
            for (let b = 4; b <= 12; b++) { bars.value = b; frames(20); }
            expect(target.calls).not.toContain('setCameraPosition');
        });

        it('Camera step (every rise) turns the camera on each rise of its drive, and rests between', () => {
            const { target, drives, frames } = setup();
            drives.cameraStepEach = 1;
            frames(1);
            drives.cameraStepEach = 0;
            frames(20);
            expect(target.angle).toBeCloseTo(Math.PI / 4, 5);
            // a held drive is one rise; resting it re-arms
            drives.cameraStepEach = 1;
            frames(30);
            drives.cameraStepEach = 0;
            frames(20);
            expect(target.angle).toBeCloseTo(Math.PI / 2, 5);
            frames(30);
            expect(target.angle).toBeCloseTo(Math.PI / 2, 5);
        });

        it('Phrase Tour on a quiet-loud-quiet-loud tone: the camera turns once at each drop, not at the start, and rests between', () => {
            const sr = 44100, level = [0.05, 0.5, 0.05, 0.5];
            const samples = new Float32Array(sr * 80);
            for (let i = 0; i < samples.length; i++) samples[i] = level[Math.floor(i / (20 * sr))] * Math.sin(2 * Math.PI * 440 * i / sr);
            const preset = getAudioReactivePreset('phrase-tour');
            const trace = runAudioPipeline({ name: 'drops', sampleRate: sr, samples }, getPresetRoutes(preset), { analysis: preset.analysis, beatThreshold: 1.1, frameMs: 1000 / 60 });
            const { target, drives, frames } = setup();
            const turns: number[] = [];
            let still = 1000;
            for (let i = 0; i < trace.count; i++) {
                drives.cameraStep = trace.drives.cameraStep[i];
                drives.cameraStepEach = trace.drives.cameraStepEach[i];
                target.calls.length = 0;
                // the camera spin and rock are not under test: only the step moves, so any position call is a turn
                drives.cameraSpin = 0;
                drives.cameraRock = 0;
                frames(1, 1000 / 60);
                if (target.calls.includes('setCameraPosition')) { if (still > 120) turns.push(trace.timeMs[i] / 1000); still = 0; } else still++;
            }
            expect(turns).toHaveLength(2);
            expect(turns[0]).toBeGreaterThan(20); expect(turns[0]).toBeLessThan(23);
            expect(turns[1]).toBeGreaterThan(60); expect(turns[1]).toBeLessThan(63);
            expect(target.angle).toBeCloseTo(Math.PI / 2, 3);
        });

        it('counts rises within 400 ms of the last counted one only once', () => {
            const { target, drives, frames } = setup();
            for (let i = 0; i < 16; i++) {
                drives.cameraStep = 1;
                frames(1);
                drives.cameraStep = 0;
                frames(2);
            }
            frames(20);
            expect(target.calls).not.toContain('setCameraPosition');
        });
    });

    describe('background flash', () => {
        it('moves 0.3 of the way to the flash colour per unit of drive, at most 0.6', () => {
            const one = setup();
            one.drives.background = 1;
            one.frames(1);
            // 0x09111a toward 0xe8eef4 by 0.3, each channel truncated
            expect(one.target.background).toBe(0x4b535b);

            const five = setup();
            five.drives.background = 5;
            five.frames(1);
            expect(five.target.background).toBe(0x8e959c);
        });

        it('holds a new flash back until 400 ms after the last', () => {
            const { target, drives, frames } = setup();
            drives.background = 1;
            frames(1); // +100: flash
            drives.background = 0;
            frames(1); // +200: back to the base colour
            expect(target.background).toBe(0x09111a);
            drives.background = 1;
            target.calls.length = 0;
            frames(2); // +300, +400: held back
            expect(target.calls).toEqual([]);
            frames(1); // +500: 400 ms after the flash
            expect(target.background).toBe(0x4b535b);
        });
    });

    describe('opacity', () => {
        it('fades 0.4 per unit of drive, never below 0.15, and gives 1 back', () => {
            const { target, drives, frames } = setup();
            const a = renderObject(), b = renderObject();
            target.objects = [a, b];
            drives.opacity = 1;
            frames(1);
            expect(a.state.alphaFactor).toBeCloseTo(0.6, 6);
            expect(a.state.opaque).toBe(false);
            expect(a.state.writeDepth).toBe(false);
            drives.opacity = 3;
            frames(1);
            expect(b.state.alphaFactor).toBe(0.15);
            drives.opacity = 0;
            frames(1);
            expect(a.state).toEqual({ visible: true, alphaFactor: 1, opaque: true, writeDepth: true });
            expect(b.state.alphaFactor).toBe(1);
        });

        it('forgets an object removed while faded', () => {
            const { target, drives, frames } = setup();
            const a = renderObject(), b = renderObject();
            target.objects = [a, b];
            drives.opacity = 1;
            frames(1);
            target.objects = [a];
            drives.opacity = 0;
            frames(1);
            expect(a.state.alphaFactor).toBe(1);
            expect(b.state.alphaFactor).toBeCloseTo(0.6, 6);
            target.calls.length = 0;
            frames(1);
            expect(target.calls).toEqual([]);
        });
    });

    describe('clip', () => {
        it('moves a plane 50 Å along its normal per unit of drive and grows a sphere by the size drive', () => {
            const { target, drives, clip, frames } = setup();
            const ro = clipObject();
            target.objects = [ro];
            clip.enabled = true;
            drives.clipPosition = 1;
            frames(1);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([1, 52, 3, 0, 0, 0]);
            expect(Array.from(ro.values.uClipObjectScale.ref.value)).toEqual([1, 1, 1, 2, 2, 2]);
            drives.clipPosition = 0;
            drives.clipSize = 0.5;
            clip.scale = 2;
            frames(1);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([1, 2, 3, 0, 0, 0]);
            expect(Array.from(ro.values.uClipObjectScale.ref.value)).toEqual([1, 1, 1, 4, 4, 4]);
        });

        // the bass pushed the plane the wrong way across X and Z and the whole virus was cut away (2026-12-21)
        for (const [axis, normal] of [['x', [1, 0, 0]], ['y', [0, 1, 0]], ['z', [0, 0, 1]]] as const) for (const invert of [false, true]) {
            it(`moves the Clipping card's ${axis} plane${invert ? ', flipped,' : ''} toward the side it cuts: the cut closes`, () => {
                const { target, drives, clip, frames } = setup();
                const plane = Clip.getClip(getClipPlaneProps({ axis, offset: 0, invert }, Sphere3D.create(Vec3.create(0, 0, 0), 100))).objects;
                const ro = clipObject();
                ro.values.dClipObjectCount.ref.value = 1;
                Object.assign(ro.values, {
                    uClipObjectType: ValueCell.create(new Int32Array(plane.type)),
                    uClipObjectInvert: ValueCell.create(plane.invert),
                    uClipObjectRotation: ValueCell.create(new Float32Array(plane.rotation)),
                    uClipObjectPosition: ValueCell.create(new Float32Array(plane.position)),
                });
                target.objects = [ro];
                clip.enabled = true;
                drives.clipPosition = 1;
                frames(1);
                // the shader cuts the + side of the normal, the - side when inverted
                const p = ro.values.uClipObjectPosition.ref.value, side = invert ? -1 : 1;
                for (let i = 0; i < 3; i++) expect(p[i]).toBeCloseTo(side * normal[i] * 50, 3);
            });
        }

        it('puts the clip objects back once when its drives stop, then rests', () => {
            const { target, drives, clip, frames } = setup();
            const ro = clipObject();
            target.objects = [ro];
            clip.enabled = true;
            drives.clipPosition = 1;
            frames(1);
            drives.clipPosition = 0;
            frames(1);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([1, 2, 3, 0, 0, 0]);
            target.calls.length = 0;
            frames(5);
            expect(target.calls).toEqual([]);
        });

        it('puts back an object hidden while moved, so it shows at its base values at rest', () => {
            const { target, drives, clip, frames } = setup();
            const ro = clipObject();
            target.objects = [ro];
            clip.enabled = true;
            drives.clipPosition = 1;
            frames(1);
            ro.state.visible = false;
            drives.clipPosition = 0;
            frames(1);
            ro.state.visible = true;
            frames(1);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([1, 2, 3, 0, 0, 0]);
        });

        it('gives the clip objects their first values back when turned off', () => {
            const { target, drives, clip, channels, frames } = setup();
            const ro = clipObject();
            target.objects = [ro];
            clip.enabled = true;
            drives.clipPosition = 1;
            frames(1);
            clip.enabled = false;
            channels.setClipEnabled(false);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([1, 2, 3, 0, 0, 0]);
        });

        it('takes a clip object the app changed while it runs as the new base (the clip plane card moved the plane)', () => {
            const { target, drives, clip, frames } = setup();
            const ro = clipObject();
            target.objects = [ro];
            clip.enabled = true;
            drives.clipPosition = 1;
            frames(1);
            // a representation update writes fresh arrays (geometry/base.ts updateValues)
            ValueCell.update(ro.values.uClipObjectPosition, new Float32Array([5, 6, 7, 0, 0, 0]));
            ValueCell.update(ro.values.uClipObjectScale, new Float32Array([1, 1, 1, 2, 2, 2]));
            frames(1);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([5, 56, 7, 0, 0, 0]);
            drives.clipPosition = 0;
            frames(1);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([5, 6, 7, 0, 0, 0]);
        });

        it('keeps a clip object the app changed when turned off, rather than putting back the old one', () => {
            const { target, drives, clip, channels, frames } = setup();
            const ro = clipObject();
            target.objects = [ro];
            clip.enabled = true;
            drives.clipPosition = 1;
            frames(1);
            ValueCell.update(ro.values.uClipObjectPosition, new Float32Array([5, 6, 7, 0, 0, 0]));
            clip.enabled = false;
            channels.setClipEnabled(false);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([5, 6, 7, 0, 0, 0]);
        });

        it('after a frame that threw while writing back, writes the base values back on the next one', () => {
            const { target, drives, clip, channels, frames } = setup();
            const ro = clipObject();
            target.objects = [ro];
            clip.enabled = true;
            drives.clipPosition = 1;
            frames(1);
            drives.clipPosition = 0;
            const getRenderObjects = target.getRenderObjects;
            target.getRenderObjects = () => { throw new Error('lost context'); };
            expect(() => channels.update()).toThrow('lost context');
            target.getRenderObjects = getRenderObjects;
            frames(1);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([1, 2, 3, 0, 0, 0]);
        });

        it('rests on a paused song: a clip route releases to exactly 0, one pass writes the base values back, then no call (TODO 13)', () => {
            const route = createAudioRoute({ enabled: true, source: 'stemDrums', mode: 'onset', target: 'clipPosition', gain: 6.5, floor: 0, releaseMs: 260 });
            const trace = runAudioPipeline(kickTrack(), [route], { analysis: getAudioReactivePreset('drums-bass-burst').analysis, paused: [[3, 10]], durationS: 8 });
            const { target, drives, clip, frames } = setup();
            const ro = clipObject();
            target.objects = [ro];
            clip.enabled = true;
            const pausedAt = trace.paused.indexOf(1);
            const passes: number[] = [];
            for (let i = 0; i < trace.count; i++) {
                drives.clipPosition = trace.drives.clipPosition[i];
                target.calls.length = 0;
                frames(1, 16);
                if (i >= pausedAt && target.calls.length) passes.push(i);
            }
            // the release passes, then the one that writes back, then nothing until the end of the run
            const last = passes[passes.length - 1];
            expect(trace.drives.clipPosition[last]).toBe(0);
            expect(trace.drives.clipPosition[last - 1]).toBeGreaterThan(0);
            expect(last).toBeLessThan(trace.count - 60);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([1, 2, 3, 0, 0, 0]);
        });

        it('skips hidden objects', () => {
            const { target, drives, clip, frames } = setup();
            const ro = clipObject();
            ro.state.visible = false;
            target.objects = [ro];
            clip.enabled = true;
            drives.clipPosition = 1;
            frames(1);
            expect(Array.from(ro.values.uClipObjectPosition.ref.value)).toEqual([1, 2, 3, 0, 0, 0]);
        });
    });

    describe('guards', () => {
        it('at rest (drives 0, clip on) makes no target call', () => {
            const { target, clip, frames } = setup();
            target.objects = [clipObject(), renderObject()];
            clip.enabled = true;
            frames(50, 16);
            expect(target.calls).toEqual([]);
        });

        it('after a frame that threw, reads the render objects again', () => {
            const { target, drives, clip, channels, frames } = setup();
            target.objects = [clipObject()];
            clip.enabled = true;
            drives.clipPosition = 1;
            drives.background = 1;
            target.setBackgroundColor = () => { throw new Error('lost context'); };
            expect(() => channels.update()).toThrow('lost context');
            // the next frame's list: a new object, which the clip pass must move
            const added = clipObject();
            target.objects = [added];
            frames(1);
            expect(Array.from(added.values.uClipObjectPosition.ref.value)).toEqual([1, 52, 3, 0, 0, 0]);
        });

        it('reads the render objects once a frame', () => {
            const { target, drives, clip, frames } = setup();
            target.objects = [clipObject(), renderObject()];
            clip.enabled = true;
            drives.clipPosition = 1;
            drives.opacity = 1;
            frames(3);
            expect(target.calls.filter(c => c === 'getRenderObjects').length).toBe(3);
        });

        /**
         * The clip and opacity passes at n and 4n render objects, counted in reads of a render object's `state` and
         * `values` and of the list's items (not wall time): linear grows 4x; the quadratic control, over the same
         * counter, grows 16x
         */
        it('scans render objects once a frame: n to 4n grows linearly, with a quadratic control', () => {
            const counter = { reads: 0 };
            const counted = (n: number) => {
                const out: CpuChannelRenderObject[] = [];
                for (let i = 0; i < n; i++) {
                    const ro = clipObject();
                    out.push({
                        get state() { counter.reads += 1; return ro.state; },
                        get values() { counter.reads += 1; return ro.values; },
                    });
                }
                // index reads of the list count too, so a lookup in it (includes, indexOf, find) inside the scan shows
                return new Proxy(out, {
                    get(list, key, receiver) {
                        if (typeof key === 'string' && /^\d+$/.test(key)) counter.reads += 1;
                        return Reflect.get(list, key, receiver);
                    },
                });
            };
            const readsPerFrame = (n: number) => {
                const { target, drives, clip, frames } = setup();
                target.objects = counted(n);
                clip.enabled = true;
                drives.clipPosition = 1;
                drives.opacity = 1;
                frames(2); // warm-up: the clip base states are captured, the objects faded
                counter.reads = 0;
                frames(1);
                return counter.reads;
            };
            const quadratic = (n: number) => {
                const objects = counted(n);
                counter.reads = 0;
                for (const a of objects) for (const b of objects) if (a.state.visible && b.state.visible) continue;
                return counter.reads;
            };
            const n = 50;
            const linear = readsPerFrame(4 * n) / readsPerFrame(n);
            const control = quadratic(4 * n) / quadratic(n);
            expect(linear).toBeGreaterThan(3);
            expect(linear).toBeLessThan(8);
            expect(control).toBeGreaterThan(12);
        });
    });
});
