import sys
sys.path.insert(0, sys.argv[0].rsplit('/',1)[0])
from pse_peek_lib import load
s = load(sys.argv[1])
o = [n for n in s['names'] if n and n[4] == 1][0]
print('name', o[0])
m = o[5]
def shape(x, d=0, maxd=3):
    if isinstance(x, list):
        r = f"list[{len(x)}]"
        if d < maxd and x: r += ' ' + ' | '.join(shape(e, d+1, maxd) for e in x[:12])
        return '(' + r + ')'
    return type(x).__name__ + (':' + repr(x)[:40] if not isinstance(x,(bytes,)) else f':bytes{len(x)}')
for i, e in enumerate(m): print(i, shape(e, 0, 1)[:300])
