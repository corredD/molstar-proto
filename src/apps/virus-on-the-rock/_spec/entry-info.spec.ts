/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { parseCifText } from '../../../mol-io/reader/cif/text/parser';
import { MmcifFormat } from '../../../mol-model-formats/structure/mmcif';
import { Asset } from '../../../mol-util/assets';
import { MesoscaleExamples } from '../catalog';
import { classifyRoot, describeEntry, EntryInfos, findRootRef, pickShownStructure, readProvenance } from '../entry-info';
import { RandomStructurePdbIds } from '../random-structures';

async function readFrame(text: string) {
    const parsed = await parseCifText(text).run();
    if (parsed.isError) throw new Error(parsed.message);
    return MmcifFormat.fromFrame(parsed.result.blocks[0]);
}

const Full = `data_TEST
#
_struct.title 'A TEST VIRUS'
_exptl.method 'X-ray diffraction'
_refine.ls_d_res_high 2.90
loop_
_entity_src_gen.entity_id
_entity_src_gen.pdbx_gene_src_scientific_name
1 'Tomato bushy stunt virus'
2 'Tomato bushy stunt virus'
loop_
_citation.id
_citation.title
_citation.journal_abbrev
_citation.year
_citation.pdbx_database_id_PubMed
_citation.pdbx_database_id_DOI
1 'An older paper' 'Nature' 1977 ? ?
primary 'The primary paper' 'J. Mol. Biol.' 1984 6481803 10.1016/0022-2836(84)90045-7
`;

const PubMedOnly = `data_TEST
loop_
_citation.id
_citation.title
_citation.journal_abbrev
_citation.year
_citation.pdbx_database_id_PubMed
_citation.pdbx_database_id_DOI
primary 'No DOI here' 'EMBO J.' 1989 2548847 ?
`;

const Nothing = `data_TEST
#
_cell.length_a 10.0
`;

const Unknowns = `data_TEST
_struct.title ?
_exptl.method .
loop_
_citation.id
_citation.title
_citation.year
_citation.pdbx_database_id_PubMed
_citation.pdbx_database_id_DOI
primary ? ? ? .
`;

describe('readProvenance', () => {
    it('reads the title, organism, method, resolution and the primary citation with its DOI', async () => {
        const p = readProvenance(await readFrame(Full));
        expect(p).toEqual({
            title: 'A TEST VIRUS',
            organisms: ['Tomato bushy stunt virus'],
            method: 'X-ray diffraction',
            resolutionA: 2.9,
            citation: { title: 'The primary paper', journal: 'J. Mol. Biol.', year: 1984, pubmedId: 6481803, doi: '10.1016/0022-2836(84)90045-7' },
        });
    });

    it('keeps a PubMed id when the citation has no DOI', async () => {
        const p = readProvenance(await readFrame(PubMedOnly));
        expect(p.citation).toEqual({ title: 'No DOI here', journal: 'EMBO J.', year: 1989, pubmedId: 2548847 });
    });

    it('gives nothing, with no key set to undefined, for a file with none of the categories', async () => {
        expect(readProvenance(await readFrame(Nothing))).toEqual({});
        expect(Object.keys(readProvenance(await readFrame(Nothing)))).toEqual([]);
        expect(readProvenance(undefined)).toEqual({});
        expect(readProvenance({ kind: 'gro', name: 'x', data: {} })).toEqual({});
    });

    it('treats ? and . as missing: no year 0, no PubMed 0, no empty strings', async () => {
        expect(readProvenance(await readFrame(Unknowns))).toEqual({});
    });
});

describe('the resolution as the card prints it', () => {
    it('is rounded to a hundredth: a BinaryCIF float32 reads 2.9000000000000004', async () => {
        const frame = await readFrame('data_T\n_refine.ls_d_res_high 2.9000000000000004\n');
        expect(readProvenance(frame).resolutionA).toBe(2.9);
        const em = await readFrame('data_T\n_em_3d_reconstruction.resolution 3.456\n');
        expect(readProvenance(em).resolutionA).toBe(3.46);
    });
});

