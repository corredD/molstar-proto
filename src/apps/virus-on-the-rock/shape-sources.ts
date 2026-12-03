/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The shapes the Shape loop offers (Ludo, 2026-12-02): procedural ones (shape-targets.ts), two words in a canvas font,
 * and a picture the user drops (kept in memory only, never sent anywhere). No download, no real person's likeness shipped.
 */

import { BehaviorSubject } from 'rxjs';
import { ProceduralShape, rasterizeProcedural, ShapeDensity, ShapeSource } from './shape-targets';

export const ShapeChoiceOptions = [
    ['cycle', 'Cycle'],
    ['heart', 'Heart'],
    ['star', 'Star'],
    ['smiley', 'Smiley'],
    ['face', 'Face'],
    ['molstar', 'Mol*'],
    ['autinlab', 'AUTINLAB'],
    ['picture', 'Picture'],
] as const;
export type ShapeChoice = typeof ShapeChoiceOptions[number][0];

const Words: { [K in ShapeChoice]?: string } = { molstar: 'Mol*', autinlab: 'AUTINLAB' };
/** what Cycle runs through, one round of Shape each (the picture too once there is one) */
const CycleOrder: ShapeChoice[] = ['heart', 'star', 'smiley', 'face', 'molstar', 'autinlab', 'picture'];
/** the stylized face and a picture are shaded: a little relief reads as a bas-relief */
const Relief: { [K in ShapeChoice]?: number } = { face: 0.15, picture: 0.25 };

/** draws a word in a canvas font (the browser's port; there is no canvas in the tests) */
export type TextRasterizer = (text: string) => ShapeDensity | undefined;

export class ShapeSources {
    /** the shape the user chose (Cycle: each round of Shape takes the next) */
    readonly choice = new BehaviorSubject<ShapeChoice>('cycle');
    /** the user's picture, in memory only */
    readonly picture = new BehaviorSubject<ShapeDensity | undefined>(undefined);
    private pictureVersion = 0;
    private readonly cache = new Map<ShapeChoice, ShapeSource | null>();

    constructor(private readonly rasterizeText: TextRasterizer) { }

    /** emits only on a change */
    setChoice(choice: ShapeChoice) {
        if (choice !== this.choice.value) this.choice.next(choice);
    }

    /** a dropped picture becomes the shape (and joins Cycle) */
    setPicture(density: ShapeDensity) {
        this.pictureVersion++;
        this.cache.delete('picture');
        this.picture.next(density);
        this.setChoice('picture');
    }

    /** the shape of the `index`th round of Shape: the choice, or with Cycle the index-th of the shapes there are (a word with no canvas is skipped) */
    at(index: number): ShapeSource | undefined {
        const choice = this.choice.value;
        if (choice !== 'cycle') return this.get(choice);
        let n = 0;
        for (const c of CycleOrder) if (this.get(c)) n++;
        if (n === 0) return undefined;
        let k = ((index % n) + n) % n;
        for (const c of CycleOrder) {
            const s = this.get(c);
            if (s && k-- === 0) return s;
        }
        return undefined;
    }

    private get(choice: ShapeChoice): ShapeSource | undefined {
        if (choice === 'cycle') return undefined;
        const cached = this.cache.get(choice);
        if (cached !== undefined) return cached ?? undefined;
        let density: ShapeDensity | undefined;
        if (choice === 'picture') density = this.picture.value;
        else if (Words[choice]) density = this.rasterizeText(Words[choice]!);
        else density = rasterizeProcedural(choice as ProceduralShape, 128);
        const key = choice === 'picture' ? `picture-${this.pictureVersion}` : choice;
        const source = density ? { key, density, relief: Relief[choice] ?? 0 } : null;
        // no picture yet is not cached: one may come
        if (density || choice !== 'picture') this.cache.set(choice, source);
        return source ?? undefined;
    }
}

/** a picture's density: its darkness where it is opaque (alpha), stretched to the picture's own contrast. `pixels` RGBA, row 0 at the top */
export function pictureDensity(pixels: ArrayLike<number>, width: number, height: number): ShapeDensity {
    const n = width * height, data = new Float32Array(n);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) {
        if (pixels[4 * i + 3] === 0) continue;
        const dark = 1 - (0.2126 * pixels[4 * i] + 0.7152 * pixels[4 * i + 1] + 0.0722 * pixels[4 * i + 2]) / 255;
        if (dark < lo) lo = dark;
        if (dark > hi) hi = dark;
    }
    const span = hi - lo;
    for (let i = 0; i < n; i++) {
        const a = pixels[4 * i + 3] / 255;
        if (a === 0) continue;
        const dark = 1 - (0.2126 * pixels[4 * i] + 0.7152 * pixels[4 * i + 1] + 0.0722 * pixels[4 * i + 2]) / 255;
        data[i] = a * (span > 1e-6 ? (dark - lo) / span : 1);
    }
    return { width, height, data };
}

function canvas2d(width: number, height: number) {
    if (typeof document === 'undefined') return undefined;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    return canvas.getContext('2d', { willReadFrequently: true }) ?? undefined;
}

/** a word drawn black in a heavy canvas font: its density is the ink */
export function rasterizeTextInCanvas(text: string): ShapeDensity | undefined {
    const size = 96, font = `900 ${size}px sans-serif`;
    const probe = canvas2d(1, 1);
    if (!probe) return undefined;
    probe.font = font;
    const width = Math.ceil(probe.measureText(text).width + size / 2), height = Math.ceil(size * 1.5);
    const ctx = canvas2d(width, height);
    if (!ctx) return undefined;
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000';
    ctx.fillText(text, width / 2, height / 2);
    const px = ctx.getImageData(0, 0, width, height).data;
    const data = new Float32Array(width * height);
    for (let i = 0; i < data.length; i++) data[i] = px[4 * i + 3] / 255;
    return { width, height, data };
}

/** a picture file the user dropped, fitted in `maxSide` pixels, as a density (in memory only) */
export async function pictureDensityFromFile(file: Blob, maxSide = 160): Promise<ShapeDensity | undefined> {
    const bitmap = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * k)), height = Math.max(1, Math.round(bitmap.height * k));
    const ctx = canvas2d(width, height);
    if (!ctx) { bitmap.close(); return undefined; }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return pictureDensity(ctx.getImageData(0, 0, width, height).data, width, height);
}
