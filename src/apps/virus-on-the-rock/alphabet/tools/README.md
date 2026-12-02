# Alphabet tools

How `../protein-alphabet.json` and the digit picks were made (Ludo, 2026-12-01). The scripts run from a working
folder, `~/molstar-votr-lanes/_alphabet` (their paths), and are kept here as the record, not as part of the app.

What is not in the repository:
- Howarth's `AlphabetPDB.zip` and `.pse` files (non-commercial use; see `../README.md`).
- The downloaded PDB chains (about 130 MB).
- The baked letter JSONs (`letters/`), which `../encode-alphabet.mjs` reads.

## Letters (Mark Howarth's alphabet)

- `pse_peek_lib.py` reads a `.pse` with an unpickler that only allows PyMOL's session class and plain data, never code.
- `bake.py` writes `letters/<L>.json`. It keeps the cartoon-shown chains, backbone N/CA/C/O, in Howarth's view
  (x right, y up), x centred, baseline y = 0, at real size.
- `pse_explore*.py`, `pse_vis.py`, `pse_export.py`, `plot.py`, `trace_grid.py`, `rotgrid.py` and `cand8.py` are the
  checks: the view convention, the shown chains, and 8 views per letter.

## Digits

- `digits_*.py` and `digitlib.py`: the search over 5,000 representative PDB chains. `digits/README.md` has the method,
  the pool and the results; `digits/candidates.json` holds the top 12 a digit with their views (no mirror);
  `digits/all_cartoons.png` shows the top 3.
- `bake_digit.py` bakes a pick like a letter, e.g. 6 and 9 from 7phy chain A (`letters/D6.json`, `D9.json`).
- `chroma_glyphs.py` generates digits with Chroma's ShapeConditioner (Ingraham et al., Nature 2023) on a CUDA GPU, for
  the digits the search did not find (2, 4, 5, 8). Not run yet. The weights need an API key from Generate Biomedicines.

## Text

- `compose.py out.cif 'LINE' ...` writes text as one mmCIF, with one chain per letter chain and the credit in the
  header. `out/autinlab-scripps-2026.cif.gz` is AUTINLAB / Scripps / 2026 by Ludo, with 0 = O, 2 = Z and 6 = 7phy.
- `render.cxc` is the ChimeraX render (`out/autinlab-scripps-2026.png`).
