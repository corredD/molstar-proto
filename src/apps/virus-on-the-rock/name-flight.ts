/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The model's name in protein letters (Ludo, 2026-12-01): at each load the name flies in beside the scene, holds a few
 * bars and flies out. The letters are not models of the scene: they are drawn outside the state tree and the scene's
 * bounds (name-flight-ports.ts), so nothing that walks the structures (Random, Clear scene, the grid, the camera reset,
 * presets, the loop, the theme route, the selection sync) sees them. The flight is the shader's (`applyFly`, a closed
 * form of its clock); this file plans it and writes its uniforms once a name.
 */

import { Mat4 } from '../../mol-math/linear-algebra/3d/mat4';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';
import { Vec4 } from '../../mol-math/linear-algebra/3d/vec4';
import { GlyphGap, layoutName, letterPose, LineGap, nameGlyphKeys, type GlyphSize } from './alphabet';
import { mergeSpheres } from './order-tower';

/** how long a letter takes to fly in or out, and how long the name holds, in bars */
export const NameLegBars = 1;
export const NameHoldBars = 4;
/** the last letter leaves this share of a leg after the first */
export const NameStagger = 0.5;
/** the name's baseline stands this many scene radii above the scene's centre (Ludo, 2026-12-01: the name on top) */
export const NameTopEdge = 1.1;
/** the name comes back this long after its last start, seconds (Ludo, 2026-12-01: every minute) */
export const NameRepeatSeconds = 60;
/** once an hour, at a random moment of it, the lab's greeting flies by in the model's name's place (Ludo, 2026-12-01) */
export const GreetingText = 'AUTINLAB\nSCRIPPS\n2026 BY LUDO';
export const GreetingEverySeconds = 3600;
const GreetingMaxGlyphs = 32;
/** the share of the frame's width a line of the name may take */
const NameWidthShare = 0.9;
/** a start the shader never reaches: a letter waits off the frame until its flight is written */
export const NameNotYet = 1e9;
/** a step of the shaders' clock longer than this between two draws, or a step back, is a jump, not time passing (s) */
export const NameClockJump = 1;
/** a title with more glyphs than this is not short: the ID or the file name is the name */
export const ShortTitleGlyphs = 12;

/** a bar's length in seconds: 4 beats at the held tempo, else 2 s; within 1.2-4 s */
export function barSeconds(bpm: number): number {
    if (!(bpm > 0)) return 2;
    return Math.min(4, Math.max(1.2, 240 / bpm));
}

/** the name of a loaded model: the catalog's (a virus), else its title when short, else its ID or file name */
export function pickModelName(catalog: string | undefined, title: string | undefined, id: string): string {
    if (catalog) return catalog;
    if (title) {
        const glyphs = nameGlyphKeys(title).filter(k => k !== ' ' && k !== '\n').length;
        if (glyphs > 0 && glyphs <= ShortTitleGlyphs) return title;
    }
    return id;
}

/** a file's name without its extensions: `nipah.bcif` and `2tbv.cif.gz` give `nipah` and `2tbv` */
export function fileStem(fileName: string): string {
    return fileName.replace(/\.(gz|zip)$/i, '').replace(/\.[^.]*$/, '') || fileName;
}

/** where the name stands: the scene's sphere, the radius the camera frames, the view's right and up (orthonormal) */
export type NameStage = {
    center: Vec3,
    radius: number,
    /** the radius the camera frames the scene on (its reset) */
    frame: number,
    right: Vec3,
    up: Vec3,
    /** width / height of the viewport */
    aspect: number,
};

/** a letter of a planned name: its glyph, its rest pose (its slot), where it starts and ends from it, when it leaves */
export type PlannedLetter = {
    key: string,
    pose: Mat4,
    /** uFlyFrom: xyz from the rest pose, w = the departure, seconds after the name starts */
    from: Vec4,
    /** uFlyTo: xyz from the rest pose, w = the departure from the slot, seconds after the name starts */
    to: Vec4,
};

