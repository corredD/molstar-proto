"""Coarse+fine digit search over downloaded CA chains. Usage: digits_search.py [coarse|fine]"""
import sys, os, json, numpy as np
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from digitlib import *
D = os.path.expanduser('~/molstar-votr-lanes/_alphabet/digits')
G, META = glyph_stack()
MS = view_mats(48, 16)
ZD = MS[:, 2, :]

def prep(path):
    ch = load_key(D, path); pts = trace_points(ch)
    if len(pts) < 100: return None
    return pts - pts.mean(0), len(ch)

def coarse_one(item):
    key, path = item
    try: r = prep(path)
    except Exception as e: return key, None
    if r is None: return key, None
    pts, nch = r
    xy = project(pts, MS)
    sg, th = sigma_thresh(pxperA(xy))
    imgs, asp, ext = raster(xy, sg, th)
    iou = score_iou(imgs, asp, G, META)
    res = {}
    for di, d in enumerate('0123456789'):
        sub = iou[:, di*NV:di*NV+NV]; best = sub.max(1)      # per pose, best stroke
        order = np.argsort(-best); keep = []
        for k in order:
            if best[k] < 0: break
            if all(ZD[k] @ ZD[j] < 0.94 for j in keep): keep.append(k)
            if len(keep) == 3: break
        res[d] = [(float(best[k]), int(k), int(sub[k].argmax())) for k in keep]
    return key, res

mode = sys.argv[1] if len(sys.argv) > 1 else ''
if __name__ == '__main__':
    if mode == 'coarse2':
        man = [l.split('\t') for l in open(D+'/dl/manifest2.tsv')]
        items = []
        for m in man:
            if m[3].strip() != 'ok': continue
            ch = read_ca(f'{D}/dl2/{m[0]}.cif.gz')
            for comp in components(ch): items.append((f'{m[0]}|{",".join(comp)}', f'{m[0]}|{",".join(comp)}'))
        print(len(items), 'components', flush=True)
        done = {}
        with Pool(int(os.environ.get('NP', 6))) as p:
            for k, r in p.imap_unordered(coarse_one, items, chunksize=2): done[k] = r
        json.dump(done, open(D+'/coarse2.json', 'w'))
    if mode == 'coarse':
        man = [l.split('\t') for l in open(D+'/dl/manifest.tsv')]
        items = [(m[0], m[0]) for m in man if m[3].strip() == 'ok']
        items += [('2wcd_A', D+'/dl_ctrl/2wcd.cif.gz'), ('4bta_A', D+'/dl_ctrl/4bta.cif.gz')] if False else []
        done = json.load(open(D+'/coarse.json')) if os.path.exists(D+'/coarse.json') else {}
        todo = [i for i in items if i[0] not in done]
        print(len(items), 'files;', len(todo), 'new', flush=True)
        with Pool(int(os.environ.get('NP', 6))) as p:
            for n, (k, r) in enumerate(p.imap_unordered(coarse_one, todo, chunksize=4)):
                done[k] = r
                if n % 200 == 0: print(n, flush=True)
        json.dump(done, open(D+'/coarse.json', 'w'))

def rot_small(rng, sig):
    v = rng.normal(size=3); v /= np.linalg.norm(v); a = rng.normal() * np.radians(sig)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + np.sin(a)*K + (1-np.cos(a))*K@K

def refine(pts, M0, di, rng, n=160):
    best = (-1, M0, 0)
    for sig in (10, 4, 1.5):
        Ms = np.array([best[1]] + [rot_small(rng, sig) @ best[1] for _ in range(n)])
        xy = project(pts, Ms); sg, th = sigma_thresh(pxperA(xy))
        imgs, asp, ext = raster(xy, sg, th); sc = score_iou(imgs, asp, G, META)[:, di*NV:di*NV+NV]
        k, v = np.unravel_index(sc.argmax(), sc.shape)
        if sc[k, v] > best[0]: best = (float(sc[k, v]), Ms[k], int(v))
    return best

def fine_one(args):
    key, path, di, poses = args
    rng = np.random.default_rng(abs(hash((key, di))) % 2**32)
    pts, nch = prep(path)
    out = None
    for (s0, k, v) in poses:
        r = refine(pts, MS[k], di, rng)
        if out is None or r[0] > out[0]: out = r
    return key, di, out[0], out[1].tolist(), out[2], len(pts), int(nch)

if __name__ == '__main__' and mode == 'fine':
    NTOP = int(os.environ.get('NTOP', 120))
    coarse = json.load(open(D+'/coarse.json'))
    if os.path.exists(D+'/coarse2.json'): coarse.update(json.load(open(D+'/coarse2.json')))
    jobs = []
    for di, d in enumerate('0123456789'):
        rank = sorted(((v[d][0][0], k) for k, v in coarse.items() if v and v[d]), reverse=True)[:NTOP]
        jobs += [(k, k, di, coarse[k][d]) for _, k in rank]
    print(len(jobs), 'fine jobs', flush=True)
    res = []
    with Pool(int(os.environ.get('NP', 8))) as p:
        for n, r in enumerate(p.imap_unordered(fine_one, jobs, chunksize=2)):
            res.append(r)
            if n % 100 == 0: print(n, flush=True)
    json.dump(res, open(D+'/fine.json', 'w'))
