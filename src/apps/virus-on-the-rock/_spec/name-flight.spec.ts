/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { Mat4 } from '../../../mol-math/linear-algebra/3d/mat4';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../../../mol-math/linear-algebra/3d/vec4';
import { common_animation } from '../../../mol-gl/shader/chunks/common-animation.glsl';
import { nameGlyphKeys, type AlphabetFile } from '../alphabet';
import { barSeconds, fileStem, GreetingEverySeconds, GreetingText, NameFlight, NameHoldBars, NameNotYet, NameRepeatSeconds, NameTopEdge, pickModelName, planName, type NameFlightPorts, type NameLetters, type NameStage, type PlannedLetter } from '../name-flight';

/** the shader's applyFly (common-animation.glsl.ts) in TypeScript: the offset from the rest pose at the time t */
function applyFly(from: Vec4, to: Vec4, leg: number, t: number): Vec3 {
    if (leg <= 0) return Vec3();
    const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
    const arrive = smooth((t - from[3]) / leg), leave = smooth((t - to[3]) / leg);
    return Vec3.create(from[0] * (1 - arrive) + to[0] * leave, from[1] * (1 - arrive) + to[1] * leave, from[2] * (1 - arrive) + to[2] * leave);
}

const size = () => ({ width: 60, height: 80 });

function stage(over: Partial<NameStage> = {}): NameStage {
    return { center: Vec3.create(100, 0, 0), radius: 200, frame: 260, right: Vec3.create(1, 0, 0), up: Vec3.create(0, 1, 0), aspect: 2, ...over };
}

describe('the flight (the shader\'s math, mirrored)', () => {
    it('is the GLSL this mirrors', () => {
        expect(common_animation).toContain('float arrive = smoothstep(0.0, 1.0, (uTime - uFlyFrom.w) / uFlyLeg);');
        expect(common_animation).toContain('transform[3].xyz += uFlyFrom.xyz * (1.0 - arrive) + uFlyTo.xyz * leave;');
    });

    it('starts at `from`, rests at the slot from a leg after it leaves until it leaves again, ends at `to`', () => {
        const plan = planName(['A', 'B', 'C'], size, stage(), 2)!;
        for (const l of plan.letters) {
            expect(Vec3.distance(applyFly(l.from, l.to, plan.leg, l.from[3] - 0.01), Vec3.create(l.from[0], l.from[1], l.from[2]))).toBeLessThan(1e-9);
            expect(Vec3.magnitude(applyFly(l.from, l.to, plan.leg, l.from[3] + plan.leg))).toBeLessThan(1e-9);
            expect(Vec3.magnitude(applyFly(l.from, l.to, plan.leg, l.to[3]))).toBeLessThan(1e-9);
            expect(Vec3.distance(applyFly(l.from, l.to, plan.leg, l.to[3] + plan.leg), Vec3.create(l.to[0], l.to[1], l.to[2]))).toBeLessThan(1e-9);
            // every letter is out by the end of the name
            expect(l.to[3] + plan.leg).toBeLessThanOrEqual(plan.duration + 1e-9);
        }
        // held for the hold bars, the first letter first
        expect(plan.letters[0].to[3] - (plan.letters[0].from[3] + plan.leg)).toBeGreaterThanOrEqual(NameHoldBars * 2);
        expect(plan.letters[1].from[3]).toBeGreaterThan(plan.letters[0].from[3]);
    });
});

