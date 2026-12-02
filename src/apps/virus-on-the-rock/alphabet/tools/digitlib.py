"""Shared helpers for the digit search: CIF CA parsing, trace sampling, glyph masks, rasterising.
Convention: view coords p = M @ (xyz - centroid); x right, y up, z toward the viewer. det(M)=+1."""
import gzip, numpy as np, io
from scipy.ndimage import gaussian_filter

def read_ca(path):
    """-> dict chain -> (n,3) array of CA in order (model 1, first altloc). Chains keyed by label_asym_id."""
    txt = gzip.open(path, 'rt').read() if path.endswith('.gz') else open(path).read()
    lines = txt.split('\n'); cols = []; i = 0
    while i < len(lines):
        if lines[i].startswith('_atom_site.'):
            while lines[i].startswith('_atom_site.'): cols.append(lines[i].strip()[11:]); i += 1
            break
        i += 1
    if not cols: return {}
    ix = {c: k for k, c in enumerate(cols)}
    out = {}; seen = set(); firstmodel = None
    for l in lines[i:]:
        if l.startswith('#') or l.startswith('loop_') or l.startswith('_'): break
        f = l.split()
        if len(f) < len(cols): continue
        m = f[ix['pdbx_PDB_model_num']] if 'pdbx_PDB_model_num' in ix else '1'
        if firstmodel is None: firstmodel = m
        if m != firstmodel: continue
        if 'label_atom_id' in ix and f[ix['label_atom_id']] != 'CA': continue
        alt = f[ix['label_alt_id']] if 'label_alt_id' in ix else '.'
        key = (f[ix['label_asym_id']], f[ix['label_seq_id']] if 'label_seq_id' in ix else l)
        if alt not in ('.', '?', 'A') or key in seen: continue
        seen.add(key)
        out.setdefault(f[ix['label_asym_id']], []).append((float(f[ix['Cartn_x']]), float(f[ix['Cartn_y']]), float(f[ix['Cartn_z']])))
    return {k: np.array(v) for k, v in out.items()}

def trace_points(chains, step=1.6, gap=4.5, minres=120):
    """Interpolate the CA polyline of each chain every `step` A; break at gaps > `gap` A. Chains with < minres CA dropped."""
    pts = []
    for c in chains.values():
        if len(c) < minres: continue
        d = np.linalg.norm(np.diff(c, axis=0), axis=1)
        for k in range(len(c) - 1):
            if d[k] > gap: continue
            n = max(1, int(np.ceil(d[k] / step)))
            t = np.arange(n)[:, None] / n
            pts.append(c[k] + (c[k+1] - c[k]) * t)
        pts.append(c[-1:])
    return np.vstack(pts) if pts else np.zeros((0, 3))

def fib_dirs(n):
    i = np.arange(n) + .5; phi = np.arccos(1 - 2*i/n); th = np.pi*(1 + 5**.5)*i
    return np.stack([np.cos(th)*np.sin(phi), np.sin(th)*np.sin(phi), np.cos(phi)], 1)

def view_mats(n_dirs, n_ang):
    """(n_dirs*n_ang,3,3) rotations M with rows = view x,y,z axes. z = direction toward viewer (full sphere = front+back)."""
    Ms = []
    for z in fib_dirs(n_dirs):
        up = np.array([0, 1., 0]) if abs(z[1]) < .9 else np.array([1., 0, 0])
        x = np.cross(up, z); x /= np.linalg.norm(x); y = np.cross(z, x)
        for a in np.arange(n_ang) * 2*np.pi / n_ang:
            c, s = np.cos(a), np.sin(a)
            Ms.append(np.stack([c*x + s*y, -s*x + c*y, z]))
    return np.array(Ms)

