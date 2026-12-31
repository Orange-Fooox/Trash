"""Local ordinary-text token counter. o200k_base proxy, not Astra billing."""
import json,sys,random
import tiktoken
enc=tiktoken.get_encoding('o200k_base')
def hf_backend():
    import tokenizers
    from tokenizers import Tokenizer,Regex
    from tokenizers.models import BPE
    from tokenizers.pre_tokenizers import Split
    from tokenizers.decoders import ByteLevel
    if tokenizers.__version__!='1.0.1' or tiktoken.__version__!='0.14.0':
        raise ValueError('Unverified tokenizer version')
    bs=list(range(33,127))+list(range(161,173))+list(range(174,256));cs=bs[:];n=0
    for b in range(256):
        if b not in bs:bs.append(b);cs.append(256+n);n+=1
    bm=dict(zip(bs,map(chr,cs)));string=lambda b:''.join(bm[v] for v in b)
    ranks=enc._mergeable_ranks
    vocab={string(b):r for b,r in ranks.items()};pairs=[]
    for b,r in ranks.items():
        if len(b)<2:continue
        choices=[(b[:i],b[i:]) for i in range(1,len(b)) if b[:i] in ranks and b[i:] in ranks]
        for a,c in sorted(choices,key=lambda x:(ranks[x[0]],ranks[x[1]])):pairs.append((r,string(a),string(c)))
    pairs.sort(key=lambda x:x[0])
    t=Tokenizer(BPE(vocab=vocab,merges=[(a,b) for _,a,b in pairs],ignore_merges=True,byte_level=True))
    t.pre_tokenizer=Split(Regex(enc._pat_str),behavior='isolated');t.decoder=ByteLevel();t=t.compile()
    # Refuse backend if ordinary text IDs differ on startup smoke corpus.
    rnd=random.Random(42);alphabet='abcxyz123_+-*/%=!<>@{}[]():;\n\t русский语💡'
    docs=['Русский 中文 English 🦊','x=1; y+=3\r\n','foo() bar(x) $f(a):f64{^a/2.0}']
    docs += [''.join(rnd.choice(alphabet) for _ in range(rnd.randrange(10,1000))) for _ in range(250)]
    if [o.ids for o in t.encode_batch(docs)]!=enc.encode_ordinary_batch(docs,num_threads=4):raise ValueError('Token ID mismatch')
    return lambda texts:[len(o.ids) for o in t.encode_batch(texts)]
mode=sys.argv[1] if len(sys.argv)>1 else 'hf'
count=lambda texts:[len(a) for a in enc.encode_ordinary_batch(texts,num_threads=4)]
backend='tiktoken'
if mode=='hf':
    try:count=hf_backend();backend='hf'
    except Exception:pass
for line in sys.stdin:
    q=None
    try:
        q=json.loads(line);texts=q['texts']
        if not isinstance(texts,list) or len(texts)>128 or not all(isinstance(x,str) and len(x)<=200000 for x in texts):raise ValueError('Invalid batch')
        print(json.dumps({'id':q['id'],'counts':count(texts),'backend':backend},separators=(',',':')),flush=True)
    except Exception as e:print(json.dumps({'id':q.get('id') if isinstance(q,dict) else None,'error':str(e)}),flush=True)
