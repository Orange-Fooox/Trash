'use strict';
// From the repo root: node tests/benchmarks/ai/duel.cjs
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const T=require('../../../compiler'),{run}=require('../../compare-engines-compact.cjs');
const expected=require('../chess/compact-equivalent/wasm-equivalence.json').results;
const blood=process.env.BLOOD||'blood',eq=path.join(__dirname,'../chess/compact-equivalent');
const read=file=>fs.readFileSync(file,'utf8');
const kernels=read(path.join(__dirname,'kernels.trash'));
const chess=read(path.join(__dirname,'../../../games/chess/chess.trash'));
function build(cwd,entry){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'trash-duel-'));
 try{
  const out=path.join(tmp,'program.wasm');
  execFileSync(blood,['build',entry,'--target','wasm32-unknown-unknown','--emit','cdylib','--release','--opt','3','-o',out],{cwd});
  return fs.readFileSync(out)
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
function engine(bytes,isBlood,cells){
 const e=new WebAssembly.Instance(new WebAssembly.Module(bytes),{trash:{number:assert.fail,text:assert.fail}}).exports;
 e.__wasm_call_ctors?.();
 const ptr=isBlood?e.blood_alloc(cells*4,16):0;
 if(isBlood)assert(ptr>0);
 const mem=new Int32Array(e.memory.buffer,ptr,cells);
 mem.fill(0);
 // Both engines use direct exports. Include resetting Trash's mandatory fuel
 // and passing Blood's slice arguments, not JS result/output construction.
 const manual=!isBlood&&!e['trash.budget'];
 const c=isBlood?(name,...args)=>e[name](ptr,cells,...args):
  manual?(name,...args)=>{e.__fuel.value=50000;return e[name](...args)}:(name,...args)=>e[name](...args);
 return {e,ptr,mem,c,snap:()=>mem.slice(),restore:v=>mem.set(v)}
}
function time(tasks,reference){
 const names=Object.keys(tasks),times=Object.fromEntries(names.map(n=>[n,[]]));
 for(let i=-3;i<11;i++)for(let j=0;j<names.length;j++){
  const name=names[(j+i+names.length*2)%names.length];
  const t=performance.now(),v=tasks[name](),ms=performance.now()-t;
  assert.deepEqual(v,reference,name);
  if(i>=0)times[name].push(ms)
 }
 return Object.fromEntries(names.map(n=>[n,+times[n].sort((a,b)=>a-b)[5].toFixed(3)]))
}
const report={node:process.version,arch:os.arch(),cpu:os.cpus()[0].model,
 blood:execFileSync(blood,['--version'],{encoding:'utf8'}).trim(),rounds:11,warmups:3};
const a=build(__dirname,'aibench.clamp'),b=build(eq,'chessbench.w_reset');
const normal=T.verifyPack(kernels,{autoFuel:true}),scalar=T.verifyPack(kernels,{autoFuel:true,noSIMD:true,noSeries:true});
const engines={trash:engine(normal.bytes,false,8192),control:engine(scalar.bytes,false,8192),blood:engine(a,true,8192)};
const inputs=Int32Array.from({length:8192},(_,i)=>Math.imul(76123,i+35)^0x54ee327);
for(const v of Object.values(engines))v.mem.set(inputs);
function callFor(kind,fn){
 const {e,ptr}=engines[kind],f=e[fn];
 switch(fn){
  case 'sum':return kind==='blood'?i=>f(ptr,i):i=>f(i);
  case 'dot':return kind==='blood'?i=>f(ptr,i,ptr+4096*4,i):i=>f(i);
  case 'ramp':return i=>f(i,17,5);
  case 'gcd':return i=>f(i,2310);
  case 'clamp':return i=>f(i,1000,3000)
 }
}
const sum=[0],dot=[0];
for(let i=0;i<4096;i++){
 sum.push(sum[i]+inputs[i]|0);
 dot.push(dot[i]+Math.imul(inputs[i],inputs[i+4096])|0)
}
function gcd(a,b){while(b)[a,b]=[b,a%b];return a}
const refs={clamp:i=>Math.min(3000,Math.max(1000,i)),gcd:i=>gcd(i,2310),
 ramp:i=>17*i+5*i*(i-1)/2|0,sum:i=>sum[i],dot:i=>dot[i]};
report.kernels={bytes:{trash:normal.bytes.length,control:scalar.bytes.length,blood:a.length},perFunctionChecks:4097,ms:{}};
for(const [name,ref] of Object.entries(refs)){
 const tasks={},calls=['clamp','gcd','ramp'].includes(name)?200000:20000;
 const input=['clamp','gcd'].includes(name)?i=>i&4095:i=>4096-(i&31);
 for(const kind of Object.keys(engines)){
  const call=callFor(kind,name);
  for(let i=0;i<=4096;i++)assert.equal(call(i),ref(i),kind+' '+name+' '+i);
  tasks[kind]=()=>{let acc=0;for(let i=0;i<calls;i++)acc=acc+call(input(i))|0;return acc}
 }
 let check=0;
 for(let i=0;i<calls;i++)check=check+ref(input(i))|0;
 report.kernels.ms[name]={calls,...time(tasks,check)}
}
const compiled=T.verifyPack(chess,{autoFuel:true}),cells=compiled.ast.cells;
const manual=T.verifyPack(chess);
const X=engine(compiled.bytes,false,cells),Y=engine(b,true,cells),Z=engine(manual.bytes,false,cells);
report.chess={bytes:{trash:compiled.bytes.length,manual:manual.bytes.length,blood:b.length},checks:expected.length,
 ms:time({trash:()=>run(X,true),manual:()=>run(Z,true),blood:()=>run(Y,true)},expected)};
const docs=[kernels,read(path.join(__dirname,'main.blood')),chess,compiled.compact,read(path.join(eq,'main.blood'))];
const counts=JSON.parse(execFileSync(process.env.TRASH_TOKENIZER_PYTHON||'python3',['-c',
 "import json,sys,tiktoken; t=tiktoken.get_encoding('o200k_base'); print(json.dumps([len(t.encode_ordinary(s)) for s in json.load(sys.stdin)]))"],{input:JSON.stringify(docs)}));
report.o200k_base={kernels:{trash:counts[0],blood:counts[1]},chess:{trash:counts[2],compact:counts[3],bloodTranslation:counts[4]}};
console.log(JSON.stringify(report,null,2))
