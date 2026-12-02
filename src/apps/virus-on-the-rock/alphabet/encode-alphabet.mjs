/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * Writes protein-alphabet.json from the baked letters (one JSON per letter, rows of
 * [chain, resn, resi, icode, name, ss, x, y, z], Howarth's PyMOL view, x centred, baseline y = 0):
 *
 *   node src/apps/virus-on-the-rock/alphabet/encode-alphabet.mjs <letters dir> [out.json]
 *
 * Kept: residues with all of N, CA, C, O (the first of each name: alt locs are dropped), in that order. The depth is
 * centred (z = 0 halfway through the letter). Coordinates are 0.1 A steps, each atom a zigzag varint delta from the one
 * before (the first from 0), base64. The decoder is alphabet.ts `decodeGlyph`.
 */

import fs from 'fs';
import path from 'path';

const Scale = 10; // 0.1 A
const Backbone = ['N', 'CA', 'C', 'O'];
const OneLetter = {
    ALA: 'A', ARG: 'R', ASN: 'N', ASP: 'D', CYS: 'C', GLN: 'Q', GLU: 'E', GLY: 'G', HIS: 'H', ILE: 'I',
    LEU: 'L', LYS: 'K', MET: 'M', MSE: 'M', PHE: 'F', PRO: 'P', SER: 'S', THR: 'T', TRP: 'W', TYR: 'Y', VAL: 'V',
};
const Credit = 'Letters from the protein alphabet of Mark Howarth (howarthgroup.org/alphabet; Nat Struct Mol Biol 2015): '
    + '"Please use these files freely for any non-commercial purposes". Backbone only, in his PyMOL views. '
    + 'Digits D6 and D9: PDB 7phy chain A, in the views a search of 5,000 PDB chains found for them (Ludo, 2026-12-01).';

function varint(out, v) {
    let z = v < 0 ? -2 * v - 1 : 2 * v;
    while (z >= 0x80) { out.push((z & 0x7f) | 0x80); z = Math.floor(z / 0x80); }
    out.push(z);
}

function encodeLetter(src) {
    // residues in file order, by chain and residue number (insertion codes are in the number, "100A")
    const residues = [];
    let current;
    for (const [chain, resn, resi, icode, name, , x, y, z] of src.atoms) {
        const key = `${chain}|${resi}|${icode}`;
        if (!current || current.key !== key) {
            current = { key, chain, resn, num: parseInt(resi, 10), atoms: new Map() };
            residues.push(current);
        }
        if (!current.atoms.has(name)) current.atoms.set(name, [x, y, z]);
    }
    const kept = residues.filter(r => Backbone.every(n => r.atoms.has(n)));
    let zmin = Infinity, zmax = -Infinity;
    for (const r of kept) for (const n of Backbone) { const z = r.atoms.get(n)[2]; zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); }
    const zc = (zmin + zmax) / 2;

    const chains = [];
    const bytes = [];
    const last = [0, 0, 0];
    for (const r of kept) {
        let chain = chains[chains.length - 1];
        if (!chain || chain.id !== r.chain) {
            chain = { id: r.chain, seq: '', breaks: [] };
            chains.push(chain);
            chain.prev = r.num;
        } else {
            // a gap in the numbering stays a gap (the cartoon breaks there); an insertion code steps by 1
            const step = r.num - chain.prev;
            if (step > 1) chain.breaks.push([chain.seq.length, step]);
            chain.prev = r.num;
        }
        chain.seq += OneLetter[r.resn] || 'X';
        for (const n of Backbone) {
            const [x, y, z] = r.atoms.get(n);
            const q = [Math.round(x * Scale), Math.round(y * Scale), Math.round((z - zc) * Scale)];
            for (let i = 0; i < 3; i++) { varint(bytes, q[i] - last[i]); last[i] = q[i]; }
        }
    }
    for (const c of chains) delete c.prev;
    return {
        pdb: src.pdb,
        width: +src.width.toFixed(1), height: +src.height.toFixed(1), depth: +(zmax - zmin).toFixed(1),
        residues: kept.length,
        dropped: residues.length - kept.length,
        chains,
        xyz: Buffer.from(bytes).toString('base64'),
    };
}

// run from the repository's root
const [dir, out = 'src/apps/virus-on-the-rock/alphabet/protein-alphabet.json'] = process.argv.slice(2);
if (!dir) throw new Error('usage: encode-alphabet.mjs <letters dir> [out.json]');
const letters = {};
// the letters A-Z, and digits as D0-D9
for (const file of fs.readdirSync(dir).filter(f => /^([A-Z]|D[0-9])\.json$/.test(f)).sort()) {
    letters[file.replace(/\.json$/, '')] = encodeLetter(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
}
fs.writeFileSync(out, JSON.stringify({ credit: Credit, scale: 1 / Scale, letters }) + '\n');
const dropped = Object.values(letters).reduce((n, l) => n + l.dropped, 0);
console.log(out, fs.statSync(out).size, 'bytes,', Object.keys(letters).length, 'letters,', dropped, 'incomplete residues dropped');
