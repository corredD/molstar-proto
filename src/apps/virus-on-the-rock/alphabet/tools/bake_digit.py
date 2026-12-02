"""Bake a digit from a PDB chain in the view the digit search found: view = R @ (xyz - centroid) (x right, y up),
backbone N/CA/C/O of amino acids, x centred, baseline y=0, z centred, real size. Writes letters/<name>.json like bake.py.
Usage: bake_digit.py <mmcif> <digit> <name> (rotation and centroid from digits/candidates.json)."""
import sys, json, numpy as np
cif, digit, name = sys.argv[1:4]
cands = json.load(open('digits/candidates.json'))
cands = cands['candidates'] if isinstance(cands, dict) else cands
pdb = cif.split('/')[-1].split('_')[0].lower()
c = next(e for e in cands if e['digit'] == digit and e['pdb'].lower() == pdb)
R, cen = np.array(c['rotation']), np.array(c['centroid'])
AA = set('ALA ARG ASN ASP CYS GLN GLU GLY HIS ILE LEU LYS MET PHE PRO SER THR TRP TYR VAL MSE SEC PYL'.split())
cols, rows, inloop = [], [], False
for line in open(cif):
    if line.startswith('_atom_site.'): cols.append(line.split('.')[1].strip()); inloop = True; continue
    if inloop and (line.startswith('ATOM') or line.startswith('HETATM')):
        f = dict(zip(cols, line.split()))
        if f['label_comp_id'] in AA and f['label_atom_id'] in ('N', 'CA', 'C', 'O') and f['label_asym_id'] in c['label_asym'] and f.get('pdbx_PDB_model_num', '1') == '1':
            rows.append([f['auth_asym_id'], f['label_comp_id'], f['auth_seq_id'], '', f['label_atom_id'], '', float(f['Cartn_x']), float(f['Cartn_y']), float(f['Cartn_z'])])
p = (np.array([r[6:9] for r in rows]) - cen) @ R.T
lo, hi = p.min(0), p.max(0)
p += np.array([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2])
out = {'letter': digit, 'pdb': pdb, 'width': float(hi[0] - lo[0]), 'height': float(hi[1] - lo[1]), 'depth': float(hi[2] - lo[2]),
       'atoms': [r[:6] + [round(float(x), 3) for x in q] for r, q in zip(rows, p)]}
json.dump(out, open(f'letters/{name}.json', 'w'))
print(name, pdb, len(rows), 'atoms', f"{out['width']:.0f}x{out['height']:.0f}x{out['depth']:.0f} A", 'det', round(float(np.linalg.det(R)), 3))
