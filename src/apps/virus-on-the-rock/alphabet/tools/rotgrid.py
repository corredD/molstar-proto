import sys, json, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
letters = sys.argv[2:]
fig, axs = plt.subplots(len(letters), 4, figsize=(8, 2*len(letters)))
for r, L in enumerate(letters):
    d = json.load(open(f'view/{L}.json'))
    xy = np.array([p for p, m in zip(d['xy'], d['meta']) if m[3] == 'CA'])
    xy -= xy.mean(0)
    for k in range(4):
        a = np.pi/2*k; R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
        q = xy @ R.T; ax = axs[r, k]
        ax.plot(q[:, 0], q[:, 1], 'k.', ms=1); ax.set_aspect('equal'); ax.axis('off'); ax.set_title(f'{L} {90*k}', fontsize=8)
fig.tight_layout(); fig.savefig(sys.argv[1], dpi=60)
