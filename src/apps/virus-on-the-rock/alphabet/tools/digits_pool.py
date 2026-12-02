"""Build the digit-search pool: RCSB 30%-identity cluster representatives (protein,
150-1200 aa, res<=3.5 A), seeded random sample of 5000, plus controls; map to first asym id.
Byte counts of search/graphql responses are logged to digits/dl/api_bytes.txt."""
import json, random, subprocess, os, sys
D = os.path.expanduser('~/molstar-votr-lanes/_alphabet/digits')
def post(url, body):
    r = subprocess.run(['curl','-s','-m','120','-X','POST','-H','Content-Type: application/json','-d',json.dumps(body),'-w','\n%{size_download}',url],capture_output=True,text=True)
    out, n = r.stdout.rsplit('\n',1)
    open(D+'/dl/api_bytes.txt','a').write(f'{url} {n}\n')
    return json.loads(out)
def query(start, rows):
    return {"query":{"type":"group","logical_operator":"and","nodes":[
     {"type":"terminal","service":"text","parameters":{"attribute":"entity_poly.rcsb_entity_polymer_type","operator":"exact_match","value":"Protein"}},
     {"type":"terminal","service":"text","parameters":{"attribute":"entity_poly.rcsb_sample_sequence_length","operator":"range","value":{"from":150,"to":1200,"include_lower":True,"include_upper":True}}},
     {"type":"terminal","service":"text","parameters":{"attribute":"rcsb_entry_info.resolution_combined","operator":"less_or_equal","value":3.5}}]},
     "return_type":"polymer_entity",
     "request_options":{"group_by":{"aggregation_method":"sequence_identity","similarity_cutoff":30},"group_by_return_type":"representatives","paginate":{"start":start,"rows":rows},"results_content_type":["experimental"]}}
ids=[]; start=0
while True:
    r=post('https://search.rcsb.org/rcsbsearch/v2/query',query(start,10000))
    ids+= [x['identifier'] for x in r['result_set']]
    print(len(ids), r.get('group_by_count'), flush=True)
    if len(r['result_set'])<10000: break
    start+=10000
random.seed(20261201); random.shuffle(ids)
sel=ids[:5000]
for c in ['2WCD_1','4BTA_1']:
    if c not in sel: sel.append(c)
# map to first asym id
out=[]
for i in range(0,len(sel),200):
    b=sel[i:i+200]
    q='{ polymer_entities(entity_ids:%s){ rcsb_id rcsb_polymer_entity_container_identifiers{asym_ids} entity_poly{rcsb_sample_sequence_length} } }'%json.dumps(b)
    r=post('https://data.rcsb.org/graphql',{"query":q})
    for e in r['data']['polymer_entities'] or []:
        if e: out.append([e['rcsb_id'].split('_')[0].lower(), e['rcsb_polymer_entity_container_identifiers']['asym_ids'][0], e['entity_poly']['rcsb_sample_sequence_length']])
    print('gql',i,len(out),flush=True)
json.dump(out,open(D+'/pool.json','w'))
print(len(out))
