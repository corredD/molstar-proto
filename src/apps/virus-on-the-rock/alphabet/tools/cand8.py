import sys, json, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
letters = sys.argv[2:]
fig, axs = plt.subplots(len(letters), 8, figsize=(12, 1.6*len(letters)))
for r, L in enumerate(letters):
    d = json.load(open(f'view/{L}.json'))
    pts = [(m[0], p) for p, m in zip(d['xy'], d['meta']) if m[3] == 'CA']
    xy = np.array([p for _, p in pts]); xy -= xy.mean(0); ch = [c for c, _ in pts]
    for k in range(8):
        q = xy.copy()
        if k >= 4: q[:, 0] *= -1   # back view: 180 deg about y (z flips too, not drawn)
        a = np.pi/2*(k % 4); R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]); q = q @ R.T
        ax = axs[r, k]; ax.axis('off'); ax.set_aspect('equal')
        start = 0
        for i in range(1, len(q)+1):
            if i == len(q) or ch[i] != ch[start] or np.linalg.norm(q[i]-q[i-1]) > 4.5:
                ax.plot(q[start:i, 0], q[start:i, 1], lw=0.5, color='k'); start = i
        ax.set_title(f"{L} {'back ' if k>=4 else ''}{90*(k%4)}", fontsize=7)
fig.tight_layout(); fig.savefig(sys.argv[1], dpi=55)
