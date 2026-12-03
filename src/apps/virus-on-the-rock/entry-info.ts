/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * What the entry card says about a loaded entry (Ludo, 2026-12-02): the provenance read from the loaded mmCIF (never
 * from memory), the root of its state tree (a PDB download, a mesoscale example, a local file) and a short sourced
 * summary for the catalog's viruses. No plugin and no React: `ui/cards/entry-card-source.ts` reads the plugin.
 */

import { Column } from '../../mol-data/db';
import { MmcifFormat } from '../../mol-model-formats/structure/mmcif';
import type { ModelFormat } from '../../mol-model-formats/format';
import { Asset } from '../../mol-util/assets';
import { MesoscaleExamples, type MesoscaleExample } from './catalog';
import type { CapsidNames } from './random-structures';

export type EntrySource = { kind: 'doi' | 'url', value: string }
export type EntryPaper = { authors: string, title: string, journal: string, year: number, doi: string }
/** a verified line: the summary, its source (a DOI or a database page), and the paper where the model has one */
export type EntryInfo = { name: string, summary: string, source: EntrySource, paper?: EntryPaper }

const doi = (value: string): EntrySource => ({ kind: 'doi', value });

const PetworldPaper: EntryPaper = {
    authors: 'Ozvoldik K, Stockner T, Rammner B, Krieger E', year: 2021, doi: '10.1021/acs.jcim.1c00743',
    title: 'Assembly of Biomolecular Gigastructures and Visualization with the Vulkan Graphics API', journal: 'J Chem Inf Model 61(10):5293-5303',
};

/**
 * The summaries, each sourced by the `delphine` agent on 2026-12-02 (Crossref, PubMed and RCSB opened; the evidence is
 * in progress/2026-12-02-entry-card.md). A T number is given only where the source states it. An entry with no verified
 * line is `null`: the card shows its provenance only.
 */
