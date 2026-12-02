import sys
sys.path.insert(0, sys.argv[0].rsplit('/',1)[0])
from pse_peek_lib import load
from collections import Counter
for path in sys.argv[1:]:
    s = load(path)
    objs = [n for n in s['names'] if n and n[4] == 1]
    for o in objs:
        m = o[5]
        c = Counter((a[1], tuple(i for i,v in enumerate(a[20]) if v)) for a in m[7])
        print(path.split('/')[-1], o[0], 'enabled', o[2], m[2], 'atoms', dict(c))