# ---------- glyphs ----------
H, W = 64, 48   # normalised raster: glyph bbox fills the whole image
def glyph_masks():
    """-> dict digit -> list of (mask HxW bool, aspect w/h of the original glyph bbox, stroke label)."""
    import matplotlib; matplotlib.use('Agg')
    from matplotlib.textpath import TextPath
    from matplotlib.font_manager import FontProperties
    from matplotlib.path import Path
    from PIL import Image, ImageDraw
    from scipy.ndimage import binary_dilation, binary_erosion
    out = {}
    for d in '0123456789':
        out[d] = []
        for wt, dil in (('normal', -1), ('normal', 0), ('bold', 0), ('bold', 1)):
            tp = TextPath((0, 0), d, size=100, prop=FontProperties(family='DejaVu Sans', weight=wt))
            polys = tp.to_polygons(closed_only=True)
            allp = np.vstack(polys); lo, hi = allp.min(0), allp.max(0)
            S = 4  # supersample
            img = Image.new('1', (W*S, H*S), 0)
            # even-odd fill via XOR of polygons
            for p in polys:
                q = (p - lo) / (hi - lo) * [W*S - 1, H*S - 1]; q[:, 1] = H*S - 1 - q[:, 1]
                m = Image.new('1', (W*S, H*S), 0); ImageDraw.Draw(m).polygon([tuple(v) for v in q], fill=1)
                img = Image.fromarray(np.array(img) ^ np.array(m))
            a = np.array(img.resize((W, H), Image.BILINEAR if False else Image.BOX).convert('L')) > 127
            if dil > 0: a = binary_dilation(a, iterations=dil)
            if dil < 0: a = binary_erosion(a, iterations=-dil)
            asp = (hi[0]-lo[0]) / (hi[1]-lo[1])
            out[d].append((a, asp, f'{wt}+{dil}'))
    return out

# ---------- rasterising ----------
def project(pts, Ms):
    """pts (P,3) centred; Ms (K,3,3) -> (K,P,2)"""
    return np.einsum('kij,pj->kpi', Ms[:, :2, :], pts)

def raster(xy, sigma_px, thresh):
    """xy (K,P,2) projected points in A -> binary images (K,H,W) after fitting each bbox to the raster
    (anisotropic stretch). Returns imgs, aspect (w/h of the bbox), bbox h in A."""
    lo = xy.min(1); hi = xy.max(1); ext = np.maximum(hi - lo, 1e-3)
    u = (xy - lo[:, None]) / ext[:, None]
    ix = np.clip((u[..., 0] * (W - 1) + .5).astype(int), 0, W-1)
    iy = np.clip(((1 - u[..., 1]) * (H - 1) + .5).astype(int), 0, H-1)   # row 0 = top (y up)
    K = xy.shape[0]; imgs = np.zeros((K, H, W), np.float32)
    imgs[np.repeat(np.arange(K), xy.shape[1]), iy.ravel(), ix.ravel()] = 1
    imgs = gaussian_filter(imgs, (0, sigma_px, sigma_px)) > thresh
    return imgs, ext[:, 0] / ext[:, 1], ext

def sigma_thresh(px_per_A, radius_A=2.7):
    r = max(radius_A * px_per_A, 0.9); sg = max(r / 1.6, 0.7)
    return sg, float(np.exp(-r*r / (2*sg*sg)) / (np.sqrt(2*np.pi) * sg))

def pxperA(xy):
    ext = np.maximum(xy.max(1) - xy.min(1), 1e-3)
    return float(np.exp(np.mean(np.log(np.stack([W / ext[:, 0], H / ext[:, 1]], 1)))))

NV = 4   # stroke variants per digit
def glyph_stack():
    """-> dict of float32 matrices (nG,H*W): G glyph, Gp glyph dilated 2px (tolerance), core (ridge of the strokes); meta list (digit, aspect, label)"""
    from scipy.ndimage import binary_dilation, distance_transform_edt as edt
    g = glyph_masks(); Gs = []; Gp = []; C = []; meta = []
    for d in '0123456789':
        basp = g[d][2][1]
        for m, asp, lab in g[d]:
            e = edt(m); Gs.append(m.ravel()); Gp.append(binary_dilation(m, iterations=2).ravel()); C.append((m & (e >= 0.55*e.max())).ravel()); meta.append((d, basp, lab))
    f = lambda a: np.array(a, np.float32)
    return {'G': f(Gs), 'Gp': f(Gp), 'C': f(C), 'Nb': 1 - f(Gp)}, meta

