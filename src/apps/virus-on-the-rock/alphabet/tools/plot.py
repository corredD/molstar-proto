import sys, json, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
files = sys.argv[2:]
fig, axs = plt.subplots(2, len(files)//2, figsize=(3*len(files)//2, 6))
for ax, f in zip(axs.T.flat, files):
    d = json.load(open(f)); xy = d['xy']
    ax.scatter([p[0] for p in xy], [p[1] for p in xy], s=0.3, c='k'); ax.set_aspect('equal'); ax.set_title(f.split('/')[-1]); ax.axis('off')
fig.savefig(sys.argv[1], dpi=70)
