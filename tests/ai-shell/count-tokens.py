import json,tiktoken
enc=tiktoken.get_encoding('o200k_base')
def n(x):return len(enc.encode(json.dumps(x,ensure_ascii=False,separators=(',',':'))))
d=json.load(open('tests/ai-shell/wire-results.json'))
r=d['rows'];summary={'tokenizer':'o200k_base (proxy, not verified Astra)','small':{},'chess':{}}
s=summary['small'];s['schema']=[n(d['oldwire']),n(d['newwire'])]
for k in ['Requests','Responses']:s[k.lower()]=[sum(sum(map(n,x[p+k])) for x in r) for p in ['old','new']]
s['schema_and_requests']=[s['schema'][i]+s['requests'][i] for i in range(2)]
s['full']=[s['schema_and_requests'][i]+s['responses'][i] for i in range(2)]
s['median_ms']={x['name']:x['timingMs'] for x in r}
d=json.load(open('tests/ai-shell/chess-wire.json'));c=summary['chess'];c['source']=[len(enc.encode(d[k])) for k in ['oldSource','newSource']]
for k in ['Requests','Responses']:c[k.lower()]=[sum(map(n,d[p+k])) for p in ['old','new']]
c['requests_each']=[list(map(n,d[p+'Requests'])) for p in ['old','new']]
c['wasm_bytes']=d['wasmBytes'];c['same_wasm']=d['sameWasm'];c['median_ms']=d['times']
print(json.dumps(summary,ensure_ascii=False,indent=2));json.dump(summary,open('tests/ai-shell/token-summary.json','w'),ensure_ascii=False,indent=2)
