"""Export each Howarth letter's cartoon-visible backbone, rotated into the session view (letter in xy, facing +z)."""
import sys, json, numpy as np
sys.path.insert(0, sys.argv[0].rsplit('/',1)[0])
from pse_peek_lib import load
src, out = sys.argv[1], sys.argv[2]
mode = sys.argv[3] if len(sys.argv) > 3 else 'a'
s = load(src)
v = s['view']
R = np.array(v[:16]).reshape(4, 4)[:3, :3]   # PyMOL stores column-major
if mode == 'b': R = R.T
origin = np.array(v[19:22])
o = [n for n in s['names'] if n and n[4] == 1][0]
m = o[5]
cs = m[4][0]
xyz = np.array(cs[2]).reshape(-1, 3)
idx_to_atm = cs[3]
atoms = []
for i, ai in enumerate(idx_to_atm):
    a = m[7][ai]
    if not a[20][5]: continue
    atoms.append((a, xyz[i]))
p = np.array([x for _, x in atoms]) - origin
p = p @ R   # row vector times R == R^T applied
json.dump({'n': len(atoms), 'xy': p[:, :2].tolist(), 'z': p[:, 2].tolist(),
           'meta': [[a[1], a[5], a[3], a[6], a[7], a[10], a[13] if False else a[0]] for a, _ in atoms]}, open(out, 'w'))
print(src.split('/')[-1], len(atoms))
