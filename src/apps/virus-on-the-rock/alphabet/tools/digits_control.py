"""Control: recover the letter-frame rotation of O(2wcd)/Z(4bta) by Kabsch and score it as 0 / 2 with the digit scorer."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from digitlib import *
A = os.path.expanduser('~/molstar-votr-lanes/_alphabet'); D = A + '/digits'
G, META = glyph_stack()
def kabsch(P, Q):   # find R,t: Q ~ P @ R.T + t
    pc, qc = P.mean(0), Q.mean(0); U, S, Vt = np.linalg.svd((P-pc).T @ (Q-qc)); d = np.sign(np.linalg.det(Vt.T @ U.T))
    R = Vt.T @ np.diag([1, 1, d]) @ U.T; return R, qc - R @ pc, d
for L, pdb in (('O', '2wcd'), ('Z', '4bta')):
    J = json.load(open(f'{A}/letters/{L}.json')); ch = read_ca(f'{D}/dl_ctrl/{pdb}.cif.gz')
    lj = {}
    for a in J['atoms']:
        if a[4] == 'CA': lj.setdefault(a[0], []).append(a[6:9])
    use = [c for c in lj if c in ch and len(ch[c]) == len(lj[c])]
    print(L, pdb, 'json chains', sorted(lj), 'matched', use, 'asym in cif', sorted(ch)[:14])
    P = np.vstack([ch[c] for c in use]); Q = np.array(sum([lj[c] for c in use], []))
    R, t, d = kabsch(P, Q); rms = np.sqrt(((P @ R.T + t - Q)**2).sum(1).mean())
    print('  kabsch det-sign', d, 'detR', round(np.linalg.det(R), 4), 'rmsd', round(rms, 3), 'A  (rounding 0.001 -> a mirror would give large rmsd)')
    pts = trace_points({c: ch[c] for c in use}); view = pts @ R.T + t   # letter frame
    M = np.eye(3)
    for digit in ('0', '2', '8', '6', '9', '5'):
        best = []
        xy = view[None, :, :2]
        sg, th = sigma_thresh(pxperA(xy))
        imgs, asp, ext = raster(xy, sg, th); sc = score_iou(imgs, asp, G, META)[0]
        di = '0123456789'.index(digit); print(f'  letter-frame view as {digit}: score {sc[di*NV:di*NV+NV].round(3)} aspect {asp[0]:.2f} (glyph asp {META[di*3][1]:.2f})')
    # search all poses
    Ms = view_mats(48, 16); pc = pts - pts.mean(0)
    xy = project(pc, Ms); sg, th = sigma_thresh(pxperA(xy)); imgs, asp, ext = raster(xy, sg, th); sc = score_iou(imgs, asp, G, META)
    for di, dg in enumerate('0123456789'): print(f'   search best {dg}: {sc[:, di*NV:di*NV+NV].max():.3f}', end=';')
    print()
