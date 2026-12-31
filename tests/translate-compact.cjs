process.chdir(__dirname);
const fs=require('fs'),T=require('../compiler'),ast=T.parse(fs.readFileSync('../games/chess/chess.trash','utf8'));const dir='benchmarks/chess/compact-equivalent';fs.mkdirSync(dir,{recursive:true});
function gen(l){const R=l==='rust',B=l==='blood',P=l==='python';let a=[],d=0;const L=s=>a.push(' '.repeat(d)+s),open=s=>{L(s+(P?':':'{'));d++},close=()=>{d--;if(!P)L('}')},ss=s=>L(s+(R?';':''));let name=i=>String.fromCharCode(97+i%26)+(i>=26?Math.floor(i/26):'');const vn=i=>'v'+name(i);const fn=n=>'c_'+n;const mem=(arg='m')=>B?'mut '+arg:arg;const num=n=>B?n+'i32':String(n);const tru=x=>x+'!=0';
 function e(x){
 if(x.k==='n')return num(x.v);if(x.k==='v')return vn(x.idx);if(x.k==='arr')return 'rd('+e(x.i)+','+num(x.base/4)+','+num(x.size)+',m)';
 if(x.k==='call')return fn(x.name)+'('+x.a.map(e).concat(mem()).join(',')+')';
 if(x.k==='un'){if(x.op==='-')return '-('+e(x.x)+')';return bool(e(x.x)+'=='+num(0))}
 let A=e(x.a),C=e(x.b);if(x.op==='&&'||x.op==='||')return bool('('+trueE(A)+')'+(P?(x.op==='&&'?' and ':' or '):x.op)+'('+trueE(C)+')');
 if(['==','!=','<','>','<=','>='].includes(x.op))return bool(A+x.op+C);
 return '('+A+(P&&x.op==='/'?'//':x.op)+C+')'
 }
 const trueE=s=>'('+s+')!='+num(0);
 function bool(q){return R?'(('+q+')as i32)':P?'int('+q+')':'(if '+q+' {1i32} else {0i32})'}
 function block(a){for(const s of a){switch(s.k){case'let':ss((R?'let mut ':B?'let ':'')+vn(s.idx)+(P?'':':i32')+'='+e(s.x));break;case'set':ss(vn(s.idx)+'='+e(s.x));break;case'astore':ss('wr('+e(s.i)+','+num(s.base/4)+','+num(s.size)+','+e(s.x)+','+mem()+')');break;case'drop':ss(e(s.x));break;case'ret':ss('return '+e(s.x));break;
 case'if':open('if '+trueE(e(s.x)));block(s.b);close();if(s.e.length){open('else');block(s.e);close()}break;
 case'loop':open(P?'for _ in range('+e(s.x)+')':'for _ in 0..('+e(s.x)+')');block(s.b);close();break;
 case'while':open('while '+trueE(e(s.x)));block(s.b);close();break;default:throw Error(s.k)}}}
 if(B)L('namespace chessbench');
 if(P){L('mem=[0]*'+ast.cells);L('def rd(i,o,n,m):');L(' assert 0<=i<n');L(' return m[o+i]');L('def wr(i,o,n,v,m):');L(' assert 0<=i<n');L(' m[o+i]=v')}
 if(R){L('fn rd(i:i32,o:i32,n:i32,m:&[i32])->i32{assert!(i>=0&&i<n);m[(o+i)as usize]}');L('fn wr(i:i32,o:i32,n:i32,v:i32,m:&mut[i32]){assert!(i>=0&&i<n);m[(o+i)as usize]=v;}')}
 if(B){L('pub fn rd(i:i32,o:i32,n:i32,m:[i32])->i32 {assert i>=0 && i<n; return m[(o+i).to_u64()]}');L('pub fn wr(i:i32,o:i32,n:i32,v:i32,mut m:[i32]) {assert i>=0 && i<n; m[(o+i).to_u64()]=v}')}
 const params=(n)=>Array.from({length:n},(_,i)=>vn(i)+(P?'':':i32'));
 for(const f of ast.functions){open((P?'def ':B?'pub fn ':'fn ')+fn(f.name)+'('+params(f.params.length).concat(P?'m':B?'mut m:[i32]':'m:&mut[i32]').join(',')+')'+(P?'':'->i32'));block(f.body);if(!P)ss('0');close()}
 if(R){L('static mut BUF:[i32;'+ast.cells+']=[0;'+ast.cells+'];');L('#[no_mangle] pub extern "C" fn alloc_mem()->*mut i32{core::ptr::addr_of_mut!(BUF).cast::<i32>()}')}
 for(const f of ast.functions){let par=params(f.params.length),arg=f.params.map((_,i)=>vn(i));if(R){L('#[no_mangle]');open('pub extern "C" fn '+f.name+'(ptr:*mut i32,len:usize'+(par.length?','+par.join(','):'')+')->i32');L('let m=unsafe{core::slice::from_raw_parts_mut(ptr,len)};');L(fn(f.name)+'('+arg.concat('m').join(',')+')');close()}
 else if(B){L('@export("'+f.name+'")');open('pub fn w_'+f.name+'(mut m:[i32]'+(par.length?','+par.join(','):'')+')->i32');L('return '+fn(f.name)+'('+arg.concat('mut m').join(',')+')');close()}
 else{open('def '+f.name+'('+par.join(',')+')');L('return '+fn(f.name)+'('+arg.concat('mem').join(',')+')');close()}}
 return a.join('\n')+'\n'}
for(const [l,n] of [['rust','chess.rs'],['blood','main.blood'],['python','chess.py']])fs.writeFileSync(dir+'/'+n,gen(l));
fs.writeFileSync(dir+'/package.blood','Package {\n name: "chessbench"\n version: "0.1.0"\n entry: "chessbench.w_reset"\n ffi: Ffi { symbols: ['+ast.functions.map(f=>JSON.stringify(f.name)).join(', ')+'] }\n}\n');
