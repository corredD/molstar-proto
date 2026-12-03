# A card per entry: summary and provenance (2026-12-02, lane `entry-card`)

## Brief

- **Asked** (Ludo's words, 2026-12-02): "a card for each entry describing a summary of the virus or the models, and its
  provenance. The card is at the top right corner. Can be hidden or shown with a small (i) icon next to the load
  structure button on the top left."
  **Check:** load 2TBV: the card (top right) shows its name (Tomato bushy stunt virus), a one-line summary with its
  source, and the provenance: PDB 2TBV (linked), title, organism, method and resolution, release year, the primary
  citation with its DOI (linked). Load SARS-CoV-2 (mesoscale): the card says PetWorld, its authors and paper, atom
  count, the file it came from. Load a local file: what its header gives, and "local file". Click (i): the card hides;
  again: it shows. Random to a new song: the card follows the new entry. Zen: hidden.

- **What the card shows:**
  - **Provenance, from the data, never from memory:** for a PDB or file entry, the loaded mmCIF/BCIF categories
    (`struct.title`, `entity_src_nat`/`entity_src_gen` organism, `exptl.method`, `refine.ls_d_res_high` or
    `em_3d_reconstruction.resolution`, `pdbx_database_status`/revision date, `citation` with `id = primary`: title,
    journal, year, `pdbx_database_id_DOI`); read through Mol*'s model (`MmcifFormat`, `model.sourceData`), as
    catalog.ts already does for titles. For a mesoscale example: `MesoscaleExample` fields (label, description, url),
    plus a source and paper per example in the catalog (Ozvoldik et al. 2021 for PetWorld, Johnson et al. 2014 for
    cellPACK HIV-1, Jiménez et al. 2019 for the exosome: the DOIs are in the draft paper's references; re-verify on
    Crossref).
  - **A summary for the catalog viruses:** one or two plain lines for each of the 13 `CapsidNames` entries (what the
    virus is, what it infects, its capsid: T number) and each mesoscale example, each with a source (a DOI or a
    database page). **Delegate to the `delphine` agent** to source and verify them (PubMed / Crossref / the RCSB entry
    and its primary citation); store them in a small typed table in the app (e.g. `entry-info.ts`), each with its
    `source` field. Nothing written from recall; an entry with no verified line shows provenance only.
  - The selected entry in the Entries tree, else the last loaded one. Several loaded: the card names which one it is.
- **Layout:** top right, beside/below the viewport controls (they sit top right: read `_spec/ui.md` and the HUD, keep
  them reachable), small, scrolls if long, the app's style tokens (`style.scss`, `perform-hud.scss`); the (i) toggle is a
  small icon button next to Load Structure (top left), with a title. Shown by default; the choice kept per viewer in
  localStorage (try/catch). Hidden in Zen.
- **Spec:** `_spec/ui.md` (the card, the (i) button), `_spec/features.md` (a row).
- **Tests:** `_spec/entry-info.spec.ts`: provenance read from a small mmCIF fixture (title, organism, method,
  resolution, primary citation, DOI) and from a file with none of them (the card shows what exists, no "undefined");
  every `CapsidNames` id and every `MesoscaleExamples` id either has a summary with a non-empty `source` or is listed as
  provenance-only; the card follows the selection. Plus a storybook story if the app's `ui/storybook` pattern fits.
- **Touches:** new `entry-info.ts` (pure: provenance from a model, the summaries table), new `ui/cards/entry-card.tsx`
  (or a HUD piece), `ui/perform-hud.tsx` (the (i) button and the card's slot), `catalog.ts` (source and paper per
  mesoscale example), `app.tsx` only to expose the selected/last entry if no existing port gives it. **Stays off:**
  `_spec/*.md` other than ui.md/features.md (lane motion-registry edits specs), the loop and shader code (#99).
- **Size:** ~300 production lines.
- **Lane model:** Sonnet.
- **Steps and models:** 1. read how entries, selection and the HUD work (Sonnet) 2. summaries sourced by Delphine (her
  agent) 3. entry-info.ts with its spec, failing first (Sonnet; an Opus subagent reviews the data path) 4. the card and
  the (i) button (Sonnet) 5. headless check: screenshots of 2TBV, SARS-CoV-2, a local file, the card hidden (Sonnet)
  6. checks (Sonnet) 7. gate (Opus) 8. PR.
- **Port:** 1357.
- **Memory (Ludo, 2026-12-02):** every jest run is `node --max-old-space-size=2048 node_modules/.bin/jest -w 1 <files>`;
  one build, one jest, one headless browser at a time; stop the dev server when idle and before reporting.

## Built

- `entry-info.ts` (pure): `readProvenance` (title, organism, method, resolution, primary citation with DOI / PubMed from the loaded mmCIF, `?` and `.` read as missing, resolution rounded to a hundredth), `classifyRoot` and `findRootRef` (a PDB download, a mesoscale example by its URL, a local file by its name; a cellPACK part hops through `structureRef`), `pickShownStructure`, `describeEntry` (the card's model, no empty field) and `EntryInfos`, the sourced summaries (13 capsids, 4 of 6 mesoscale examples; Machinery of Life and Nipah are `null`: provenance only).
- `entry-card-source.ts`: the plugin adapter (structures in, model out; provenance cached per file; the atom count of a group is the sum of its parts' `elementCount`).
- `ui/cards/entry-card.tsx`: `EntryCard` (pure render of the model) and `EntryCardSlot` (re-read when a sync changes `loadedEntries`).
- `ui/perform-hud.tsx` / `.scss`: the (i) under the virus pill, the card top right, the choice in `localStorage` (try/catch), hidden in Zen. `_spec/ui.md`, `_spec/features.md`. `app.tsx` untouched.
- Tests: `_spec/entry-info.spec.ts`, 27 tests, failing first (module missing; the rounding and period cases failing before their fixes).
- Headless (Playwright, Metal, 1280x720): `2026-12-02-entry-card/` 2tbv.png, 2plv.png (no DOI: PubMed link), sarscov2.png, local-file.png (2plv.cif dropped through the virus menu), hidden.png, zen.png.

## Decided

- **The card follows the entry loaded last** (Claude, lane): the brief says "the selected entry in the Entries tree, else the last loaded one"; the Entries tree has no selection and `hierarchy.selection` keeps the first loaded (the virus pill's rule, `app.tsx › currentStructureRef`), so the pill's rule would show the old entry after a file load and fail the brief's check ("load a local file: what its header gives"). For Ludo: say if the card should follow the pill instead (`pickShownStructure` is one function).
- No release year: the PDBe file has no revision history (see Learned); the card shows the citation's year.
- 1a34 and 2buk are named as the satellite viruses on the card; `CapsidNames` (name-flight, the Capsid menu) is unchanged.
- The (i) sits under the virus pill, not inside it: inside, the pill met the top-centre pill at 1280 px (they already touched there).
- The card reads the plugin itself (`EntryCardSlot` builds the adapter inside the HUD) because `app.tsx` is off limits while shape-loop runs; a later lane can wire it in `VirusOnTheRockApp.create`.
- No storybook story: the app's stories mock whole HUD alternatives, not single cards.

## Decided

## Learned

- **Delphine's sourced lines** (Crossref 200 and PubMed/RCSB abstracts read, 2026-12-02; the summaries in `entry-info.ts` use these and nothing more). Caveats she raised: no T number is stated by any source except 1stm T=1, 2ms2, 1cwp, 2bbv, 1f8v T=3, so none is given for the others; 1a34 is satellite tobacco mosaic virus (not TMV) and 2buk satellite tobacco necrosis virus (CapsidNames says "Tobacco mosaic" / "Tobacco necrosis"; the card names them as the satellite viruses and CapsidNames stays, it feeds name-flight: for Ludo); 2plv: RCSB has no DOI for its primary citation (the DOI 10.1002/j.1460-2075.1989.tb03541.x was found by Crossref search, title and first author matched) and the entry's title says type 3 while its source organism says Mahoney type 1; 2buk's RCSB organism reads "unidentified tobacco necrosis virus"; 1smv's RCSB title is the coat protein sequence paper but its primary citation is the 3 A structure paper.
  - 2tbv 10.1016/0022-2836(84)90045-7 | 2plv 10.1002/j.1460-2075.1989.tb03541.x (PubMed 2548847) | 4rhv 10.1107/S0108767387011875 | 1al2 10.1038/nsb0897-666 | 1stm 10.1038/nsb1095-882 | 1a34 10.1006/jmbi.1997.1570 | 2buk 10.1016/0022-2836(84)90047-0 | 2ms2 10.1006/jmbi.1993.1616 | 1cwp 10.1016/S0969-2126(01)00135-6 | 1smv 10.1016/S0969-2126(01)00238-6 | 2bbv 10.1006/jmbi.1994.1014 | 1f8v 10.1038/83089 | 1sva 10.1016/S0969-2126(96)00020-2
  - Mesoscale: Petworld (SARS-CoV-2 and HIV) Ozvoldik, Stockner, Rammner, Krieger, J Chem Inf Model 2021, 61(10):5293-5303, 10.1021/acs.jcim.1c00743 (list.json credits "Ozvoldik and Krieger"; "and the CellPack team" is list.json's, not the paper's; the capsid core detail is not in the paper); cellPACK HIV-1 Johnson, Goodsell, Autin, Forli, Sanner, Olson, Faraday Discuss 2014, 169:23-44, 10.1039/c4fd00017j (abstract does not say "mature"; linking the paper to the file is an inference, so the line says "HIV-1 virions generated with cellPACK"); exosome Jimenez, Autin, De Caceres, Goodsell, J Biocommunication 43(2) 2019, 10.5210/jbc.v43i2.10331 (the file name says apr2024: may be a later model); Machinery of Life and Nipah: no citable source for the model, provenance only (Nipah is not in list.json).
- **What the loaded file holds** (PDBe `*_updated.cif`, the Mol* default provider; fetched for 2tbv and 2plv): `struct.title`, `exptl.method`, `refine.ls_d_res_high`, `entity_src_gen`/`entity_src_nat`, `citation` (id `primary`, title, journal, year, PubMed id, DOI) are there. **No `pdbx_audit_revision_history` and no `pdbx_database_status`: the release year is not in the loaded file**, so the card shows the primary citation's year, not a release year (a release year would need the RCSB API: not built, the brief reads the data, not the network).

## Size

Brief ~300 production lines. Built: `entry-info.ts` 338 (of which about 120 are the sourced summaries and papers), `entry-card-source.ts` 57, `entry-card.tsx` 63, HUD 35 + scss 89 = 582. Over by the sourced text and the styles.

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
| M1 entry-card-source.ts: a scan of the entries per part (O(P²)) | must-fix (reviewer), nit by the skeptic: about 106 parts in the examples, 0.16 ms | confirmed (half; "thousands of parts" refuted) | fixed: indexed once, spec `entry-card-source.spec.ts` with an n/4n guard and a quadratic control |
| S1 the card re-read after every sync (new `loadedEntries` array) | should-fix | confirmed (minor) | fixed with M1: memo keyed on the entries' refs and labels; the dead `currentStructureLabel` dependency removed (N1) |
| S2 the card covers Mol*'s settings and screenshot panels | should-fix | confirmed (raised) | fixed: the card is hidden while a `.msp-viewport-controls-panel` is open; `settings-open.png` |
| S3 the Edit Patch drawer covers the (i) | should-fix | confirmed (minor) | fixed: the drawer starts at 98 px; headless: (i) bottom 91, drawer top 98 |
| S4 the 2plv summary gives the Sabin 2.4 A of another entry (1PVC) | should-fix | confirmed (worse than reported) | fixed, test first (3 failing) |
| S5 the 2buk summary overstates its abstract | should-fix | confirmed | fixed with S4 |
| X1 (skeptic) 2tbv, 4rhv, 2plv summaries add "icosahedral", not in their abstracts | should-fix | confirmed | fixed with S4 |
| S6 the exosome paper for the 2024 file | should-fix | refuted: mesoscope's list.json cites this DOI for this file | none |
| S7 `readEntryCard` untested | should-fix | confirmed (minor) | fixed with M1 |
| S8 the view receives the whole `PluginContext` (no port wired in `create`) | should-fix | confirmed, recorded in Decided | open: wire in `VirusOnTheRockApp.create` once `app.tsx` is free (queue) |
| N2 resolution rounded to a hundredth | nit | confirmed | left: PDB values are 2 decimals |
| N3 "From: download" for an unknown root; N4 duplicate DOI link; N5 DOI not encoded (`#`) | nit | plausible / mostly refuted | left open |
| N6 root climb duplicated from `getMesoscaleGroup`, literals instead of `MesoscaleBaseTag` | nit | confirmed | left open |
| N8 virus menu 36 px lower under the (i) | nit | confirmed, cosmetic | left open |
| X2 "N of N loaded" always the last | nit | confirmed | fixed: reads "Last of N loaded" |
| X3 a dropped `.pdb` has almost no header data (Mol*'s converter keeps HEADER and REMARK 350) | low | plausible | left open: the card says local file, the name and the atoms |
| X4 Machinery of Life has a credit link in list.json (a PDB-101 page, not a paper) | nit | confirmed | left: provenance only |
