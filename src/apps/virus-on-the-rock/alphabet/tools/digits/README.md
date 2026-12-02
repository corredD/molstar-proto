# Protein digits 0-9 (search for the Virus on the Rock alphabet)

## Method
1. Pool (seeded, `tools/digits_pool.py`, `digits_pool2.py`): RCSB sequence-identity-30% cluster representatives, protein, 150-1200 aa, resolution <= 3.5 A (X-ray/EM). All 25,014 representatives listed, 5,000 drawn at random (seed 20261201), plus controls 2wcd/4bta.
   Entity -> first `label_asym_id` via GraphQL; CA atoms only from the ModelServer (`atoms?label_atom_id=CA&label_asym_id=..`, gzip). Deposited model 1, first altloc.
   Phase 2 (oligomers): 350 more cluster representatives with 3-12 copies per asymmetric unit, all chains of the entity, split into contact components (CA-CA < 8 A) = 316 components.
2. Trace: CA polyline per chain, interpolated every 1.6 A, broken at CA-CA gaps > 4.5 A, chains < 120 CA dropped. Never mirrored; views from behind come from the full sphere.
3. Matching: 48 view directions (Fibonacci sphere, front and back) x 16 in-plane angles = 768 poses (coarse); the top 500 entries per digit are refined (3 poses each, random rotations of 10/4/1.5 deg, 160 each). The projected trace is rasterised to 64x48 (bbox stretched to the raster; aspect must be 0.65-1.5 x the digit's), thickened by 2.7 A radius (5.4 A, in angstroms not pixels).
   Glyphs: DejaVu Sans, 4 stroke weights per digit (thin, regular, bold, bold+1px).
   Score = P^2 * Rcore * sqrt(Rarea) * N: P = share of the silhouette inside the glyph (2 px tolerance), Rcore = share of the glyph's stroke ridge covered, Rarea = share of the glyph area covered, N = share of the glyph's empty space left empty. (Plain IoU rated filled blobs highly for 0/4/8; N and P fix most of that, not all, see 4.)
4. Controls (`tools/digits_control.py`): Kabsch of the deposited CA onto `letters/O.json` and `Z.json` gives rmsd 0.00 A and det +1, so the frame is the same as the letters (view = R (xyz - c), x right, y up, z to viewer, no mirror; in bake.py's row form `(xyz - origin) @ R` use R = rotation^T). In the letter frame 2wcd (12 chains) scores 0.56 as a 0 (best pose 0.58); 4bta scores 0.06 as a 2.
5. Output: `candidates.json` (top 12 distinct PDB entries per digit, 120 in all; digit, rank, pdb, chains = auth ids, rotation, centroid, score, stroke); `sheet_<d>.png` (12 CA traces in the best view); `cartoons_<d>.png` and `cartoon/<d>_<rank>_<pdb>.png` (top 3 as ChimeraX cartoons, matrix applied with `view matrix models`, then `view`); `glyphs.png`.

## Counts
- Pool: 5,002 single chains, all fetched OK (HTTP 200, non-empty; this also confirms each id exists); 350 oligomer entities, all OK.
- Downloaded: single chains 91.4 MB, oligomers 14.7 MB, search/GraphQL 3.6 MB, controls 0.2 MB, ChimeraX mmCIF for 25 entries ~22 MB (gzip of the cached files: an upper bound, a few were cached before; 96 MB uncompressed). About 132 MB in all.
- Search: 5,000 fine-refinement jobs; whole run takes ~15 min on 10 cores.

## Results
Top 3 per digit (score; chains are auth ids). 6 and 9 are one search (a 9 is a 6 turned 180 deg), so they share entries.
| digit | top 3 | read |
|---|---|---|
| 0 | 6en4 C .83, 4z0c A .81, 7vby B .81 | good (ring/crescent solenoids, toroids) |
| 1 | 9ihp l .82, 7eeb K .79, 8ovb C .76 | fair: a stem on a foot (serif 1) |
| 2 | 1k3e A .70, 9ihp l .70, 9cap B .67 | weak: stem on a foot, no real top curve |
| 3 | 4cj9 A .86, 6zsi C .73, 9xj1 F .70 | 4cj9 excellent; the rest weak |
| 4 | 8kck A .84, 8wrv A .84, 4h89 A .84 | weak: the score is lenient here, these are compact blobs |
| 5 | 2q1z B .73, 8htu D .69, 2arp F .69 | weak |
| 6 | 6i1p R .76, 7phy A .76, 2g3a A .75 | fair: 6i1p is an oval (also #1 for 8); best by eye: 7phy (6 rank 2, 9 rank 1), then 6en4 (9 rank 6) and 5xjx K (9 rank 11, 0 rank 4) |
| 7 | 7ood r .84, 9hyu R .79, 4c1b A .77 | good |
| 8 | 6i1p R .73, 4n0i F .65, 6sga FZ .63 | weak: only single loops (ovals); no two-loop shape found |
| 9 | 7phy A .77, 6i1p R .77, 2g3a A .76 | good (7phy); 5xjx, 6en4 also |

Honest view: 0, 3 (4cj9), 7 and 9/6 read well; 1 is fair; 2, 4, 5, 8 are weak and need either a bigger pool, multi-chain assemblies (bio-assembly is not used; only the asymmetric unit) or a hand pick from the 12.
Sheet titles say one chain; phase-2 entries (`pdb_eN|chains`) are multi-chain components, none made a top 12. 9ihp chain `l` (lower case) is the single chain `LA`.
Limits: one chain per entry in the main pool (Howarth's O is a 12-chain ring, so assemblies are under-sampled); the score is a ranking prefilter, the sheets must be judged by eye; DejaVu glyphs only.