ASP_LO, ASP_HI = 0.65, 1.5
def score_iou(imgs, asp, GS, meta):
    """imgs (K,H,W) bool -> score (K,nG) = P^2 * Rcore * sqrt(Rarea) * N; P = share of the trace silhouette inside the glyph (2px tolerance),
    Rcore = share of the glyph ridge covered by the silhouette, Rarea = share of glyph area covered. -1 where aspect is off.
    Blobs lose on P (they spill over holes/corners); thin-but-right traces lose only a little on Rarea."""
    T = imgs.reshape(len(imgs), -1).astype(np.float32); nT = np.maximum(T.sum(1)[:, None], 1)
    P = (T @ GS['Gp'].T) / nT
    Rc = (T @ GS['C'].T) / np.maximum(GS['C'].sum(1)[None], 1)
    Ra = (T @ GS['G'].T) / np.maximum(GS['G'].sum(1)[None], 1)
    N = 1 - (T @ GS['Nb'].T) / np.maximum(GS['Nb'].sum(1)[None], 1)   # share of the glyph's empty space (beyond 2px) left empty
    sc = P**2 * Rc * np.sqrt(Ra) * N
    ga = np.array([m[1] for m in meta])
    ok = (asp[:, None] / ga[None] > ASP_LO) & (asp[:, None] / ga[None] < ASP_HI)
    return np.where(ok, sc, -1)

def chamfer(img, gmask):
    from scipy.ndimage import distance_transform_edt as edt
    if not img.any(): return 1.0
    dg = edt(~gmask); dt = edt(~img)
    return float((dg[img].mean() + dt[gmask].mean()) / H)   # fraction of image height

def components(chains, minres=120, link=8.0):
    """Group chains into contact components (min CA-CA < link A). Returns list of lists of chain ids (size >= 2)."""
    from scipy.spatial import cKDTree
    ids = [c for c, x in chains.items() if len(x) >= minres]; trees = {c: cKDTree(chains[c]) for c in ids}
    par = {c: c for c in ids}
    def fnd(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for i, a in enumerate(ids):
        for b in ids[i+1:]:
            if fnd(a) != fnd(b) and trees[a].query(chains[b], distance_upper_bound=link)[0].min() < link: par[fnd(a)] = fnd(b)
    g = {}
    for c in ids: g.setdefault(fnd(c), []).append(c)
    return [v for v in g.values() if len(v) >= 2]

def load_key(D, key):
    """key 'pid_A' (phase 1, one chain) or 'pid_eN|A,B,C' (phase 2, chains of one entity). -> dict chain->CA array"""
    if '|' in key:
        k, cs = key.split('|'); ch = read_ca(f'{D}/dl2/{k}.cif.gz'); return {c: ch[c] for c in cs.split(',') if c in ch}
    return read_ca(f'{D}/dl/{key}.cif.gz')

def auth_map(path):
    """label_asym_id -> auth_asym_id for a ModelServer CA cif."""
    txt = gzip.open(path, 'rt').read(); lines = txt.split('\n'); cols = []; i = 0
    while not lines[i].startswith('_atom_site.'): i += 1
    while lines[i].startswith('_atom_site.'): cols.append(lines[i].strip()[11:]); i += 1
    a, b = cols.index('label_asym_id'), cols.index('auth_asym_id'); m = {}
    for l in lines[i:]:
        if l.startswith('#'): break
        f = l.split()
        if len(f) > b: m.setdefault(f[a], f[b])
    return m
