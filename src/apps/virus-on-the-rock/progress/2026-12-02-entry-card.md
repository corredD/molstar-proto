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

## Decided

## Learned

## Size

## Review

| Finding | Severity | Verdict | Commit / open |
| ------- | -------- | ------- | ------------- |