describe('planName', () => {
    it('stands above the scene, centred on it, at real size (Ludo, 2026-12-01: the name on top)', () => {
        const s = stage({ frame: 400 });
        const plan = planName(['A', 'B'], size, s, 2)!;
        for (const l of plan.letters) {
            // its baseline above the scene's top
            expect(l.pose[13]).toBeGreaterThanOrEqual(s.center[1] + NameTopEdge * s.radius - 1e-6);
            expect(Mat4.getMaxScaleOnAxis(l.pose)).toBeCloseTo(1, 6);
            expect(Mat4.determinant(l.pose)).toBeCloseTo(1, 6);
        }
        // centred on the scene's centre, left to right
        const xs = plan.letters.map(l => l.pose[12]);
        expect((Math.min(...xs) - 30 + Math.max(...xs) + 30) / 2).toBeCloseTo(s.center[0], 6);
        // and inside the frame's top
        expect(plan.letters[0].pose[13] + 80).toBeLessThanOrEqual(s.center[1] + s.frame + 1e-6);
        expect(plan.frame).toBeUndefined();
    });

    it('flies along right and up only: no depth, so near and far never cut it', () => {
        const s = stage({ right: Vec3.normalize(Vec3(), Vec3.create(1, 0, -1)), up: Vec3.create(0, 1, 0) });
        const view = Vec3.cross(Vec3(), s.up, s.right);
        const plan = planName(['A', 'B', ' ', 'C'], size, s, 2)!;
        for (const l of plan.letters) {
            expect(Math.abs(Vec3.dot(Vec3.create(l.from[0], l.from[1], l.from[2]), view))).toBeLessThan(1e-9);
            expect(Math.abs(Vec3.dot(Vec3.create(l.to[0], l.to[1], l.to[2]), view))).toBeLessThan(1e-9);
        }
    });

    it('starts and ends off the frame', () => {
        const s = stage();
        const plan = planName(['A'], size, s, 2)!;
        const halfWidth = s.frame * s.aspect;
        expect(plan.letters[0].pose[12] + plan.letters[0].from[0] - 30 - s.center[0]).toBeGreaterThan(halfWidth);
        expect(plan.letters[0].pose[13] + plan.letters[0].to[1] - s.center[1]).toBeGreaterThan(s.frame);
    });

    it('wraps a long name to the width of the frame, between words', () => {
        const s = stage({ aspect: 1.5 });
        const band = 2 * s.frame * s.aspect * 0.9;
        const plan = planName('ABCDEFGH ABCDEFGH ABCDEFGH'.split(''), size, s, 2)!;
        expect(plan.width).toBeLessThanOrEqual(band);
        expect(new Set(plan.letters.map(l => l.pose[13])).size).toBeGreaterThan(1);
    });

    it('is nothing for an empty scene or name', () => {
        expect(planName([], size, stage(), 2)).toBeUndefined();
        expect(planName(['A'], size, stage({ radius: 0 }), 2)).toBeUndefined();
    });
});

describe('planName on a small scene (a single protein)', () => {
    const alphabet = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../alphabet/protein-alphabet.json'), 'utf8')) as AlphabetFile;
    const real = (k: string) => alphabet.letters[k];

    it('asks the camera to frame the scene and the name once, so every letter is in view and its depth inside the frame', () => {
        for (const [name, r] of [['CRAMBIN', 15], ['UBQ', 18], ['PARKOUR JR', 30], ['TBSV', 60], ['NIPAH', 100]] as const) {
            const s = stage({ center: Vec3.create(0, 0, 0), radius: r, frame: 1.3 * r, aspect: 16 / 9 });
            const plan = planName(nameGlyphKeys(name), real, s, 2)!;
            expect(plan.frame).toBeDefined();
            const f = plan.frame!;
            const halfHeight = f.radius, halfWidth = f.radius * s.aspect;
            for (const l of plan.letters) {
                const g = real(l.key);
                // the letter's box (its centre x, baseline y, width, height, depth) is inside the framed sphere's view
                const x = l.pose[12] - f.center[0], y = l.pose[13] - f.center[1];
                expect(Math.abs(x) + g.width / 2).toBeLessThanOrEqual(halfWidth + 1e-6);
                expect(y).toBeGreaterThanOrEqual(-halfHeight - 1e-6);
                expect(y + g.height).toBeLessThanOrEqual(halfHeight + 1e-6);
                // the near plane is the framed radius in front of its centre: the letter's front is behind it
                expect(g.depth / 2).toBeLessThan(f.radius);
            }
            // the scene stays in the frame too
            expect(Vec3.distance(f.center, s.center) + r).toBeLessThanOrEqual(f.radius + 1e-6);
        }
    });

    it('frames a capsid and the name above it once, and leaves the camera alone when the frame has room above', () => {
        const tight = stage({ center: Vec3.create(0, 0, 0), radius: 170, frame: 1.3 * 170, aspect: 16 / 9 });
        expect(planName(nameGlyphKeys('TBSV'), real, tight, 2)!.frame).toBeDefined();
        const roomy = stage({ center: Vec3.create(0, 0, 0), radius: 170, frame: 2 * 170, aspect: 16 / 9 });
        expect(planName(nameGlyphKeys('TBSV'), real, roomy, 2)!.frame).toBeUndefined();
    });
});