export const EntryInfos: {
    capsids: Readonly<Record<keyof typeof CapsidNames, EntryInfo>>,
    mesoscale: Readonly<Record<string, EntryInfo | null>>,
} = {
    capsids: {
        '2tbv': {
            name: 'Tomato bushy stunt virus',
            summary: 'An icosahedral virus. Its source paper gives the sequence of the 387-residue coat protein, which has R and S domains.',
            source: doi('10.1016/0022-2836(84)90045-7'),
        },
        '2plv': {
            name: 'Poliovirus',
            summary: 'A picornavirus with an icosahedral capsid. Its source paper solves the Sabin type 3 strain at 2.4 Å and compares it with the Mahoney type 1 strain.',
            source: doi('10.1002/j.1460-2075.1989.tb03541.x'),
        },
        '4rhv': {
            name: 'Human rhinovirus 14',
            summary: 'An icosahedral picornavirus. Its source paper refines the structure to an R factor of 0.16, with phases extended to 2.94 Å.',
            source: doi('10.1107/S0108767387011875'),
        },
        '1al2': {
            name: 'Poliovirus P1/Mahoney, mutant V1160I',
            summary: 'A poliovirus mutant. Its source paper solves five mutants that infect cells with mutant receptors and convert more easily to a cell entry intermediate.',
            source: doi('10.1038/nsb0897-666'),
        },
        '1stm': {
            name: 'Satellite panicum mosaic virus',
            summary: 'A T=1 icosahedral virus, the smallest virus structure determined when it was published, refined at 1.9 Å.',
            source: doi('10.1038/nsb1095-882'),
        },
        '1a34': {
            name: 'Satellite tobacco mosaic virus with RNA',
            summary: 'Satellite tobacco mosaic virus (not tobacco mosaic virus) refined at 1.8 Å, with its RNA seen as 30 helical segments of nine base pairs.',
            source: doi('10.1006/jmbi.1997.1570'),
        },
        '2buk': {
            name: 'Satellite tobacco necrosis virus',
            summary: 'A satellite virus refined at 2.5 Å with the icosahedral symmetry of the particle. The 11 N-terminal residues point into the interior and calcium sites link subunits.',
            source: doi('10.1016/0022-2836(84)90047-0'),
        },
        '2ms2': {
            name: 'Bacteriophage MS2',
            summary: 'An icosahedral RNA coliphage: 180 copies of the coat protein form a T=3 lattice around a single-stranded RNA.',
            source: doi('10.1006/jmbi.1993.1616'),
        },
        '1cwp': {
            name: 'Cowpea chlorotic mottle virus',
            summary: 'An icosahedral (T=3) RNA plant virus. Its source paper gives the native form by X-ray (3.2 Å) and the swollen form by cryo-EM.',
            source: doi('10.1016/S0969-2126(01)00135-6'),
        },
        '1smv': {
            name: 'Sesbania mosaic virus',
            summary: 'A sobemovirus, an RNA plant virus, solved at 3 Å. The capsid has 60 icosahedral asymmetric units of three coat-protein copies each.',
            source: doi('10.1016/S0969-2126(01)00238-6'),
        },
        '2bbv': {
            name: 'Black beetle virus',
            summary: 'A nodavirus of insects, refined at 2.8 Å. The capsid is a T=3 quasi-equivalent lattice with RNA duplexes at the icosahedral 2-fold axes.',
            source: doi('10.1006/jmbi.1994.1014'),
        },
        '1f8v': {
            name: 'Pariacoto virus',
            summary: 'A nodavirus with a T=3 quasi-equivalent capsid. Under the shell a dodecahedral cage of RNA duplex holds about 35% of the genome (3.0 Å X-ray and cryo-EM).',
            source: doi('10.1038/83089'),
        },
        '1sva': {
            name: 'Simian virus 40',
            summary: 'Refined at 3.1 Å: VP1 pentamers are tied together by extended C-terminal arms, and five- and six-coordinated pentamers meet at defined interfaces.',
            source: doi('10.1016/S0969-2126(96)00020-2'),
        },
    },
    mesoscale: {
        'petworld-sarscov2': {
            name: 'SARS-CoV-2 virion',
            summary: 'An all-atom virion model built with the Petworld method: a coarse "pet" model at one tenth of the size, expanded back to all atoms.',
            source: doi(PetworldPaper.doi),
            paper: PetworldPaper,
        },
        'petworld-hiv': {
            name: 'HIV virion',
            summary: 'An all-atom HIV virion model built with the Petworld method (the paper of the SARS-CoV-2 model).',
            source: doi(PetworldPaper.doi),
            paper: PetworldPaper,
        },
        'cellpack-hiv1': {
            name: 'HIV-1 virion (cellPACK)',
            summary: 'A whole HIV-1 virion model generated with the cellPACK software.',
            source: doi('10.1039/c4fd00017j'),
            paper: {
                authors: 'Johnson GT, Goodsell DS, Autin L, Forli S, Sanner MF, Olson AJ', year: 2014, doi: '10.1039/c4fd00017j',
                title: '3D molecular models of whole HIV-1 virions generated with cellPACK', journal: 'Faraday Discuss 169:23-44',
            },
        },
        'cellpack-exosome': {
            name: 'Exosome (cellPACK)',
            summary: 'An integrative structural model of exosomes, small vesicles released from cells, including a 3D atomic model made with cellPACK.',
            source: doi('10.5210/jbc.v43i2.10331'),
            paper: {
                authors: 'Jimenez J, Autin L, De Cáceres II, Goodsell DS', year: 2019, doi: '10.5210/jbc.v43i2.10331',
                title: 'Integrative Modeling and Visualization of Exosomes', journal: 'J Biocommunication 43(2)',
            },
        },
        'machineryoflife': null,
        'cellpack-nipah': null,
    },
};

/** what the loaded file says about itself; a key is there only when the file has it */
export type Provenance = {
    title?: string,
    organisms?: string[],
    method?: string,
    resolutionA?: number,
    citation?: { title?: string, journal?: string, year?: number, pubmedId?: number, doi?: string },
}

type Col<T> = { rowCount: number, value(row: number): T, valueKind(row: number): Column.ValueKind };

function present(column: Col<unknown>, row: number) {
    return row < column.rowCount && column.valueKind(row) === Column.ValueKinds.Present;
}

