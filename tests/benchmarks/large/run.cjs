'use strict';
// Same Node process and input data. Recompile both modules before timing.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const T=require('../../../compiler'),B=process.env.BLOOD||'blood';
const src=fs.readFileSync(path.join(__dirname,'bulk.trash'),'utf8');
const N=1024*1024,S=1026,dim=1024,batch=32;
const prog=T.verifyPack(src,{autoFuel:true});
const sizes=Object.fromEntries(prog.ast.arrays.map(a=>[a.name,a.size]));
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const runBlood=(args,cwd=__dirname)=>execFileSync(B,args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']});
const median=xs=>+xs.toSorted((a,b)=>a-b)[xs.length>>1].toFixed(3);
const stats={node:process.version,cpu:os.cpus()[0].model,blood:runBlood(['--version']).trim(),
 warmup:3,rounds:11,results:{}};

function build(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'trash-bulk-'));
 try{
  const times={trash:[],blood:[]};
  for(let i=0;i<8;i++){
   for(const lang of i%2?['blood','trash']:['trash','blood']){
    const output=path.join(tmp,lang+i+'.wasm'),start=performance.now();
    if(lang==='blood')runBlood(['build','bulk.dense','--target','wasm32-unknown-unknown',
     '--emit','cdylib','--release','--opt','3','-o',output]);
    else execFileSync(process.execPath,['-e',
     "const fs=require('node:fs');fs.writeFileSync(process.argv[1],require('../../../compiler').compile(fs.readFileSync('bulk.trash','utf8'),{autoFuel:true,skipCompact:true}).bytes)",output],{cwd:__dirname});
    const ms=performance.now()-start;
    if(i)times[lang].push(ms);
    if(lang==='trash')assert.deepEqual(fs.readFileSync(output),Buffer.from(prog.bytes));
    else assert(WebAssembly.validate(fs.readFileSync(output)))
   }
  }
  stats.warmBuildMs={trash:median(times.trash),blood:median(times.blood),samples:times};
  return fs.readFileSync(path.join(tmp,'blood7.wasm'))
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}

function engine(bytes,blood){
 const e=new WebAssembly.Instance(new WebAssembly.Module(bytes),{trash:{text:assert.fail,number:assert.fail}}).exports;
 e.__wasm_call_ctors?.();
 const start=blood?e.blood_alloc(prog.ast.cells*4,16):0;
 if(blood)assert(start>0);
 const m={},p={};
 for(const a of prog.ast.arrays){
  p[a.name]=start+a.base;
  m[a.name]=new Int32Array(e.memory.buffer,p[a.name],a.size)
 }
 const {w,x,y,a,b,bins,w16,x16}=p;
 m.w16=new Int16Array(e.memory.buffer,w16,sizes.w16*2);
 m.x16=new Int16Array(e.memory.buffer,x16,sizes.x16*2);
 return {m,
  dense(){
   for(let r=0;r<dim;r+=32)for(let v=0;v<batch;v++){
    if(blood)e.dense(w,sizes.w,x,sizes.x,y,sizes.y,r,v);else e.dense(r,v)
   }
  },
  dense16(){
   for(let r=0;r<dim;r+=32)for(let v=0;v<batch;v++){
    if(blood)e.dense16(w16,sizes.w,x16,sizes.x,y,sizes.y,r,v);else e.dense16(r,v)
   }
  },
  edge(){
   for(let row=1;row<=dim;row++){
    const i=S*row+1;
    if(blood)e.edge(a,sizes.a,b,sizes.b,i);else e.edge(i)
   }
  },
  radix(){
   for(let j=0;j<4;j++){
    const from=j%2?b:a,to=j%2?a:b,shift=j*8;
    if(blood)e.clear_bins(bins,256);else e.clear_bins();
    const count=j%2?e.count_b:e.count_a,scatter=j%2?e.scatter_ba:e.scatter_ab;
    for(let i=0;i<N;i+=4096){
     if(blood)e.count_bins(from,N,bins,256,i,shift);else count(i,shift)
    }
    if(blood)e.prefix(bins,256);else e.prefix();
    for(let i=0;i<N;i+=4096){
     if(blood)e.scatter(from,N,to,N,bins,256,i,shift);else scatter(i,shift)
    }
   }
  }
 }
}

let seed=6041;
function random(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed|0}
const weights=Int32Array.from({length:N},()=>random()>>24);
const samples=Int32Array.from({length:dim*batch},()=>random()>>24);
const picture=Int32Array.from({length:S*S},()=>random()&255);
const keys=Int32Array.from({length:N},random);
function oracle(name){
 if(name==='radix')return new Int32Array(new Uint32Array(keys).sort().buffer);
 if(name.startsWith('dense')){
  const out=new Int32Array(dim*batch);
  for(let v=0;v<batch;v++)for(let r=0;r<dim;r++){
   let s=0;
   for(let k=0;k<dim;k++)s+=weights[r*dim+k]*samples[v*dim+k];
   out[v*dim+r]=Math.max(0,s)
  }
  return out
 }
 const out=new Int32Array(S*S);
 for(let r=1;r<=dim;r++)for(let c=1;c<=dim;c++){
  const i=r*S+c;
  out[i]=4*picture[i]-picture[i-1]-picture[i+1]-picture[i-S]-picture[i+S]
 }
 return out
}
function bench(name,engines){
 const ref=oracle(name),names=Object.keys(engines),times=Object.fromEntries(names.map(n=>[n,[]]));
 for(let k=0;k<stats.warmup+stats.rounds;k++)for(let j=0;j<names.length;j++){
  const lang=names[(k+j)%names.length],r=engines[lang],m=r.m;
  let result;
  if(name.startsWith('dense')){m.w.set(weights);m.x.set(samples);m.w16.set(weights);m.x16.set(samples);m.y.fill(-1);result=m.y}
  else if(name==='edge'){m.a.set(picture);m.b.fill(0);result=m.b}
  else {m.a.set(keys);m.b.fill(0);result=m.a.subarray(0,N)}
  const t=performance.now();r[name]();const ms=performance.now()-t;
  if(k>=stats.warmup)times[lang].push(+ms.toFixed(4));
  // Compare every output cell, including the padded image border, after every pass.
  if(!Buffer.from(result.buffer,result.byteOffset,result.byteLength).equals(Buffer.from(ref.buffer))){
   const i=ref.findIndex((x,i)=>x!==result[i]);assert.fail(lang+' '+name+' at '+i+': '+result[i]+' vs '+ref[i])
  }
 }
 stats.results[name]={checkedPerPass:ref.length,medianMs:Object.fromEntries(names.map(n=>[n,median(times[n])])),samples:times}
}
const blood=build();
stats.bytes={trash:prog.bytes.length,blood:blood.length};
const counts=JSON.parse(execFileSync(process.env.TRASH_TOKENIZER_PYTHON||'python3',['-c',
 "import json,sys,tiktoken; t=tiktoken.get_encoding('o200k_base'); print(json.dumps([len(t.encode_ordinary(s)) for s in json.load(sys.stdin)]))"],
 {input:JSON.stringify([src,prog.compact,read('main.blood')])}));
stats.o200k_base={trash:counts[0],packed:counts[1],blood:counts[2]};
const engines={trash:engine(prog.bytes,false),blood:engine(blood,true),
 scalar:engine(T.compile(src,{autoFuel:true,noSIMD:true,noStream:true}).bytes,false)};
for(const name of ['dense','dense16','edge','radix'])bench(name,engines);
console.log(JSON.stringify(stats,null,2))