describe('the name of a model', () => {
    it('is the catalog\'s, else a short title, else the ID or the file name', () => {
        expect(pickModelName('TBSV', 'TOMATO BUSHY STUNT VIRUS', '2TBV')).toBe('TBSV');
        expect(pickModelName(void 0, 'CRAMBIN', '1CRN')).toBe('CRAMBIN');
        expect(pickModelName(void 0, 'TOMATO BUSHY STUNT VIRUS', '2TBV')).toBe('2TBV');
        expect(pickModelName(void 0, void 0, 'nipah')).toBe('nipah');
        expect(pickModelName(void 0, '1234', '2TBV')).toBe('1234');
        expect(pickModelName(void 0, '13', '2TBV')).toBe('2TBV');
    });

    it('of a file drops its extensions', () => {
        expect(fileStem('nipah.bcif')).toBe('nipah');
        expect(fileStem('2tbv.cif.gz')).toBe('2tbv');
        expect(fileStem('noext')).toBe('noext');
    });

    it('waits a bar of 4 beats at the tempo, 2 s without one, within 1.2-4 s', () => {
        expect(barSeconds(120)).toBe(2);
        expect(barSeconds(0)).toBe(2);
        expect(barSeconds(300)).toBe(1.2);
        expect(barSeconds(30)).toBe(4);
    });
});

type Shown = { letters: ReadonlyArray<PlannedLetter>, flights: Map<number, [Vec4, Vec4, number]>, removed: boolean };

function makePorts(over: Partial<NameFlightPorts> = {}) {
    const shown: Shown[] = [];
    let draws = 0;
    const ports: NameFlightPorts = {
        glyphSizes: async () => new Map([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), 'D6', 'D9'].map(k => [k, size()])),
        stage: () => stage(),
        barSeconds: () => 2,
        show: async letters => {
            const s: Shown = { letters, flights: new Map(), removed: false };
            shown.push(s);
            const handle: NameLetters = {
                fly: (i, from, to, leg) => s.flights.set(i, [Vec4.clone(from), Vec4.clone(to), leg]),
                remove: () => { s.removed = true; },
            };
            return handle;
        },
        random: () => 0.5,
        requestDraw: () => { draws++; },
        nextDraw: async () => { },
        frame: () => { },
        ...over,
    };
    return { ports, shown, draws: () => draws };
}

