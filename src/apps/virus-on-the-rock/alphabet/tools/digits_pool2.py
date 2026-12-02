"""Phase 2 pool: oligomers. 30%-identity cluster representatives (protein 100-700 aa, res<=3.5 A) restricted to entities with
3..12 copies in the deposited model; seeded sample of 350. Chains of the entity are fetched together (CA only)."""
import json, random, subprocess, os
D = os.path.expanduser('~/molstar-votr-lanes/_alphabet/digits')
def post(url, body):
    r = subprocess.run(['curl','-s','-m','120','-X','POST','-H','Content-Type: application/json','-d',json.dumps(body),'-w','\n%{size_download}',url],capture_output=True,text=True)
    out, n = r.stdout.rsplit('\n',1); open(D+'/dl/api_bytes.txt','a').write(f'{url} {n}\n'); return json.loads(out)
T = lambda a, op, v: {"type":"terminal","service":"text","parameters":{"attribute":a,"operator":op,"value":v}}
q = {"query":{"type":"group","logical_operator":"and","nodes":[
  T("entity_poly.rcsb_entity_polymer_type","exact_match","Protein"),
  T("entity_poly.rcsb_sample_sequence_length","range",{"from":100,"to":700,"include_lower":True,"include_upper":True}),
  T("rcsb_polymer_entity.pdbx_number_of_molecules","range",{"from":3,"to":12,"include_lower":True,"include_upper":True}),
  T("rcsb_entry_info.resolution_combined","less_or_equal",3.5)]},
 "return_type":"polymer_entity",
 "request_options":{"group_by":{"aggregation_method":"sequence_identity","similarity_cutoff":30},"group_by_return_type":"representatives","paginate":{"start":0,"rows":10000},"results_content_type":["experimental"]}}
r = post('https://search.rcsb.org/rcsbsearch/v2/query', q)
ids = [x['identifier'] for x in r['result_set']]; print(len(ids), 'clusters')
random.seed(20261202); random.shuffle(ids); sel = ids[:350]; out = []
for i in range(0, len(sel), 110):
    b = sel[i:i+110]
    g = post('https://data.rcsb.org/graphql', {"query": '{ polymer_entities(entity_ids:%s){ rcsb_id rcsb_polymer_entity{pdbx_number_of_molecules} entity_poly{rcsb_sample_sequence_length} } }' % json.dumps(b)})
    for e in g['data']['polymer_entities']:
        pid, eid = e['rcsb_id'].split('_'); out.append([pid.lower(), eid, e['rcsb_polymer_entity']['pdbx_number_of_molecules'], e['entity_poly']['rcsb_sample_sequence_length']])
json.dump(out, open(D+'/pool2.json','w')); print(len(out), sum(o[2]*o[3] for o in out)*45/1e6, 'MB est')
