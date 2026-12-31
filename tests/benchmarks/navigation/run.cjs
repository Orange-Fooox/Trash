'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const T=require('../../../compiler'),B=process.env.BLOOD||'blood';
const src=fs.readFileSync(path.join(__dirname,'field.trash'),'utf8');
const pack=T.verifyPack(src,{autoFuel:true});
const W=512,N=W*W,U=16384,goal=256*W+486,ticks=64;
const rounds=11,warmup=4;
const langOrder=['trash','blood','control'];
const identity=Int32Array.from({length:N},(_,i)=>i);
const median=a=>+a.toSorted((x,y)=>x-y)[a.length>>1].toFixed(4);
const build=()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-nav-')),out=path.join(dir,'nav.wasm');
 try{
  execFileSync(B,['build','navigation.begin','--target','wasm32-unknown-unknown','--emit','cdylib','--release','--opt','3','-o',out],{cwd:__dirname,stdio:['ignore','pipe','inherit']});
  return fs.readFileSync(out)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
};
function engine(bytes,blood=false){
 const e=new WebAssembly.Instance(new WebAssembly.Module(bytes),{trash:{text:assert.fail,number:assert.fail}}).exports;
 e.__wasm_call_ctors?.();
 const ptr=blood?e.blood_alloc(pack.ast.cells*4,16):0;
 if(blood)assert(ptr>0);
 const m=Object.fromEntries(pack.ast.arrays.map(a=>[a.name,new Int32Array(e.memory.buffer,ptr+a.base,a.size)]));
 const {dist,next,queue,units}=m;
 const args=[dist.byteOffset,N,next.byteOffset,N,queue.byteOffset,N];
 const begin=blood?e.begin.bind(null,...args):e.begin,expand=blood?e.expand.bind(null,...args):e.expand;
 const advance=blood?e.advance.bind(null,dist.byteOffset,N,next.byteOffset,N,units.byteOffset,U):e.advance;
 const follow=blood?e.follow.bind(null,next.byteOffset,N,units.byteOffset,U):e.follow;
 return {m,bytes:bytes.length,run(grid,fast){
  const move=fast?follow:advance;
  const t0=performance.now();
  dist.set(grid);if(fast)next.set(identity);else next.fill(-1);
  let tail=begin(goal);
  for(let head=0;head<tail;head+=1024)tail=expand(head,tail);
  const t1=performance.now();
  for(let step=0;step<ticks;step++)for(let i=0;i<U;i+=4096)move(i);
  const t2=performance.now();
  return {tail,field:t1-t0,move:t2-t1,total:t2-t0}
 }}
}
function scenario(seed,density){
 let state=seed;
 function rand(){state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0}
 const grid=new Int32Array(N);
 for(let y=0;y<W;y++)for(let x=0;x<W;x++){
  const border=x===0||x===W-1||y===0||y===W-1;
  const wall=x===256;
  const sealed=x>=40&&x<=60&&y>=240&&y<=260;
  const blocked=sealed?(x===40||x===60||y===240||y===260):rand()%100<density;
  const corridor=y===78||y===433||x===486||x===255||x===257;
  grid[y*W+x]=border||wall||(!corridor&&blocked)?-1:0
 }
 const before=grid.slice(),after=grid.slice();
 for(let i=-2;i<=2;i++){
  before[(78+i)*W+256]=0;
  after[(433+i)*W+256]=0
 }
 const units=new Int32Array(U);
 for(let i=0;i<U;i++){
  let p;do{p=(1+rand()%510)*W+1+rand()%170}while(grid[p]!==0);
  units[i]=p
 }
 units[0]=250*W+50;units[1]=goal;units[2]=78*W+170;
 return {units,before,after}
}
// Independent level-by-level BFS. The deterministic tie-break is north, west, east, south.
function oracle(grid,initial){
 const dist=grid.slice(),next=new Int32Array(N).fill(-1),units=initial.slice();
 dist[goal]=1;next[goal]=goal;
 let frontier=[goal],level=1,tail=1;
 while(frontier.length){
  const more=[];level++;
  for(const p of frontier)for(const n of [p-W,p-1,p+1,p+W]){
   if(dist[n]!==0)continue;
   dist[n]=level;next[n]=p;more.push(n);tail++
  }
  frontier=more
 }
 for(let i=0;i<U;i++){
  const start=units[i],len=Math.min(ticks,Math.max(0,dist[start]-1));
  for(let j=0;j<len;j++)units[i]=next[units[i]];
  assert.equal(dist[units[i]],dist[start]-len)
 }
 return {dist,next,units,tail,self:next.map((p,i)=>p<0?i:p)}
}
function verify(m,ref,tail,fast){
 assert.equal(tail,ref.tail);
 for(const key of ['dist','next','units']){
  const a=m[key],b=fast&&key==='next'?ref.self:ref[key];
  if(!Buffer.from(a.buffer,a.byteOffset,a.byteLength).equals(Buffer.from(b.buffer))){
   const i=b.findIndex((x,i)=>a[i]!==x);assert.fail(key+' at '+i+': '+a[i]+' vs '+b[i])
  }
 }
}
function bench(seed,density){
 const s=scenario(seed,density);
 const before=oracle(s.before,s.units),after=oracle(s.after,before.units);
 const changed=before.units.reduce((c,p)=>c+Number(before.next[p]!==after.next[p]),0);
 assert(changed>0);assert.equal(after.units[0],s.units[0]);assert.equal(after.units[1],goal);
 const times=Object.fromEntries(['advance','follow'].map(name=>[name,Object.fromEntries(langOrder.map(k=>[k,[]]))]));
 for(let r=0;r<warmup+rounds;r++)for(let j=0;j<langOrder.length;j++){
  const lang=langOrder[(r+j)%langOrder.length],e=engines[lang];
  for(const fast of (r+j)%2?[true,false]:[false,true]){
   e.m.units.set(s.units);
   const first=e.run(s.before,fast);verify(e.m,before,first.tail,fast);
   const second=e.run(s.after,fast);verify(e.m,after,second.tail,fast);
   if(r>=warmup)times[fast?'follow':'advance'][lang].push({initial:first.field,replan:second.field,
    move:first.move+second.move,total:first.total+second.total})
  }
 }
 function summary(data){
  const medianMs={};
  for(const key of ['initial','replan','move','total']){
   medianMs[key]=Object.fromEntries(langOrder.map(k=>[k,median(data[k].map(t=>t[key]))]))
  }
  return {medianMs,samplesMs:Object.fromEntries(langOrder.map(k=>[k,data[k].map(t=>Object.values(t).map(v=>+v.toFixed(5)))]))}
 }
 return {seed,density,reachable:[before.tail,after.tail],changedNextStep:changed,
  advance:summary(times.advance),follow:summary(times.follow)}
}
const engines={trash:engine(pack.bytes),blood:engine(build(),true),
 control:engine(T.compile(src,{autoFuel:true,noBranchProof:true}).bytes)};
const report={cpu:os.cpus()[0].model,node:process.version,blood:execFileSync(B,['--version'],{encoding:'utf8'}).trim(),
 width:W,units:U,ticksPerPhase:ticks,rounds,warmup,bytes:Object.fromEntries(langOrder.map(k=>[k,engines[k].bytes])),
 results:[bench(1701,0),bench(1702,17),bench(1703,31)]};
console.log(JSON.stringify(report,null,2))
