/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

// Virus capsids (PDB IDs) the Random button picks from, with the mesoscale examples (app.tsx MesoscaleExamples)
export const RandomStructurePdbIds = [
    '2tbv', // tomato bushy stunt virus
    '2plv', // poliovirus
    '4rhv', // human rhinovirus 14
    '1al2', // poliovirus P1/Mahoney
    '1stm', // satellite panicum mosaic virus
    '1a34', // satellite tobacco mosaic virus with RNA
    '2buk', // satellite tobacco necrosis virus
    '2ms2', // bacteriophage MS2
    '1cwp', // cowpea chlorotic mottle virus
    '1smv', // sesbania mosaic virus
    '2bbv', // black beetle virus
    '1f8v', // pariacoto virus
    '1sva', // simian virus 40
] as const;

/**
 * The capsids' names as the Capsid menu lists them (perform-hud.tsx), and as the name spelled in protein letters when the
 * entry is loaded (name-flight.ts; Ludo, 2026-12-01: the full name, as in the loader). Digits without a glyph are skipped
 * (alphabet.ts DigitGlyphs)
 */
export const CapsidNames: Readonly<Record<(typeof RandomStructurePdbIds)[number], string>> = {
    '2tbv': 'Tomato bushy stunt',
    '2plv': 'Poliovirus',
    '4rhv': 'Rhinovirus 14',
    '1al2': 'Polio Mahoney',
    '1stm': 'Panicum mosaic',
    '1a34': 'Tobacco mosaic',
    '2buk': 'Tobacco necrosis',
    '2ms2': 'Phage MS2',
    '1cwp': 'Cowpea chlorotic',
    '1smv': 'Sesbania mosaic',
    '2bbv': 'Black beetle',
    '1f8v': 'Pariacoto',
    '1sva': 'SV40',
};
