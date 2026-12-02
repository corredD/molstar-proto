"""Download CA-only chains from the RCSB ModelServer (gzip wire), 5 workers, resumable.
Manifest digits/dl/manifest.tsv: id asym wire_bytes status."""
import json, os, subprocess, sys, threading
from concurrent.futures import ThreadPoolExecutor
D = os.path.expanduser('~/molstar-votr-lanes/_alphabet/digits')
pool = json.load(open(D+'/pool.json'))
LIMIT = 140e6
lock = threading.Lock(); total=[0]; done={}
mf = D+'/dl/manifest.tsv'
if os.path.exists(mf):
    for l in open(mf):
        p=l.split('\t'); done[p[0]]=(int(p[2]),p[3].strip()); total[0]+=int(p[2])
out = open(mf,'a')
def job(e):
    pid, asym, _ = e; key=f'{pid}_{asym}'
    if key in done or total[0] > LIMIT: return
    fn=f'{D}/dl/{key}.cif.gz'
    url=f'https://models.rcsb.org/v1/{pid}/atoms?label_atom_id=CA&label_asym_id={asym}&encoding=cif'
    r=subprocess.run(['curl','-s','-m','60','-H','Accept-Encoding: gzip','-o',fn+'.tmp','-w','%{http_code} %{size_download}',url],capture_output=True,text=True)
    try: code,n=r.stdout.split(); n=int(n)
    except Exception: code,n='err',0
    st='ok' if code=='200' and n>200 else code
    if st=='ok': os.rename(fn+'.tmp',fn)
    elif os.path.exists(fn+'.tmp'): os.remove(fn+'.tmp')
    with lock:
        total[0]+=n; out.write(f'{key}\t{pid}\t{n}\t{st}\n'); out.flush()
        if len(done)%250==0: print(total[0]/1e6,'MB',flush=True)
        done[key]=(n,st)
with ThreadPoolExecutor(5) as ex: list(ex.map(job,pool))
print('total MB',total[0]/1e6)
