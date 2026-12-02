import sys, json, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
letters = [chr(65+i) for i in range(26)]
fig, axs = plt.subplots(4, 7, figsize=(14, 8))
for ax in axs.flat: ax.axis('off')
for ax, L in zip(axs.flat, letters):
    d = json.load(open(f'view/{L}.json'))
    pts = [(m[0], int(m[2]) if m[2].lstrip('-').isdigit() else 0, p) for p, m in zip(d['xy'], d['meta']) if m[3] == 'CA']
    chains = sorted(set(c for c, _, _ in pts))
    for ci, c in enumerate(chains):
        q = [(r, p) for cc, r, p in pts if cc == c]
        seg = [q[0][1]]
        for (r0, p0), (r1, p1) in zip(q, q[1:]):
            if r1 - r0 > 1:
                a = np.array(seg); ax.plot(a[:, 0], a[:, 1], lw=0.6, color=f'C{ci}'); seg = []
            seg.append(p1)
        a = np.array(seg); ax.plot(a[:, 0], a[:, 1], lw=0.6, color=f'C{ci}')
    ax.set_aspect('equal'); ax.set_title(L)
fig.tight_layout(); fig.savefig(sys.argv[1], dpi=60)
