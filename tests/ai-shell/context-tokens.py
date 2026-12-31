import json,tiktoken
e=tiktoken.get_encoding('o200k_base');d=json.load(open('tests/ai-shell/context-bench.json'))
def n(x):return len(e.encode(json.dumps(x,ensure_ascii=False,separators=(',',':'))))
print('whole raw source',len(e.encode(d['whole'])),'map',n(d['map']))
for r in d['list']:print(r['q'],n(r['response']))
print('selected contexts total',sum(n(x['response']) for x in d['list']))