export type NamePlan = {
    letters: PlannedLetter[], leg: number, duration: number, width: number, height: number,
    /**
     * The sphere to frame the camera on once (the scene and the name), when the name does not fit the frame beside the
     * scene: a small scene, smaller than one letter (Ludo's call, see the PR; else nothing readable would show)
     */
    frame?: { center: Vec3, radius: number },
};

const tmpOrigin = Vec3();
const tmpBlock = Vec3();
const tmpReach = Vec4();

/** the block of letters fits the frame: below that share of its height, its depth in front of the near plane */
const NameFitShare = 0.95;

/**
 * The name `keys` at the letters' real size, in lines no wider than the frame (a letter wider than that stands alone
 * on its line), the block centred above the scene, between its top and the frame's. Each letter flies in from the
 * right, off the frame, and out to the top, off the frame: along right and up only, so the depth stays the rest pose's.
 * When the block does not fit the frame (its height, or its depth past the near plane: a scene smaller than the letters),
 * it is laid out about as wide as the view against its height, still above the scene, and the plan asks the camera to
 * frame the scene and the name once (`frame`); the flight then starts and ends off that frame. The first letter leaves first.
 */
export function planName(keys: ReadonlyArray<string>, size: (key: string) => GlyphSize, stage: NameStage, bar: number): NamePlan | undefined {
    if (keys.length === 0 || !(stage.radius > 0)) return;
    const aspect = Math.max(stage.aspect, 1e-6);
    let halfWidth = stage.frame * Math.max(1, aspect);
    let halfHeight = stage.frame * Math.max(1, 1 / aspect);
    const top = NameTopEdge * stage.radius;
    // a word is never cut between its letters: the widest word sets the least width (the camera frames it if need be)
    let widestWord = 0, word = 0;
    for (const k of keys) {
        if (k === ' ' || k === '\n') { word = 0; continue; }
        word += (word > 0 ? GlyphGap : 0) + size(k).width;
        widestWord = Math.max(widestWord, word);
    }
    const band = Math.max(2 * halfWidth * NameWidthShare, widestWord);
    let layout = layoutName(keys, size, band);
    if (layout.glyphs.length === 0) return;
    let depth = 0, area = 0, widest = 0;
    for (const k of keys) {
        if (k === ' ' || k === '\n') continue;
        const g = size(k);
        depth = Math.max(depth, g.depth ?? 0);
        widest = Math.max(widest, g.width);
        area += (g.width + GlyphGap) * (g.height + LineGap);
    }
    // the block between the scene's top and the frame's
    const free = halfHeight - top - 0.05 * stage.frame;
    const fits = layout.height <= free && depth / 2 < stage.frame * NameFitShare && layout.width <= 2 * halfWidth * NameWidthShare;
    if (!fits) layout = layoutName(keys, size, Math.max(widestWord, Math.sqrt(area * aspect)));

    // centred above the scene: the block's bottom-left corner
    Vec3.scaleAndAdd(tmpOrigin, stage.center, stage.right, -layout.width / 2);
    Vec3.scaleAndAdd(tmpOrigin, tmpOrigin, stage.up, top);
    let frame: NamePlan['frame'];
    if (!fits) {
        // the scene and the block (its depth included), in one sphere; the view holds it in both directions
        Vec3.scaleAndAdd(tmpBlock, tmpOrigin, stage.right, layout.width / 2);
        Vec3.scaleAndAdd(tmpBlock, tmpBlock, stage.up, layout.height / 2);
        mergeSpheres(tmpReach, stage.center, stage.radius, tmpBlock, Math.hypot(layout.width / 2, layout.height / 2, depth / 2));
        const radius = tmpReach[3];
        frame = { center: Vec3.create(tmpReach[0], tmpReach[1], tmpReach[2]), radius };
        halfWidth = radius * Math.max(1, aspect);
        halfHeight = radius * Math.max(1, 1 / aspect);
    }
    const leg = NameLegBars * bar;
    const hold = NameHoldBars * bar;
    const n = layout.glyphs.length;
    const stagger = n > 1 ? NameStagger * leg / (n - 1) : 0;
    const inDistance = 2 * halfWidth + layout.width;
    const outDistance = 2 * halfHeight + layout.height;
    const letters: PlannedLetter[] = layout.glyphs.map((g, k) => ({
        key: g.key,
        pose: letterPose(Mat4(), tmpOrigin, stage.right, stage.up, g.x, g.y),
        from: Vec4.create(stage.right[0] * inDistance, stage.right[1] * inDistance, stage.right[2] * inDistance, k * stagger),
        to: Vec4.create(stage.up[0] * outDistance, stage.up[1] * outDistance, stage.up[2] * outDistance, (1 + NameStagger) * leg + hold + k * stagger),
    }));
    return { letters, leg, duration: 2 * (1 + NameStagger) * leg + hold, width: layout.width, height: layout.height, frame };
}

