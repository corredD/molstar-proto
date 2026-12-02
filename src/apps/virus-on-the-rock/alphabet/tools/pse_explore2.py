import sys
sys.path.insert(0, sys.argv[0].rsplit('/',1)[0])
from pse_peek_lib import load
s = load(sys.argv[1])
o = [n for n in s['names'] if n and n[4] == 1][0]
m = o[5]
print('objbase', [ (i, e if not isinstance(e,list) or len(e)<=16 else 'list%d'%len(e)) for i,e in enumerate(m[0])])
cs = m[4][0]
print('cset', [ (i, e if not isinstance(e,list) else 'list%d'%len(e)) for i,e in enumerate(cs)])
print('atom0', m[7][0])
print('atom100', m[7][100])
from collections import Counter
print('vis field candidates')
for j in range(48):
    c = Counter(repr(a[j])[:20] for a in m[7]); 
    if 1 < len(c) <= 12: print(j, c.most_common(6))
