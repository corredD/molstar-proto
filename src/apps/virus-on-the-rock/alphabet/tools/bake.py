"""Bake each Howarth letter: cartoon-visible chains, backbone N/CA/C/O of amino acids, in the session view
(x right, y up, z toward the viewer), x centred, baseline y=0, z centred. Writes letters/<L>.json."""
import sys, json, numpy as np, os
sys.path.insert(0, sys.argv[0].rsplit('/',1)[0])
from pse_peek_lib import load
AA = set('ALA ARG ASN ASP CYS GLN GLU GLY HIS ILE LEU LYS MET PHE PRO SER THR TRP TYR VAL MSE SEC PYL'.split())
BB = ('N', 'CA', 'C', 'O')
os.makedirs('letters', exist_ok=True)
for L in [chr(65+i) for i in range(26)]:
    s = load(f'raw/x/AlphabetPDB/{L}.pse')
    v = s['view']; R = np.array(v[:16]).reshape(4, 4)[:3, :3]; origin = np.array(v[19:22])
    o = [n for n in s['names'] if n and n[4] == 1][0]; m = o[5]; cs = m[4][0]
    xyz = np.array(cs[2]).reshape(-1, 3)
    rows = []
    for i, ai in enumerate(cs[3]):
        a = m[7][ai]
        if not a[20][5] or a[5] not in AA or a[6] not in BB: continue
        rows.append([a[1], a[5], a[3], a[4], a[6], a[10], *((xyz[i] - origin) @ R)])
    p = np.array([r[6:9] for r in rows], dtype=float)
    lo, hi = p.min(0), p.max(0)
    shift = np.array([-(lo[0]+hi[0])/2, -lo[1], -(lo[2]+hi[2])/2])
    p += shift
    out = {'letter': L, 'pdb': o[0].lower(), 'width': float(hi[0]-lo[0]), 'height': float(hi[1]-lo[1]), 'depth': float(hi[2]-lo[2]),
           'atoms': [[r[0], r[1], r[2], r[3], r[4], r[5], *map(lambda x: round(float(x), 3), q)] for r, q in zip(rows, p)]}
    json.dump(out, open(f'letters/{L}.json', 'w'))
    print(L, out['pdb'], len(rows), 'atoms', f"{out['width']:.0f}x{out['height']:.0f}x{out['depth']:.0f} A")
