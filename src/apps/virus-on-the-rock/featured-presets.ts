/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The featured presets, apart from catalog.ts (which imports the passes and the representations) so the gallery page
 * can list them without the plugin; catalog.ts re-exports it.
 */

import type { AudioReactivePresetName } from '../../mol-plugin-state/helpers/audio-reactive-presets';

/**
 * The preset chips (lane presets, 2026-11-28): Drums & Bass Burst, the reference, then five that were scored on nine
 * clips and two synthetic stretches (progress/2026-11-28-presets.md), then Full Spectrum, the one older preset that
 * passed. Lpump and Viruspump (Ludo's saved pump2 and MyRouting, 2026-11-30) come right after the reference. The other presets stay in the shared list (the mesoscale explorer shows them) but not here
 */
export const FeaturedPresetNames: readonly AudioReactivePresetName[] = [
    'drums-bass-burst',
    'lpump',
    'viruspump',
    'heartbeat',
    'club-pump',
    'phrase-tour',
    'parts-cycle',
    'soft-focus',
    'spectral-garden',
    'steady-hits',
    'section-palette',
    'full-spectrum',
];
