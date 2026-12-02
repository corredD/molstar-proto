"""Write ChimeraX scripts that render the top-3 candidates per digit as cartoons in the matched view.
Reads digits/candidates.json (digit, pdb, chains(auth), rotation, centroid). Writes digits/cxc/<d>.cxc and runs ChimeraX."""
import json, os, subprocess, sys
D = os.path.expanduser('~/molstar-votr-lanes/_alphabet/digits')
cand = json.load(open(D + '/candidates.json'))
os.makedirs(D + '/cxc', exist_ok=True); os.makedirs(D + '/cartoon', exist_ok=True)
per = {}
for c in cand['candidates']:
    per.setdefault(c['digit'], []).append(c)
for d, rows in per.items():
    lines = ['set bgColor white', 'lighting soft', 'graphics silhouettes true width 1.5', 'windowsize 500 640']
    for i, c in enumerate(sorted(rows, key=lambda r: -r['score'])[:3]):
        M = c['rotation']; cen = c['centroid']
        t = [-sum(M[r][k] * cen[k] for k in range(3)) for r in range(3)]
        mat = ','.join(f'{M[r][0]:.6f},{M[r][1]:.6f},{M[r][2]:.6f},{t[r]:.4f}' for r in range(3))
        keep = ','.join(c['chains'])
        lines += ['close', f'open {c["pdb"]}', f'delete #1 & ~/{keep}', 'hide #1 atoms', 'show #1 cartoons', 'label delete',
                  'cartoon style #1 width 3 thick 1.2', 'color #1 bychain',
                  'view matrix camera 1,0,0,0,0,1,0,0,0,0,1,500', f'view matrix models #1,{mat}', 'view', 'zoom 1.2',
                  f'save {D}/cartoon/{d}_{i+1}_{c["pdb"]}.png width 500 height 640 supersample 3']
    lines.append('exit')
    open(f'{D}/cxc/{d}.cxc', 'w').write('\n'.join(lines) + '\n')
if len(sys.argv) > 1:
    cx = '/Applications/ChimeraX-1.10.1.app/Contents/MacOS/ChimeraX'
    for d in per: subprocess.run([cx, '--exit', '--script', f'{D}/cxc/{d}.cxc'], timeout=600)