function text(column: Col<string>, row: number): string | undefined {
    if (!present(column, row)) return void 0;
    const value = column.value(row).trim();
    return value || void 0;
}

function positive(column: Col<number>, row: number): number | undefined {
    if (!present(column, row)) return void 0;
    const value = column.value(row);
    return value > 0 ? value : void 0;
}

/** the provenance of a model's mmCIF; nothing for another format */
export function readProvenance(source: ModelFormat | undefined): Provenance {
    if (!source || !MmcifFormat.is(source)) return {};
    const { db, frame } = source.data;
    const out: Provenance = {};

    const title = text(db.struct.title, 0);
    if (title) out.title = title;

    const organisms: string[] = [];
    const addOrganisms = (column: Col<string>) => {
        for (let i = 0; i < column.rowCount; ++i) {
            const name = text(column, i);
            if (name && !organisms.includes(name)) organisms.push(name);
        }
    };
    addOrganisms(db.entity_src_gen.pdbx_gene_src_scientific_name);
    addOrganisms(db.entity_src_nat.pdbx_organism_scientific);
    if (organisms.length) out.organisms = organisms;

    const method = text(db.exptl.method, 0);
    if (method) out.method = method;

    // `refine` and `em_3d_reconstruction` are not in the typed schema: read the frame
    const resolution = (category: string, field: string) => {
        const cat = frame.categories[category];
        const f = cat?.getField(field);
        if (!cat || !f || cat.rowCount === 0 || f.valueKind(0) !== Column.ValueKinds.Present) return void 0;
        // BinaryCIF holds a float32: 2.9 reads 2.9000000000000004
        const value = Math.round(f.float(0) * 100) / 100;
        return value > 0 ? value : void 0;
    };
    const res = resolution('refine', 'ls_d_res_high') ?? resolution('em_3d_reconstruction', 'resolution');
    if (res !== void 0) out.resolutionA = res;

    const { citation } = db;
    for (let i = 0; i < citation.id.rowCount; ++i) {
        if (citation.id.value(i) !== 'primary') continue;
        const c: NonNullable<Provenance['citation']> = {};
        const t = text(citation.title, i); if (t) c.title = t;
        const j = text(citation.journal_abbrev, i); if (j) c.journal = j;
        const y = positive(citation.year, i); if (y !== void 0) c.year = y;
        const pm = positive(citation.pdbx_database_id_PubMed, i); if (pm !== void 0) c.pubmedId = pm;
        const d = text(citation.pdbx_database_id_DOI, i); if (d) c.doi = d;
        if (Object.keys(c).length) out.citation = c;
        break;
    }
    return out;
}

/** how an entry came in, from the root of its state tree */
export type EntryRoot =
    | { kind: 'example', exampleId: string }
    | { kind: 'download', url: string }
    | { kind: 'file', name: string }
    | { kind: 'unknown' }

/** the data cell's transformer name (`download`, `read-file`) and its params */
export function classifyRoot(top: { name: string, params: unknown } | undefined, examples: readonly Pick<MesoscaleExample, 'id' | 'url'>[]): EntryRoot {
    const params = top?.params as { url?: string | Asset.Url, file?: Asset.File | null } | undefined;
    if (top?.name === 'download' && params?.url) {
        const url = Asset.getUrl(params.url);
        const example = examples.find(e => e.url === url);
        return example ? { kind: 'example', exampleId: example.id } : { kind: 'download', url };
    }
    if (top?.name === 'read-file' && params?.file?.name) return { kind: 'file', name: params.file.name };
    return { kind: 'unknown' };
}

const RootRef = '-=root=-';

/**
 * The ref of the data cell a structure comes from. A cellPACK part hangs from the root and names its base structure in
 * `structureRef`: hop there first, then climb to the last cell before the root.
 */
export function findRootRef(tree: { transforms: { get(ref: string): { parent: string, params?: unknown } | undefined } }, start: string): string | undefined {
    const first = tree.transforms.get(start);
    if (!first) return void 0;
    const hop = (first.params as { structureRef?: unknown } | undefined)?.structureRef;
    let top = typeof hop === 'string' && hop && tree.transforms.get(hop) ? hop : start;
    for (let guard = 0; guard < 64; ++guard) {
        const parent = tree.transforms.get(top)?.parent;
        if (!parent || parent === RootRef) return top;
        top = parent;
    }
    return void 0;
}

