import chess as c,json,time,pathlib
def sq(s):return ord(s[0])-97+8*(int(s[1])-1)
def move(a,b,p=5):return c.play(sq(a),sq(b),p)
def mvs():
 out=[]; side=c.turn()
 for i in range(64):
  piece=c.square(i)
  if (1 if piece>0 else -1 if piece<0 else 0)!=side:continue
  for j in range(64):
   for p in ([2,3,4,5] if abs(piece)==1 and (j<8 or j>=56) else [5]):
    if c.legal(i,j,p):out.append((i,j,p))
 return out
def perft(d):
 if not d:return 1
 m=mvs()
 if d==1:return len(m)
 n=0;b=c.mem[:]
 for v in m:
  assert c.play(*v)==1
  n+=perft(d-1)
  c.mem[:]=b
 return n
def go():
 out=[];c.reset();out.extend([c.status(),len(mvs()),perft(2),perft(3)])
 c.reset();out.extend([move('f2','f3'),move('e7','e5'),move('g2','g4'),move('d8','h4'),c.status(),len(mvs())])
 c.reset();out.extend([move('e2','e4'),move('a7','a6'),move('e4','e5'),move('d7','d5'),move('e5','d6'),c.square(sq('d5')),c.square(sq('d6'))])
 c.clear_position(1)
 for s,p in {'e1':6,'a1':4,'h1':4,'e8':-6}.items():c.set_square(sq(s),p)
 c.set_info(1,1);c.set_info(2,1);out.extend([c.legal(sq('e1'),sq('c1'),5),move('e1','g1'),c.square(sq('g1')),c.square(sq('f1'))])
 c.clear_position(1)
 for s,p in {'e1':6,'e8':-6,'a7':1}.items():c.set_square(sq(s),p)
 out.extend([move('a7','a8',2),c.square(sq('a8'))])
 c.clear_position(-1)
 for s,p in {'a8':-6,'c6':6,'b6':5}.items():c.set_square(sq(s),p)
 out.append(c.status())
 c.reset();seed=1701
 for k in range(40):
  m=mvs()
  if not m:break
  seed=(seed*1664525+1013904223)&0xffffffff
  v=m[seed%len(m)];out.extend((*v,c.play(*v),c.status()))
  out.extend(c.square(i) for i in range(64))
 return out
t=time.perf_counter();result=go();actual=json.loads(pathlib.Path(__file__).resolve().with_name('wasm-equivalence.json').read_text())['results'];assert result==actual, next((i,a,b) for i,(a,b) in enumerate(zip(result,actual)) if a!=b)
print('Python verified',len(result),'values, exact, ms',round((time.perf_counter()-t)*1000,1))
