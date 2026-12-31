# Local compatibility comparison; no external model or API request.
import tiktoken,tokenizers,random,time,statistics,pathlib
from tokenizers import Tokenizer,Regex
from tokenizers.models import BPE
from tokenizers.pre_tokenizers import Split
from tokenizers.decoders import ByteLevel as ByteDecoder
e=tiktoken.get_encoding('o200k_base')
def byte_map():
 bs=list(range(ord('!'),ord('~')+1))+list(range(ord('¡'),ord('¬')+1))+list(range(ord('®'),ord('ÿ')+1));cs=bs[:];n=0
 for b in range(256):
  if b not in bs:bs.append(b);cs.append(256+n);n+=1
 return dict(zip(bs,map(chr,cs)))
bm=byte_map()
def string(b):return ''.join(bm[v] for v in b)
ranks=e._mergeable_ranks
vocab={string(b):r for b,r in ranks.items()}
pairs=[]
for b,r in ranks.items():
 if len(b)<2:continue
 choices=[(b[:i],b[i:]) for i in range(1,len(b)) if b[:i] in ranks and b[i:] in ranks]
 for a,c in sorted(choices,key=lambda x:(ranks[x[0]],ranks[x[1]])):pairs.append((r,string(a),string(c)))
pairs.sort(key=lambda x:x[0])
t=Tokenizer(BPE(vocab=vocab,merges=[(a,b) for _,a,b in pairs],ignore_merges=True,byte_level=True))
t.pre_tokenizer=Split(Regex(e._pat_str),behavior='isolated')
t.decoder=ByteDecoder()
t=t.compile()
docs=[pathlib.Path('games/chess/chess.trash').read_text(),pathlib.Path('tests/ai-shell/chess-packed.trash').read_text(),'Русский 中文 English 🦊','x=1; y+=3\r\n', '  spaces  \t newline\n\n', 'foo() bar(x) $f(a):f64{^a/2.0}']
rng=random.Random(42)
alphabet='abcxyz123_+-*/%=!<>@{}[]():;\n\t русский语💡'
docs += [''.join(rng.choice(alphabet) for _ in range(rng.randrange(10,1000))) for _ in range(250)]
m=0
for s in docs:
 a=e.encode_ordinary(s);b=t.encode(s).ids
 if a!=b:m+=1
print('versions',tiktoken.__version__,tokenizers.__version__,'matched',len(docs)-m,'of',len(docs),'mismatched',m)
if m:raise SystemExit('REJECT backend: token IDs differ')
ds=docs[:2]*250
def measure(fn):
 a=time.perf_counter();fn();return (time.perf_counter()-a)*1000
for name,fn in [('tiktoken batch4',lambda:e.encode_ordinary_batch(ds,num_threads=4)),('HF batch',lambda:t.encode_batch(ds))]:
 times=[measure(fn) for _ in range(7)];print(name,round(statistics.median(times),2))
# New strings for each trial, identical inputs for both implementations.
old=[];new=[]
rng=random.Random(99)
for k in range(9):
 ds=[docs[i%2]+'\n# '+str(k)+'-'+str(i)+' '+''.join(rng.choice(alphabet) for _ in range(1200)) for i in range(160)]
 if k%2:
  start=time.perf_counter();hy=t.encode_batch(ds);new.append((time.perf_counter()-start)*1000);start=time.perf_counter();ty=e.encode_ordinary_batch(ds,num_threads=4);old.append((time.perf_counter()-start)*1000)
 else:
  start=time.perf_counter();ty=e.encode_ordinary_batch(ds,num_threads=4);old.append((time.perf_counter()-start)*1000);start=time.perf_counter();hy=t.encode_batch(ds);new.append((time.perf_counter()-start)*1000)
 assert [o.ids for o in hy]==ty
print('1440 distinct documents matched. median ms',round(statistics.median(old),2),round(statistics.median(new),2))
