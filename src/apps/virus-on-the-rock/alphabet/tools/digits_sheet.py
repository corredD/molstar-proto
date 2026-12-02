"""Rank fine.json, write candidates (top 12 distinct entries per digit) and one CA-trace sheet per digit.
Usage: digits_sheet.py  -> digits/fine_ranked.json, digits/sheet_<d>.png"""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from digitlib import *
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
D = os.path.expanduser('~/molstar-votr-lanes/_alphabet/digits')
res = json.load(open(D + '/fine.json'))
ranked = {}
for d in '0123456789':
    di = int(d); rows = sorted([r for r in res if r[1] == di], key=lambda r: -r[2])
    pdbs = set(); keep = []
    for r in rows:
        pid = r[0].split('_')[0]
        if pid in pdbs: continue
        pdbs.add(pid); keep.append(r)
    ranked[d] = keep[:12]
json.dump(ranked, open(D + '/fine_ranked.json', 'w'))
for d, rows in ranked.items():
    fig, axs = plt.subplots(3, 4, figsize=(12, 13.5))
    for ax, r in zip(axs.ravel(), rows):
        key, di, sc, M, v, npts, nch = r; M = np.array(M)
        ch = load_key(D, key); ch = {c: x for c, x in ch.items() if len(x) >= 120}
        allp = np.vstack(list(ch.values())); c0 = allp.mean(0)
        ax.set_aspect('equal'); ax.axis('off')
        for x in ch.values():
            q = (x - c0) @ M.T; dd = np.linalg.norm(np.diff(q, axis=0), axis=1)
            br = np.where(dd > 4.5)[0] + 1
            for seg in np.split(q, br): ax.plot(seg[:, 0], seg[:, 1], lw=2.6, color='k', solid_capstyle='round')
        ax.set_title(f'{key.split("_")[0]} {key.split("_",1)[1]}  score {sc:.3f}  ({npts} pts)', fontsize=10)
    for ax in axs.ravel()[len(rows):]: ax.axis('off')
    fig.suptitle(f'digit {d}: top {len(rows)} CA traces (one chain, best view)', fontsize=14)
    fig.tight_layout(); fig.savefig(f'{D}/sheet_{d}.png', dpi=70); plt.close(fig)
print({d: [(r[0], round(r[2], 3)) for r in rows[:3]] for d, rows in ranked.items()})