/** the letters of one name as drawn: the ports' handle */
export interface NameLetters {
    /** writes letter `index`'s flight (the shader's uFlyFrom, uFlyTo, uFlyLeg), times on the shaders' clock */
    fly(index: number, from: Vec4, to: Vec4, leg: number): void,
    /** takes the letters out of the scene and frees them */
    remove(): void,
}

export interface NameFlightPorts {
    /** a number in [0, 1): when in the hour the greeting comes */
    random(): number,
    /** the size of each glyph the alphabet has (loaded once) */
    glyphSizes(): Promise<ReadonlyMap<string, GlyphSize>>,
    /** the scene and the view now; undefined for an empty scene */
    stage(): NameStage | undefined,
    /** the length of a bar now, seconds */
    barSeconds(): number,
    /**
     * draws the letters at their rest poses, each waiting at its start (`from`, never leaving) until `fly`; stops building
     * them once `isCurrent` is false (the caller then removes what was built)
     */
    show(letters: ReadonlyArray<PlannedLetter>, isCurrent: () => boolean): Promise<NameLetters>,
    requestDraw(): void,
    /** frames the camera once on a sphere (a name that does not fit beside a small scene) */
    frame(center: Vec3, radius: number): void,
    /** resolves after the next draw (asks for one) */
    nextDraw(): Promise<void>,
}

/**
 * One name at a time: `show` replaces the name in flight (the old one is gone at once), `clear` removes it. The flight
 * starts at the first draw after the letters are in the scene: `update`, after each draw, writes their uniforms then
 * (once, O(letters)); after that a frame only asks for the next draw until the name has flown out, and removes it then
 * (O(1), nothing allocated).
 */
export class NameFlight {
    private token = 0;
    private letters: NameLetters | undefined = void 0;
    private plan: NamePlan | undefined = void 0;
    private waiting = false;
    /** the clock at the name's start, at the last draw, at its end (moved together when the clock jumps) */
    private startAt = 0;
    private lastTime = 0;
    private endAt = 0;
    /** the name that comes back a minute after its last start, and when (on the shaders' clock); cleared by `clear` */
    private repeatName: string | undefined = void 0;
    private repeatAt = Infinity;
    /** the hour the greeting is in (its start on the shaders' clock), and when in it the greeting comes */
    private greetHour = NaN;
    private greetAt = Infinity;
    private readonly from = Vec4();
    private readonly to = Vec4();

    constructor(private readonly ports: NameFlightPorts) { }

    /** whether a name is in the scene */
    get isShown() { return this.letters !== void 0; }

    /** the sphere the camera was framed on for the name in the scene (a small scene), else undefined */
    get frameSphere() { return this.letters ? this.plan?.frame : void 0; }

    /**
     * A load starts: the name in flight goes, and the returned ticket is what `show` takes at the load's end. Loads can
     * overlap: only the one that started last shows its name, and none does after a `clear` (Clear scene) meanwhile
     */
    beginLoad(): number {
        this.clear();
        return this.token;
    }

