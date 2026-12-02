"""fine_ranked.json -> candidates.json. Rotation M: view = M @ (xyz - centroid); x right, y up, z toward the viewer; det M = +1.
The same convention as letters/*.json (checked on 2wcd/4bta by Kabsch, rmsd 0.00 A, det +1), up to the bake's re-centring.
bake.py uses row vectors, (xyz - origin) @ R, so there R = rotation.T."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from digitlib import *
D = os.path.expanduser('~/molstar-votr-lanes/_alphabet/digits')
ranked = json.load(open(D + '/fine_ranked.json')); out = []
for d, rows in ranked.items():
    for rank, (key, di, sc, M, v, npts, nch) in enumerate(rows, 1):
        M = np.array(M); assert abs(np.linalg.det(M) - 1) < 1e-6 and np.allclose(M @ M.T, np.eye(3), atol=1e-6)
        ch = load_key(D, key); ch = {c: x for c, x in ch.items() if len(x) >= 120}
        pts = trace_points(ch); cen = pts.mean(0)
        f = f'{D}/dl2/{key.split("|")[0]}.cif.gz' if '|' in key else f'{D}/dl/{key}.cif.gz'
        am = auth_map(f)
        out.append({'digit': d, 'rank': rank, 'pdb': key.split('_')[0], 'chains': [am[c] for c in ch], 'label_asym': list(ch),
                    'rotation': M.round(6).tolist(), 'centroid': cen.round(3).tolist(), 'score': round(float(sc), 4),
                    'stroke': ['thin', 'regular', 'bold', 'heavy'][v], 'ca_residues': int(sum(len(x) for x in ch.values())), 'source': 'oligomer-AU' if '|' in key else 'single-chain'})
json.dump({'convention': 'view = rotation @ (xyz - centroid); x right, y up, z toward viewer; det=+1 (no mirror); in bake.py's row form (xyz - origin) @ R use R = rotation.T; chains are auth_asym_id of the deposited model 1',
           'score': 'P^2 * Rcore * sqrt(Rarea) * N on a 64x48 raster, see README; control: 2wcd as 0 = 0.56 (letter-frame view), 4bta as 2 = 0.06',
           'candidates': out}, open(D + '/candidates.json', 'w'), indent=1)
print(len(out), 'candidates')
