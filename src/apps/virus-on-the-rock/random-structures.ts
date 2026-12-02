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
 * The virus's short name, spelled in protein letters when the entry is loaded (name-flight.ts): the usual acronym, or a
 * short common name. Digits without a glyph yet are skipped (alphabet.ts DigitGlyphs)
 */
export const PdbVirusNames: Readonly<Record<string, string>> = {
    '2tbv': 'TBSV',
    '2plv': 'Polio',
    '4rhv': 'HRV14',
    '1al2': 'Polio',
    '1stm': 'SPMV',
    '1a34': 'STMV',
    '2buk': 'STNV',
    '2ms2': 'MS2',
    '1cwp': 'CCMV',
    '1smv': 'SeMV',
    '2bbv': 'BBV',
    '1f8v': 'PaV',
    '1sva': 'SV40',
};