    /** the name of the model just loaded (`ticket`: its load's, from `beginLoad`), in place of the one in flight */
    async show(name: string, ticket?: number, options?: { once?: boolean, comeBack?: boolean, greeting?: boolean }) {
        if (ticket !== void 0 && ticket !== this.token) return;
        const token = ++this.token;
        // a name shown once (a greeting) leaves the model's name to come back after it
        if (!options?.once) this.repeatName = name;
        this.repeatAt = Infinity;
        this.removeLetters();
        // a word a line (Ludo, 2026-12-01), unless the text sets its own lines (the greeting)
        const glyphKeys = nameGlyphKeys(name, options?.greeting ? GreetingMaxGlyphs : void 0);
        const keys = name.includes('\n') ? glyphKeys : glyphKeys.map(k => k === ' ' ? '\n' : k);
        if (keys.length === 0) return;
        const sizes = await this.ports.glyphSizes();
        if (token !== this.token) return;
        // the scene's sphere is read again at a draw (the load's camera reset reads it): after a replace it is stale until then
        await this.ports.nextDraw();
        if (token !== this.token) return;
        const stage = this.ports.stage();
        const plan = stage && planName(keys.filter(k => k === ' ' || k === '\n' || sizes.has(k)), k => sizes.get(k)!, stage, this.ports.barSeconds());
        if (!plan) return;
        const letters = await this.ports.show(plan.letters, () => token === this.token);
        // another load, or a clear, came while the letters were built
        if (token !== this.token) {
            letters.remove();
            return;
        }
        this.letters = letters;
        this.plan = plan;
        this.waiting = true;
        // framed at the load only: a name coming back leaves the camera where it is
        if (plan.frame && !options?.comeBack) this.ports.frame(plan.frame.center, plan.frame.radius);
        this.ports.requestDraw();
    }

    /** the name is gone (Clear scene, a load starting) */
    clear() {
        this.token++;
        this.repeatName = void 0;
        this.repeatAt = Infinity;
        this.removeLetters();
    }

    /** after each draw: `time` is the shaders' clock (uTime, s) */
    update(time: number) {
        if (Number.isNaN(this.greetHour)) {
            this.greetHour = time;
            this.greetAt = time + this.ports.random() * GreetingEverySeconds;
        }
        if (!this.letters || !this.plan) {
            if (time >= this.greetAt) {
                // the greeting of this hour; the next one at a random moment of the next hour
                while (this.greetHour + GreetingEverySeconds <= time) this.greetHour += GreetingEverySeconds;
                this.greetAt = this.greetHour + GreetingEverySeconds + this.ports.random() * GreetingEverySeconds;
                void this.show(GreetingText, void 0, { once: true, greeting: true }).catch(() => { });
                return;
            }
            if (this.repeatName !== void 0 && time >= this.repeatAt) {
                this.repeatAt = Infinity;
                void this.show(this.repeatName, void 0, { comeBack: true }).catch(() => { });
            }
            return;
        }
        if (this.waiting) {
            this.waiting = false;
            this.writeFlights(time);
        } else if (time < this.lastTime || time - this.lastTime > NameClockJump) {
            // the clock jumped (a synchronous tick on the wall clock, a restarted loop at 0): the name keeps its progress
            this.writeFlights(this.startAt + time - this.lastTime);
        }
        this.lastTime = time;
        if (time >= this.endAt) {
            this.removeLetters();
            return;
        }
        // a paused song draws nothing: the flight asks for its frames
        this.ports.requestDraw();
    }

    /** every letter's flight from the start `startAt` (O(letters): at the start and on a clock jump only) */
    private writeFlights(startAt: number) {
        const { letters, leg, duration } = this.plan!;
        for (let i = 0; i < letters.length; i++) {
            Vec4.copy(this.from, letters[i].from);
            Vec4.copy(this.to, letters[i].to);
            this.from[3] += startAt;
            this.to[3] += startAt;
            this.letters!.fly(i, this.from, this.to, leg);
        }
        this.startAt = startAt;
        this.endAt = startAt + duration;
        this.repeatAt = startAt + NameRepeatSeconds;
    }

    private removeLetters() {
        this.letters?.remove();
        this.letters = void 0;
        this.plan = void 0;
        this.waiting = false;
    }
}