describe('classifyRoot', () => {
    const example = MesoscaleExamples[0];
    it('knows a mesoscale example by its URL', () => {
        expect(classifyRoot({ name: 'download', params: { url: example.url } }, MesoscaleExamples)).toEqual({ kind: 'example', exampleId: example.id });
    });
    it('knows the local example file by its URL too', () => {
        const nipah = MesoscaleExamples.find(e => e.id === 'cellpack-nipah')!;
        expect(classifyRoot({ name: 'download', params: { url: nipah.url } }, MesoscaleExamples)).toEqual({ kind: 'example', exampleId: 'cellpack-nipah' });
    });
    it('reads the URL of a PDB download given as an Asset.Url', () => {
        const url = 'https://www.ebi.ac.uk/pdbe/entry-files/download/2tbv.bcif';
        expect(classifyRoot({ name: 'download', params: { url: Asset.Url(url) } }, MesoscaleExamples)).toEqual({ kind: 'download', url });
    });
    it('knows a file by its name, and a file that is not there', () => {
        const file = Asset.File(new File(['x'], 'mine.cif'));
        expect(classifyRoot({ name: 'read-file', params: { file } }, MesoscaleExamples)).toEqual({ kind: 'file', name: 'mine.cif' });
        expect(classifyRoot({ name: 'read-file', params: { file: null } }, MesoscaleExamples)).toEqual({ kind: 'unknown' });
    });
    it('is unknown for anything else', () => {
        expect(classifyRoot(undefined, MesoscaleExamples)).toEqual({ kind: 'unknown' });
        expect(classifyRoot({ name: 'raw-data', params: {} }, MesoscaleExamples)).toEqual({ kind: 'unknown' });
    });
});

describe('findRootRef', () => {
    const tree = (nodes: Record<string, { parent: string, params?: unknown }>) => ({ transforms: { get: (ref: string) => nodes[ref] } });
    it('climbs a PDB structure to its data cell', () => {
        const t = tree({ data: { parent: '-=root=-' }, traj: { parent: 'data' }, model: { parent: 'traj' }, struct: { parent: 'model' } });
        expect(findRootRef(t, 'struct')).toBe('data');
    });
    it('hops through structureRef for a cellPACK part, which hangs from the root', () => {
        const t = tree({
            data: { parent: '-=root=-' }, traj: { parent: 'data' }, model: { parent: 'traj' }, base: { parent: 'model' },
            part: { parent: '-=root=-', params: { structureRef: 'base', entityId: '1' } },
        });
        expect(findRootRef(t, 'part')).toBe('data');
    });
    it('climbs a Petworld part, which hangs from the trajectory', () => {
        const t = tree({ data: { parent: '-=root=-' }, traj: { parent: 'data' }, part: { parent: 'traj' } });
        expect(findRootRef(t, 'part')).toBe('data');
    });
    it('stops on a cell it does not know', () => {
        expect(findRootRef(tree({}), 'nope')).toBeUndefined();
    });
});

describe('pickShownStructure', () => {
    const s = (ref: string, base = false) => ({ ref, cell: { transform: { tags: base ? ['mesoscale-base'] : undefined } } });
    it('is the last loaded structure that is not a mesoscale base', () => {
        const a = s('a'), b = s('b'), base = s('x', true);
        expect(pickShownStructure([a, b, base])).toBe(b);
    });
    it('follows a new load: the entry added last is the one shown', () => {
        const a = s('a'), b = s('b');
        expect(pickShownStructure([a])).toBe(a);
        expect(pickShownStructure([a, b])).toBe(b);
    });
    it('is nothing when nothing is loaded, or only a base', () => {
        expect(pickShownStructure([])).toBeUndefined();
        expect(pickShownStructure([s('x', true)])).toBeUndefined();
    });
});

describe('describeEntry journal text', () => {
    it('does not double the period of a journal abbreviation', () => {
        const m = describeEntry({ entryId: '2TBV', label: 'x', provenance: { citation: { title: 'A title', journal: 'J. Mol. Biol.', year: 1984 } }, root: { kind: 'download', url: 'u' } });
        expect(m.citationText).toBe('A title. J. Mol. Biol. 1984');
    });
});