/**
 * The structure the card is about: the one loaded last, so a load shows its own card (Ludo's check: load a local file,
 * the card shows it). Not the virus pill's (the first loaded, app.tsx › currentStructureRef), and not a mesoscale base.
 * Nothing in the app selects an entry, so there is no selection to follow.
 */
export function pickShownStructure<T extends { cell: { transform: { tags?: string[] } } }>(all: readonly T[]): T | undefined {
    for (let i = all.length - 1; i >= 0; --i) {
        if (!all[i].cell.transform.tags?.includes('mesoscale-base')) return all[i];
    }
    return void 0;
}

export type EntryLink = { label: string, href: string }

export type EntryCardModel = {
    name: string,
    /** "2 of 3 loaded", when several are */
    which?: string,
    /** the verified line, with its source */
    summary?: string,
    summarySource?: EntrySource,
    /** the paper of a mesoscale example */
    paper?: EntryPaper,
    provenance: Provenance,
    /** the primary citation as one line */
    citationText?: string,
    links: EntryLink[],
    atomCount?: number,
    fileName?: string,
    origin: 'PDB' | 'mesoscale example' | 'local file' | 'download',
}

const PdbIdPattern = /^[0-9][A-Za-z0-9]{3}$/;

export function describeEntry(input: {
    root: EntryRoot, entryId?: string, label: string, provenance: Provenance, atomCount?: number, index: number, count: number,
}): EntryCardModel {
    const { root, provenance } = input;
    const links: EntryLink[] = [];
    let name = provenance.title ?? input.label;
    let info: EntryInfo | null | undefined;
    let fileName: string | undefined;
    let origin: EntryCardModel['origin'] = 'download';
    const entryId = input.entryId && PdbIdPattern.test(input.entryId) ? input.entryId.toUpperCase() : void 0;

    if (root.kind === 'example') {
        origin = 'mesoscale example';
        const example = MesoscaleExamples.find(e => e.id === root.exampleId);
        info = EntryInfos.mesoscale[root.exampleId];
        name = example?.label ?? input.label;
        fileName = example?.url.split('/').pop();
    } else if (root.kind === 'file') {
        origin = 'local file';
        fileName = root.name;
    } else if (root.kind === 'download') {
        origin = entryId ? 'PDB' : 'download';
        info = entryId ? (EntryInfos.capsids as Record<string, EntryInfo | undefined>)[entryId.toLowerCase()] : void 0;
        if (info) name = info.name;
        if (entryId) links.push({ label: `PDB ${entryId}`, href: `https://www.rcsb.org/structure/${entryId}` });
    }
    const c = provenance.citation;
    if (c?.doi) links.push({ label: `DOI ${c.doi}`, href: `https://doi.org/${c.doi}` });
    else if (c?.pubmedId) links.push({ label: `PubMed ${c.pubmedId}`, href: `https://pubmed.ncbi.nlm.nih.gov/${c.pubmedId}/` });
    if (info?.paper) links.push({ label: `DOI ${info.paper.doi}`, href: `https://doi.org/${info.paper.doi}` });

    const model: EntryCardModel = { name, provenance, links, origin };
    if (c) {
        // title and journal end with a period (a journal abbreviation already has one), the year follows after a space
        const sentence = (t: string) => t.endsWith('.') ? t : `${t}.`;
        const line = [c.title && sentence(c.title), c.journal && sentence(c.journal), c.year].filter(Boolean).join(' ');
        if (line) model.citationText = line;
    }
    if (input.count > 1) model.which = `${input.index + 1} of ${input.count} loaded`;
    if (info) {
        model.summary = info.summary;
        model.summarySource = info.source;
        if (info.paper) model.paper = info.paper;
    }
    if (input.atomCount) model.atomCount = input.atomCount;
    if (fileName) model.fileName = fileName;
    return model;
}