describe('NameFlight', () => {
    it('shows the letters waiting off the frame, and starts them at the first draw, on the shaders\' clock', async () => {
        const { ports, shown, draws } = makePorts();
        const flight = new NameFlight(ports);
        await flight.show('Polio');
        expect(shown.length).toBe(1);
        expect(shown[0].letters.map(l => l.key).join('')).toBe('POLIO');
        expect(shown[0].flights.size).toBe(0);
        expect(draws()).toBe(1);
        flight.update(100);
        expect(shown[0].flights.size).toBe(5);
        const [from, to, leg] = shown[0].flights.get(0)!;
        expect(from[3]).toBe(100);
        expect(to[3]).toBeGreaterThan(100);
        expect(leg).toBe(2);
        // the flight is written once
        flight.update(101);
        expect(shown[0].flights.get(0)![0][3]).toBe(100);
        expect(from[3]).toBeLessThan(NameNotYet);
    });

    it('asks a draw a frame while it flies, and removes the name once it has flown out', async () => {
        const { ports, shown, draws } = makePorts();
        const flight = new NameFlight(ports);
        await flight.show('AB');
        flight.update(10);
        const before = draws();
        flight.update(11);
        expect(draws()).toBe(before + 1);
        expect(flight.isShown).toBe(true);
        // the clock moves at most a frame's clamped step (33 ms) at a time
        for (let t = 11; t <= 10 + 14 + 0.5; t += 0.5) flight.update(t);
        expect(shown[0].removed).toBe(true);
        expect(flight.isShown).toBe(false);
        const after = draws();
        flight.update(30);
        expect(draws()).toBe(after);
    });

    it('comes back every minute from its last start, and not after a Clear scene (Ludo, 2026-12-01)', async () => {
        const { ports, shown } = makePorts();
        const flight = new NameFlight(ports);
        await flight.show('AB');
        for (let t = 10; t <= 30; t += 0.5) flight.update(t);
        expect(flight.isShown).toBe(false);
        flight.update(10 + NameRepeatSeconds - 0.5);
        expect(shown.length).toBe(1);
        flight.update(10 + NameRepeatSeconds);
        await new Promise(r => setTimeout(r, 0));
        expect(shown.length).toBe(2);
        expect(shown[1].letters.map(l => l.key).join('')).toBe('AB');
        // its next start is the clock at its first draw; a minute after it, again
        flight.update(71);
        expect(shown[1].flights.get(0)![0][3]).toBe(71);
        for (let t = 71.5; t <= 95; t += 0.5) flight.update(t);
        flight.clear();
        flight.update(71 + NameRepeatSeconds + 1);
        await new Promise(r => setTimeout(r, 0));
        expect(shown.length).toBe(2);
    });

    it('puts each word of a name on a line of its own: Machinery of Life on three, Tomato bushy stunt on three, Phage MS2 on two (Ludo, 2026-12-01)', async () => {
        for (const [name, lines] of [['Machinery of Life', 3], ['Phage MS2', 2], ['Poliovirus', 1], ['Tomato bushy stunt', 3]] as const) {
            const { ports, shown } = makePorts({ stage: () => stage({ frame: 4000 }) });
            await new NameFlight(ports).show(name);
            expect(new Set(shown[0].letters.map(l => l.pose[13])).size).toBe(lines);
        }
    });

    it('never cuts a word between its letters: a word wider than the frame stays on one line, and the camera frames it', async () => {
        const framed: number[] = [];
        const { ports, shown } = makePorts({ stage: () => stage({ radius: 50, frame: 65 }), frame: (_, r) => { framed.push(r); } });
        await new NameFlight(ports).show('Poliovirus');
        expect(new Set(shown[0].letters.map(l => l.pose[13])).size).toBe(1);
        expect(framed.length).toBe(1);
    });

    it('greets once an hour at a random moment: AUTINLAB, SCRIPPS, 2026 BY LUDO on three lines, then the model\'s name again (Ludo, 2026-12-01)', async () => {
        const { ports, shown } = makePorts({ stage: () => stage({ frame: 2000 }) });
        const flight = new NameFlight(ports);
        await flight.show('AB');
        const tick = async (t: number) => { flight.update(t); await new Promise(r => setTimeout(r, 0)); };
        await tick(10);
        // random 0.5: half an hour into the first hour
        for (let t = 10.5; t < 10 + 0.5 * GreetingEverySeconds; t += 30) await tick(t);
        expect(shown.every(x => x.letters.map(l => l.key).join('') !== 'AUTINLABSCRIPPSZOD6BYLUDO')).toBe(true);
        // it waits for the name in flight (the minute's), if any, to fly out
        for (let t = 10 + 0.5 * GreetingEverySeconds; t < 10 + 0.5 * GreetingEverySeconds + 20; t += 0.5) {
            await tick(t);
            if (shown[shown.length - 1].letters.length > 2) break;
        }
        const greeting = shown[shown.length - 1];
        expect(greeting.letters.map(l => l.key).join('')).toBe('AUTINLABSCRIPPSZOZD6BYLUDO');
        expect(new Set(greeting.letters.map(l => l.pose[13])).size).toBe(3);
        // the model's name comes back after it, the greeting not again within the hour
        const n = shown.length;
        for (let t = 10 + 0.5 * GreetingEverySeconds + 1; t < 10 + 1.4 * GreetingEverySeconds; t += 1) flight.update(t);
        await new Promise(r => setTimeout(r, 0));
        const after = shown.slice(n).map(x => x.letters.map(l => l.key).join(''));
        expect(after.length).toBeGreaterThan(0);
        expect(after.every(k => k === 'AB')).toBe(true);
        expect(GreetingText.split('\n').length).toBe(3);
    });

    it('keeps its progress when the shaders\' clock jumps ahead (a synchronous tick) or back to 0 (a restarted loop)', async () => {
        const { ports, shown } = makePorts();
        const flight = new NameFlight(ports);
        await flight.show('AB');
        for (let t = 10; t <= 14; t += 0.5) flight.update(t);
        // 4 s in, the clock jumps 20 s ahead: the name is still in its hold, its times moved with the clock
        flight.update(34);
        expect(flight.isShown).toBe(true);
        expect(shown[0].flights.get(0)![0][3]).toBeCloseTo(30, 6);
        // then back to 0: the same
        flight.update(0.5);
        expect(flight.isShown).toBe(true);
        expect(shown[0].flights.get(0)![0][3]).toBeCloseTo(0.5 - 4, 6);
        // and it ends when its 14 s are up on the new clock
        for (let t = 1; t <= 10; t += 0.5) flight.update(t);
        expect(flight.isShown).toBe(true);
        flight.update(10.6);
        expect(flight.isShown).toBe(false);
    });

    it('shows the name of the load that started last, and none after a Clear scene during the load', async () => {
        const { ports, shown } = makePorts();
        const flight = new NameFlight(ports);
        const a = flight.beginLoad();
        const b = flight.beginLoad();
        await flight.show('BB', b);
        await flight.show('AAA', a);
        expect(shown.map(x => x.letters.length)).toEqual([2]);
        expect(flight.isShown).toBe(true);
        const c = flight.beginLoad();
        flight.clear();
        await flight.show('CC', c);
        expect(shown.length).toBe(1);
        expect(flight.isShown).toBe(false);
    });

    it('reads the scene after a draw: the one where the load\'s camera reset reads the new scene\'s sphere', async () => {
        const log: string[] = [];
        let drawn!: () => void;
        const draw = new Promise<void>(r => { drawn = r; });
        const { ports } = makePorts({
            nextDraw: () => { log.push('wait'); return draw.then(() => { log.push('drawn'); }); },
            stage: () => { log.push('stage'); return stage(); },
        });
        const flight = new NameFlight(ports);
        const p = flight.show('AB');
        await new Promise(r => setTimeout(r, 0));
        expect(log).toEqual(['wait']);
        drawn();
        await p;
        expect(log).toEqual(['wait', 'drawn', 'stage']);
    });

    it('frames the camera once when the name does not fit above the scene, never when it does, nor when it comes back', async () => {
        const framed: number[] = [];
        const small = makePorts({ stage: () => stage({ radius: 15, frame: 19.5 }), frame: (_, r) => { framed.push(r); } });
        const smallFlight = new NameFlight(small.ports);
        await smallFlight.show('ABC');
        expect(framed.length).toBe(1);
        // the loop's framing reads it while the name is shown, not after
        expect(smallFlight.frameSphere?.radius).toBe(framed[0]);
        // the minute's return leaves the camera where Ludo put it
        for (let t = 10; t <= 10 + NameRepeatSeconds; t += 0.5) smallFlight.update(t);
        await new Promise(r => setTimeout(r, 0));
        expect(framed.length).toBe(1);
        smallFlight.clear();
        expect(smallFlight.frameSphere).toBeUndefined();
        const big = makePorts({ stage: () => stage({ frame: 400 }), frame: (_, r) => { framed.push(r); } });
        await new NameFlight(big.ports).show('AB');
        expect(framed.length).toBe(1);
    });

    it('a new load in flight cancels the old name: only the second one stays', async () => {
        let release!: () => void;
        const gate = new Promise<void>(r => { release = r; });
        const { ports, shown } = makePorts();
        const slowShow = ports.show;
        let calls = 0, entered!: () => void;
        const building = new Promise<void>(r => { entered = r; });
        ports.show = async letters => { if (calls++ === 0) { entered(); await gate; } return slowShow(letters); };
        const flight = new NameFlight(ports);
        const first = flight.show('AAA');
        // the first name's letters are being built when the next load comes
        await building;
        const second = flight.show('BB');
        await second;
        release();
        await first;
        expect(shown.length).toBe(2);
        const first3 = shown.find(s => s.letters.length === 3)!;
        const second2 = shown.find(s => s.letters.length === 2)!;
        expect(first3.removed).toBe(true);
        expect(second2.removed).toBe(false);
        expect(flight.isShown).toBe(true);
    });

    it('a load during the flight removes the name in flight at once', async () => {
        const { ports, shown } = makePorts();
        const flight = new NameFlight(ports);
        await flight.show('AB');
        flight.update(1);
        flight.clear();
        expect(shown[0].removed).toBe(true);
        expect(flight.isShown).toBe(false);
        flight.update(2);
        expect(shown[0].flights.get(0)![0][3]).toBe(1);
    });

    it('a clear during the build leaves no name', async () => {
        let release!: () => void;
        const gate = new Promise<void>(r => { release = r; });
        const { ports, shown } = makePorts();
        const show = ports.show;
        let entered!: () => void;
        const building = new Promise<void>(r => { entered = r; });
        ports.show = async letters => { entered(); await gate; return show(letters); };
        const flight = new NameFlight(ports);
        const p = flight.show('AB');
        await building;
        flight.clear();
        release();
        await p;
        expect(shown[0].removed).toBe(true);
        expect(flight.isShown).toBe(false);
    });

    it('a clear before the glyphs are loaded builds nothing', async () => {
        const { ports, shown } = makePorts();
        const flight = new NameFlight(ports);
        const p = flight.show('AB');
        flight.clear();
        await p;
        expect(shown.length).toBe(0);
    });

    it('draws nothing for a name without a glyph, or an empty scene', async () => {
        const { ports, shown } = makePorts({ stage: () => void 0 });
        const flight = new NameFlight(ports);
        await flight.show('AB');
        await flight.show('13');
        expect(shown.length).toBe(0);
        expect(flight.isShown).toBe(false);
    });
});
