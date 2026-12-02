/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as fs from 'fs';
import * as path from 'path';
import { Mat4 } from '../../../mol-math/linear-algebra/3d/mat4';
import { Vec3 } from '../../../mol-math/linear-algebra/3d/vec3';
import { decodeGlyph, DigitGlyphs, GlyphGap, glyphMmcif, layoutName, letterPose, MaxNameGlyphs, nameGlyphKeys, WordSpace, type AlphabetFile } from '../alphabet';

const file = JSON.parse(fs.readFileSync(path.join(__dirname, '../alphabet/protein-alphabet.json'), 'utf8')) as AlphabetFile;

/** the encoder's coding (encode-alphabet.mjs), for a round trip */
function encode(values: number[]) {
    const bytes: number[] = [];
    let last = [0, 0, 0];
    values.forEach((v, i) => {
        const q = Math.round(v / 0.1), d = q - last[i % 3];
        last = last.slice(); last[i % 3] = q;
        let z = d < 0 ? -2 * d - 1 : 2 * d;
        while (z >= 0x80) { bytes.push((z & 0x7f) | 0x80); z = Math.floor(z / 0x80); }
        bytes.push(z);
    });
    return Buffer.from(bytes).toString('base64');
}

describe('the protein alphabet file', () => {
    it('has the 26 letters and the digits 6 and 9 (7phy), with the credit', () => {
        expect(Object.keys(file.letters).filter(k => k.length === 1).sort().join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
        expect(Object.keys(file.letters).filter(k => k.length > 1).sort()).toEqual(['D6', 'D9']);
        expect(file.credit).toContain('7phy');
        expect(file.credit).toContain('non-commercial');
        expect(file.credit).toContain('Howarth');
    });

    it('decodes to N, CA, C, O for every residue, centred, at the size it was baked', () => {
        for (const key of Object.keys(file.letters)) {
            const e = file.letters[key];
            const g = decodeGlyph(key, e, file.scale);
            let residues = 0;
            let xmin = Infinity, xmax = -Infinity, zmin = Infinity, zmax = -Infinity, ymin = Infinity;
            for (const c of g.chains) {
                expect(c.xyz.length).toBe(c.seq.length * 12);
                expect(c.seqIds.length).toBe(c.seq.length);
                for (let i = 1; i < c.seqIds.length; i++) expect(c.seqIds[i]).toBeGreaterThan(c.seqIds[i - 1]);
                residues += c.seq.length;
                for (let i = 0; i < c.xyz.length; i += 3) {
                    xmin = Math.min(xmin, c.xyz[i]); xmax = Math.max(xmax, c.xyz[i]);
                    ymin = Math.min(ymin, c.xyz[i + 1]);
                    zmin = Math.min(zmin, c.xyz[i + 2]); zmax = Math.max(zmax, c.xyz[i + 2]);
                }
            }
            expect(residues).toBe(e.residues);
            // the baked width and depth are the backbone's (6 residues dropped in all: within a few A)
            expect(Math.abs(xmax - xmin - e.width)).toBeLessThan(3);
            expect(Math.abs(zmax - zmin - e.depth)).toBeLessThan(0.3);
            expect(Math.abs(zmax + zmin)).toBeLessThan(0.3);
            // x centred, the baseline near y = 0
            expect(Math.abs(xmax + xmin) / e.width).toBeLessThan(0.1);
            expect(Math.abs(ymin)).toBeLessThan(10);
        }
    });

    it('round-trips coordinates at 0.1 A, signs and large steps included', () => {
        const xyz = [0, 0, 0, 1.5, -2.25, 3, -300.1, 291.4, -0.05, 12.34, 0, -12.36];
        const g = decodeGlyph('T', { pdb: 'test', width: 1, height: 1, depth: 1, residues: 1, chains: [{ id: 'A', seq: 'G', breaks: [] }], xyz: encode(xyz) }, 0.1);
        xyz.forEach((v, i) => expect(Math.abs(g.chains[0].xyz[i] - v)).toBeLessThanOrEqual(0.05 + 1e-6));
    });

    it('keeps a gap in the numbering', () => {
        const xyz = new Array(3 * 12).fill(0);
        const g = decodeGlyph('T', { pdb: 'test', width: 1, height: 1, depth: 1, residues: 3, chains: [{ id: 'A', seq: 'GAG', breaks: [[2, 5]] }], xyz: encode(xyz) }, 0.1);
        expect(Array.from(g.chains[0].seqIds)).toEqual([1, 2, 7]);
    });

    it('writes an mmCIF with one atom row per backbone atom', () => {
        const g = decodeGlyph('I', file.letters.I, file.scale);
        const cif = glyphMmcif(g);
        const rows = cif.split('\n').filter(l => l.startsWith('ATOM '));
        expect(rows.length).toBe(g.chains.reduce((n, c) => n + c.seq.length * 4, 0));
        expect(rows[0]).toMatch(/^ATOM 1 N N [A-Z]{3} /);
    });
});

describe('the glyphs of a name', () => {
    it('are capitals; digits by the one table; blanks and - _ . / are word spaces; the rest is skipped', () => {
        expect(nameGlyphKeys('Tbsv')).toEqual(['T', 'B', 'S', 'V']);
        expect(nameGlyphKeys('SARS-CoV-2')).toEqual(['S', 'A', 'R', 'S', ' ', 'C', 'O', 'V', ' ', DigitGlyphs['2']]);
        expect(nameGlyphKeys('HRV14')).toEqual(['H', 'R', 'V']);
        expect(nameGlyphKeys('SV40')).toEqual(['S', 'V', DigitGlyphs['0']]);
        expect(nameGlyphKeys('  HIV (cellPACK)  ')).toEqual(['H', 'I', 'V', ' ', 'C', 'E', 'L', 'L', 'P', 'A', 'C', 'K']);
        expect(nameGlyphKeys('')).toEqual([]);
        expect(nameGlyphKeys('1234')).toEqual(['Z']);
    });

    it('are cut at MaxNameGlyphs', () => {
        expect(nameGlyphKeys('A'.repeat(40)).length).toBe(MaxNameGlyphs);
    });
});

describe('the layout of a name', () => {
    const size = (k: string) => ({ width: k === 'W' ? 100 : 50, height: 60 });

    it('one line when it fits: real widths, the gaps of compose.py', () => {
        const l = layoutName(['A', 'B', ' ', 'C'], size, 1000);
        expect(l.width).toBe(50 + GlyphGap + 50 + WordSpace + 50);
        expect(l.height).toBe(60);
        expect(l.glyphs.map(g => g.x)).toEqual([25, 50 + GlyphGap + 25, 50 + GlyphGap + 50 + WordSpace + 25]);
        expect(l.glyphs.every(g => g.y === 0)).toBe(true);
    });

    it('wraps at the words, then between letters, never wider than the band (a letter wider stands alone)', () => {
        const l = layoutName(['A', 'B', 'C', ' ', 'D', 'W'], size, 120);
        const lines = new Map<number, number[]>();
        for (const g of l.glyphs) lines.set(g.y, [...(lines.get(g.y) ?? []), g.x]);
        expect(lines.size).toBe(4);
        const alone = layoutName(['W', 'W'], size, 40);
        expect(alone.glyphs.length).toBe(2);
        expect(alone.glyphs[0].y).not.toBe(alone.glyphs[1].y);
        expect(alone.width).toBe(100);
    });
});

describe('the rest pose of a letter', () => {
    it('is a rotation (never a mirror, never a scale) that puts x on right, y on up, z toward the viewer', () => {
        const right = Vec3.normalize(Vec3(), Vec3.create(1, 0, 1));
        const up = Vec3.create(0, 1, 0);
        const m = letterPose(Mat4(), Vec3.create(10, 20, 30), right, up, 5, 7);
        expect(Mat4.determinant(m)).toBeCloseTo(1, 6);
        for (const i of [0, 4, 8]) expect(Math.hypot(m[i], m[i + 1], m[i + 2])).toBeCloseTo(1, 6);
        const x = Vec3.transformMat4(Vec3(), Vec3.create(1, 0, 0), m), o = Vec3.transformMat4(Vec3(), Vec3.create(0, 0, 0), m);
        expect(Vec3.distance(Vec3.sub(x, x, o), right)).toBeLessThan(1e-6);
        // the viewer looks along -(right x up): the letter's +z (Howarth's viewer side) faces it
        const z = Vec3.transformMat4(Vec3(), Vec3.create(0, 0, 1), m);
        expect(Vec3.distance(Vec3.sub(z, z, o), Vec3.cross(Vec3(), right, up))).toBeLessThan(1e-6);
        expect(Vec3.distance(o, Vec3.create(10 + 5 * right[0], 20 + 7, 30 + 5 * right[2]))).toBeLessThan(1e-6);
    });
});
