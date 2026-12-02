"""Compose lines of text from the baked letters into one mmCIF. Usage: compose.py out.cif 'LINE1' 'LINE2' ...
Glyphs: letters A-Z (lowercase written as capitals); digits from DIGITS; others are spaces."""
import sys, json
DIGITS = {'0': 'O', '2': 'Z', '6': 'D6', '9': 'D9'}   # 0, 2: Howarth's O and Z; 6, 9: 7phy chain A (PDB search)
GAP, SPACE, LEADING = 12.0, 45.0, 1.15
cache = {}
def glyph(ch):
    ch = ch.upper()
    key = ch if 'A' <= ch <= 'Z' else DIGITS.get(ch)
    if key is None: return None
    if key not in cache: cache[key] = json.load(open(f'letters/{key}.json'))
    return cache[key]
out, lines = sys.argv[1], sys.argv[2:]
placed, skipped = [], []
y = 0.0
for line in lines:
    items, x = [], 0.0
    for ch in line:
        g = glyph(ch)
        if g is None:
            if ch != ' ': skipped.append(ch)
            x += SPACE; continue
        items.append((ch, g, x + g['width'] / 2)); x += g['width'] + GAP
    width = x - GAP
    h = max((g['height'] for _, g, _ in items), default=0)
    y -= h * LEADING
    for ch, g, cx in items: placed.append((ch, g, cx - width / 2, y))
rows, entities, n = [], [], 0
for k, (ch, g, dx, dy) in enumerate(placed):
    seen = {}
    for a in g['atoms']:
        chain, resn, resi, icode, name, ss, x, yy, z = a
        asym = f'{k + 1}{chain}'
        if asym not in seen:
            seen[asym] = {'ent': len(entities) + 1, 'seq': 0, 'last': None}
            entities.append((asym, f"{ch.upper()} from PDB {g['pdb']} chain {chain}"))
        c = seen[asym]
        if c['last'] != (resi, icode): c['seq'] += 1; c['last'] = (resi, icode)
        n += 1
        rows.append(f"ATOM {n} {name[0]} {name} {resn} {asym} {c['ent']} {c['seq']} {resi} {asym} {x + dx:.3f} {yy + dy:.3f} {z:.3f} 1 0 1")
title = ' / '.join(lines)
pdbs = sorted({g['pdb'] for _, g, _, _ in placed})
with open(out, 'w') as f:
    f.write(f"data_protein_alphabet\n#\n_struct.title '{title}'\n")
    f.write("_struct.pdbx_descriptor 'Letters from the protein alphabet of Mark Howarth (Nat Struct Mol Biol 2015, howarthgroup.org/alphabet; non-commercial use). Backbone only, in his PyMOL views. PDB entries: " + ' '.join(pdbs) + "'\n#\n")
    f.write("loop_\n_entity.id\n_entity.type\n_entity.pdbx_description\n")
    for i, (asym, d) in enumerate(entities): f.write(f"{i + 1} polymer '{d}'\n")
    f.write("#\nloop_\n_atom_site.group_PDB\n_atom_site.id\n_atom_site.type_symbol\n_atom_site.label_atom_id\n_atom_site.label_comp_id\n_atom_site.label_asym_id\n_atom_site.label_entity_id\n_atom_site.label_seq_id\n_atom_site.auth_seq_id\n_atom_site.auth_asym_id\n_atom_site.Cartn_x\n_atom_site.Cartn_y\n_atom_site.Cartn_z\n_atom_site.occupancy\n_atom_site.B_iso_or_equiv\n_atom_site.pdbx_PDB_model_num\n")
    f.write('\n'.join(rows) + '\n#\n')
print(out, n, 'atoms', len(entities), 'chains', 'skipped', skipped)