describe('describeEntry', () => {
    const base = { entryId: '2TBV', label: '2TBV | x', provenance: {} };
    it('names a catalog capsid with its summary and its source', () => {
        const m = describeEntry({ ...base, root: { kind: 'download', url: 'u' } });
        expect(m.name).toBe(EntryInfos.capsids['2tbv'].name);
        expect(m.summary).toBe(EntryInfos.capsids['2tbv'].summary);
        expect(m.summarySource).toEqual(EntryInfos.capsids['2tbv'].source);
        expect(m.which).toBeUndefined();
    });
    it('says which one it is when several are loaded', () => {
        expect(describeEntry({ ...base, count: 3, root: { kind: 'download', url: 'u' } }).which).toBe('Last of 3 loaded');
    });
    it('shows provenance only for a PDB entry with no verified line', () => {
        const m = describeEntry({ ...base, entryId: '9XYZ', provenance: { title: 'T' }, root: { kind: 'download', url: 'u' } });
        expect(m.summary).toBeUndefined();
        expect(m.name).toBe('T');
        expect(m.provenance.title).toBe('T');
    });
    it('links a PDB id to its entry, and a citation to its DOI, else PubMed', () => {
        const withDoi = describeEntry({ ...base, provenance: { citation: { doi: '10.1/x', pubmedId: 5 } }, root: { kind: 'download', url: 'u' } });
        expect(withDoi.links).toEqual([
            { label: 'PDB 2TBV', href: 'https://www.rcsb.org/structure/2TBV' },
            { label: 'DOI 10.1/x', href: 'https://doi.org/10.1/x' },
        ]);
        const pm = describeEntry({ ...base, provenance: { citation: { pubmedId: 5 } }, root: { kind: 'download', url: 'u' } });
        expect(pm.links.map(l => l.href)).toEqual(['https://www.rcsb.org/structure/2TBV', 'https://pubmed.ncbi.nlm.nih.gov/5/']);
    });
    it('describes a mesoscale example with its paper, atom count and file', () => {
        const example = MesoscaleExamples.find(e => e.id === 'petworld-sarscov2')!;
        const m = describeEntry({ ...base, entryId: undefined, label: example.label, atomCount: 13_500_000, root: { kind: 'example', exampleId: example.id } });
        expect(m.name).toBe(example.label);
        expect(m.atomCount).toBe(13_500_000);
        expect(m.fileName).toBe('sarscov2_2-no_bonds.bcif');
        expect(m.paper?.authors).toMatch(/Ozvoldik/);
        expect(m.links.some(l => l.href.startsWith('https://doi.org/'))).toBe(true);
    });
    it('says local file for a file, with what its header gives, and no undefined text', () => {
        const m = describeEntry({ ...base, entryId: 'mine', label: 'mine', provenance: { title: 'Header title' }, root: { kind: 'file', name: 'mine.cif' } });
        expect(m.name).toBe('Header title');
        expect(m.fileName).toBe('mine.cif');
        expect(m.origin).toBe('local file');
        expect(JSON.stringify(m)).not.toMatch(/undefined|null/);
    });
});

describe('the summaries say no more than their source (review S4, S5, X1)', () => {
    const line = (id: keyof typeof EntryInfos.capsids) => EntryInfos.capsids[id].summary;
    it('2plv does not give the 2.4 A of the Sabin structure of another entry', () => {
        expect(line('2plv')).not.toMatch(/2\.4/);
    });
    it('2buk says the 11 N-terminal residues could not be located, as the abstract does', () => {
        expect(line('2buk')).toMatch(/could not locate/);
        expect(line('2buk')).not.toMatch(/calcium/);
    });
    it('2tbv, 4rhv and 2plv do not add that the capsid is icosahedral, which their abstracts do not say', () => {
        for (const id of ['2tbv', '4rhv', '2plv'] as const) expect(line(id)).not.toMatch(/icosahedral/);
    });
});

describe('the summaries table', () => {
    it('has a summary with a source for every capsid id', () => {
        for (const id of RandomStructurePdbIds) {
            const info = EntryInfos.capsids[id];
            expect(info.name.length).toBeGreaterThan(0);
            expect(info.summary.length).toBeGreaterThan(0);
            expect(info.source.value.length).toBeGreaterThan(0);
        }
    });
    it('has a summary with a source for every mesoscale id, or lists it as provenance-only', () => {
        for (const example of MesoscaleExamples) {
            expect(example.id in EntryInfos.mesoscale).toBe(true);
            const info = EntryInfos.mesoscale[example.id];
            if (info === null) continue;
            expect(info.summary.length).toBeGreaterThan(0);
            expect(info.source.value.length).toBeGreaterThan(0);
        }
        expect(EntryInfos.mesoscale['machineryoflife']).toBeNull();
        expect(EntryInfos.mesoscale['cellpack-nipah']).toBeNull();
    });
    it('has no table row for an id that is not loadable', () => {
        const ids = new Set(MesoscaleExamples.map(e => e.id));
        for (const id of Object.keys(EntryInfos.mesoscale)) expect(ids.has(id)).toBe(true);
    });
});
