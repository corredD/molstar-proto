/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The scene draws every frame only for what moves with time alone (the wiggle texture); the audio-driven motions draw
 * through the audio redraw tracker while their drive is up.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { movesWithTime } from '../scene';

const cell = (value: unknown) => ({ ref: { value } });
const values = (o: Record<string, unknown>) => {
    const base: Record<string, unknown> = {
        uAtomWiggleEnabled: true, uWiggleAmplitude: 0, wiggleAverage: 0, uWiggleSpeed: 1, uWiggleFrequency: 1,
        uInstanceTumbleEnabled: true, uTumbleAmplitude: 0, uTumbleSpeed: 1, uTumbleFrequency: 1,
        uObjectTransformEnabled: true, uObjectTransformAmplitude: 0, uObjectTransformSpeed: 1,
    };
    const out: Record<string, ReturnType<typeof cell>> = {};
    for (const [k, v] of Object.entries({ ...base, ...o })) out[k] = cell(v);
    return out;
};

describe('movesWithTime', () => {
    it('the drive-gated amplitudes (the presets set them) do not make the scene draw every frame', () => {
        expect(movesWithTime(values({ uWiggleAmplitude: 0.7 }))).toBe(false);
        expect(movesWithTime(values({ uTumbleAmplitude: 8 }))).toBe(false);
        expect(movesWithTime(values({ uObjectTransformAmplitude: 1 }))).toBe(false);
    });

    it('the wiggle texture moves with time', () => {
        expect(movesWithTime(values({ wiggleAverage: 0.5 }))).toBe(true);
        expect(movesWithTime(values({ wiggleAverage: 0.5, uAtomWiggleEnabled: false }))).toBe(false);
        expect(movesWithTime(values({ wiggleAverage: 0.5, uWiggleSpeed: 0 }))).toBe(false);
    });
});
