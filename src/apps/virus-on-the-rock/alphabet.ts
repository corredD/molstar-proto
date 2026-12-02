/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The protein alphabet (Mark Howarth's, alphabet/README.md): reading alphabet/protein-alphabet.json, which glyph a
 * character takes, and how a name is laid out in lines at the letters' real size.
 */

import { Mat4 } from '../../mol-math/linear-algebra/3d/mat4';
import { Vec3 } from '../../mol-math/linear-algebra/3d/vec3';

/** a letter as alphabet/encode-alphabet.mjs writes it */
export type EncodedGlyph = {
    pdb: string,
    width: number, height: number, depth: number,
    residues: number,
    /** one-letter sequence; `breaks` = [residue index, numbering step] where the numbering jumps (a gap in the chain) */
    chains: { id: string, seq: string, breaks: [number, number][] }[],
    /** N, CA, C, O of each residue, x y z in `scale` steps, zigzag varint deltas, base64 */
    xyz: string,
};

export type AlphabetFile = { credit: string, scale: number, letters: Record<string, EncodedGlyph> };

export type GlyphChain = {
    id: string,
    seq: string,
    /** label_seq_id of each residue: 1, 2, ..., with the gaps kept */
    seqIds: Int32Array,
    /** N, CA, C, O of each residue, x y z (A): x centred, the baseline at y = 0, the depth centred, the viewer at +z */
    xyz: Float32Array,
};

export type Glyph = { key: string, pdb: string, width: number, height: number, depth: number, chains: GlyphChain[] };

/** the atoms of a residue, in the file's order */
export const GlyphBackbone = ['N', 'CA', 'C', 'O'] as const;

/**
 * A digit is drawn with the glyph of a letter, until the alphabet has digits of its own: 0 is O (2wcd) and 2 is Z (4bta)
 * for now; a digit not here is skipped. The one table to change
 */
export const DigitGlyphs: Readonly<Record<string, string>> = { '0': 'O', '2': 'Z', '6': 'D6', '9': 'D9' };

/** between two letters, between two words, between two lines (A), as tools/compose.py */
export const GlyphGap = 12;
export const WordSpace = 45;
export const LineGap = 24;
/** a longer name is cut: real-size letters, about 70 A each */
export const MaxNameGlyphs = 16;

function decodeBase64(s: string): Uint8Array {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

/** the letter `key` of an alphabet file */
export function decodeGlyph(key: string, e: EncodedGlyph, scale: number): Glyph {
    const bytes = decodeBase64(e.xyz);
    let pos = 0;
    const next = () => {
        let z = 0, shift = 1, b: number;
        do {
            b = bytes[pos++];
            z += (b & 0x7f) * shift;
            shift *= 0x80;
        } while (b & 0x80);
        return z % 2 ? -(z + 1) / 2 : z / 2;
    };
    const last = [0, 0, 0];
    const chains: GlyphChain[] = [];
    for (const c of e.chains) {
        const n = c.seq.length;
        const seqIds = new Int32Array(n);
        let b = 0, seq = 0;
        for (let i = 0; i < n; i++) {
            const step = b < c.breaks.length && c.breaks[b][0] === i ? c.breaks[b++][1] : 1;
            seq = i === 0 ? 1 : seq + step;
            seqIds[i] = seq;
        }
        const xyz = new Float32Array(n * GlyphBackbone.length * 3);
        for (let i = 0; i < xyz.length; i++) {
            const k = i % 3;
            last[k] += next();
            xyz[i] = last[k] * scale;
        }
        chains.push({ id: c.id, seq: c.seq, seqIds, xyz });
    }
    return { key, pdb: e.pdb, width: e.width, height: e.height, depth: e.depth, chains };
}

const ThreeLetter: Record<string, string> = {
    A: 'ALA', R: 'ARG', N: 'ASN', D: 'ASP', C: 'CYS', Q: 'GLN', E: 'GLU', G: 'GLY', H: 'HIS', I: 'ILE',
    L: 'LEU', K: 'LYS', M: 'MET', F: 'PHE', P: 'PRO', S: 'SER', T: 'THR', W: 'TRP', Y: 'TYR', V: 'VAL',
};

/** the letter as an mmCIF (one entity a chain), for Mol*'s parser */
export function glyphMmcif(glyph: Glyph): string {
    const lines: string[] = [`data_${glyph.key}_${glyph.pdb}`, 'loop_', '_entity.id', '_entity.type'];
    glyph.chains.forEach((_, i) => lines.push(`${i + 1} polymer`));
    lines.push('loop_', ...['group_PDB', 'id', 'type_symbol', 'label_atom_id', 'label_comp_id', 'label_asym_id', 'label_entity_id',
        'label_seq_id', 'auth_seq_id', 'auth_asym_id', 'Cartn_x', 'Cartn_y', 'Cartn_z', 'occupancy', 'B_iso_or_equiv', 'pdbx_PDB_model_num'].map(f => `_atom_site.${f}`));
    let id = 0;
    glyph.chains.forEach((c, ci) => {
        for (let r = 0; r < c.seq.length; r++) {
            const comp = ThreeLetter[c.seq[r]] ?? 'UNK';
            for (let a = 0; a < GlyphBackbone.length; a++) {
                const o = (r * GlyphBackbone.length + a) * 3;
                const name = GlyphBackbone[a];
                lines.push(`ATOM ${++id} ${name[0]} ${name} ${comp} ${c.id} ${ci + 1} ${c.seqIds[r]} ${c.seqIds[r]} ${c.id} ${c.xyz[o].toFixed(1)} ${c.xyz[o + 1].toFixed(1)} ${c.xyz[o + 2].toFixed(1)} 1 0 1`);
            }
        }
    });
    lines.push('#', '');
    return lines.join('\n');
}

/**
 * The glyphs of `name`, ' ' between words and '\n' at a line break: letters as capitals, digits by `DigitGlyphs`, blanks
 * and - _ . / as a word space, anything else (a glyph the alphabet does not have) skipped; at most `maxGlyphs` glyphs
 */
export function nameGlyphKeys(name: string, maxGlyphs = MaxNameGlyphs): string[] {
    const keys: string[] = [];
    let glyphs = 0;
    const trim = () => { while (keys.length > 0 && (keys[keys.length - 1] === ' ' || keys[keys.length - 1] === '\n')) keys.pop(); };
    for (const ch of name.toUpperCase()) {
        if (glyphs >= maxGlyphs) break;
        if (ch === '\n') {
            // a line break: the next word starts a line
            trim();
            if (keys.length > 0) keys.push('\n');
            continue;
        }
        if (/[\s\-_./]/.test(ch)) {
            if (keys.length > 0 && keys[keys.length - 1] !== ' ' && keys[keys.length - 1] !== '\n') keys.push(' ');
            continue;
        }
        const key = ch >= 'A' && ch <= 'Z' ? ch : DigitGlyphs[ch];
        if (!key) continue;
        keys.push(key);
        glyphs++;
    }
    trim();
    return keys;
}

/** a glyph's size (A); its depth, toward the viewer, when known */
export type GlyphSize = { width: number, height: number, depth?: number };

/** a letter of a laid-out name: its glyph, its centre's x and its baseline's y, from the block's bottom-left corner */
export type PlacedGlyph = { key: string, x: number, y: number };

/**
 * The name in lines no wider than `maxWidth` (a word that is wider alone is cut between letters; a letter is never
 * scaled), a '\n' key ending a line: words fill a line, the lines are centred, from the top down. Returns the block's size
 */
export function layoutName(keys: ReadonlyArray<string>, size: (key: string) => GlyphSize, maxWidth: number): { glyphs: PlacedGlyph[], width: number, height: number } {
    // the words, then the lines: each line a list of words, each word a list of keys
    const words: string[][] = [];
    for (const k of keys) {
        if (k === ' ') words.push([]);
        // a line break is a word of its own: it ends the line
        else if (k === '\n') words.push(['\n'], []);
        else if (words.length === 0) words.push([k]);
        else words[words.length - 1].push(k);
    }
    const wordWidth = (w: string[]) => w.reduce((s, k, i) => s + size(k).width + (i > 0 ? GlyphGap : 0), 0);
    const lines: string[][][] = [];
    let line: string[][] = [], lineWidth = 0;
    const pushWord = (w: string[]) => {
        if (w[0] === '\n') {
            if (line.length > 0) lines.push(line);
            line = []; lineWidth = 0;
            return;
        }
        const ww = wordWidth(w);
        const add = line.length > 0 ? WordSpace + ww : ww;
        if (line.length > 0 && lineWidth + add > maxWidth) {
            lines.push(line);
            line = []; lineWidth = 0;
            pushWord(w);
            return;
        }
        if (line.length === 0 && ww > maxWidth && w.length > 1) {
            // too wide alone: as many letters as fit (at least one), the rest on the next line
            let n = 1, width = size(w[0]).width;
            while (n < w.length && width + GlyphGap + size(w[n]).width <= maxWidth) width += GlyphGap + size(w[n++]).width;
            lines.push([w.slice(0, n)]);
            pushWord(w.slice(n));
            return;
        }
        line.push(w);
        lineWidth += add;
    };
    for (const w of words) if (w.length > 0) pushWord(w);
    if (line.length > 0) lines.push(line);

    const widths = lines.map(l => l.reduce((s, w, i) => s + wordWidth(w) + (i > 0 ? WordSpace : 0), 0));
    const heights = lines.map(l => Math.max(0, ...l.flat().map(k => size(k).height)));
    const width = Math.max(0, ...widths);
    const height = heights.reduce((s, h) => s + h, 0) + Math.max(0, lines.length - 1) * LineGap;
    const glyphs: PlacedGlyph[] = [];
    let top = height;
    lines.forEach((l, i) => {
        const y = top - heights[i];
        let x = (width - widths[i]) / 2;
        l.forEach((w, j) => {
            if (j > 0) x += WordSpace;
            w.forEach((k, m) => {
                if (m > 0) x += GlyphGap;
                const gw = size(k).width;
                glyphs.push({ key: k, x: x + gw / 2, y });
                x += gw;
            });
        });
        top = y - LineGap;
    });
    return { glyphs, width, height };
}

const tmpToward = Vec3();

/**
 * The rest pose of a letter whose centre's x and baseline's y are (x, y) from `origin` along `right` and `up`: the
 * letter's x along `right`, its y along `up`, its z (the viewer's side) along right x up. A rotation, never a mirror,
 * never a scale: `right` and `up` must be orthonormal
 */
export function letterPose(out: Mat4, origin: Vec3, right: Vec3, up: Vec3, x: number, y: number): Mat4 {
    Vec3.cross(tmpToward, right, up);
    Mat4.setIdentity(out);
    out[0] = right[0]; out[1] = right[1]; out[2] = right[2];
    out[4] = up[0]; out[5] = up[1]; out[6] = up[2];
    out[8] = tmpToward[0]; out[9] = tmpToward[1]; out[10] = tmpToward[2];
    out[12] = origin[0] + right[0] * x + up[0] * y;
    out[13] = origin[1] + right[1] * x + up[1] * y;
    out[14] = origin[2] + right[2] * x + up[2] * y;
    return out;
}
