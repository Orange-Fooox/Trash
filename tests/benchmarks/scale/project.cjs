'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {Project}=require('../../../project.cjs'),tok=require('../../../src/ai/tokenizer-client.cjs');
const count=100,entry='m99.rule42',target='m34.rule42',input=37;
const spec={entry,modules:{}},sources=new Map();
function generate(dir){
 for(let i=0;i<count;i++){
  const name='m'+i,file=name+'.trash',use={},body=[];
  for(let j=0;j<count;j++){
   if(i)use['base'+j]='m'+(i-1)+'.rule'+j;
   body.push('$rule'+j+'(v){',i?'v=base'+j+'(v)':'v+=1','v+='+((i+1)*100+j),
    'v*=3','v=bxor(v,'+(j+23)+')','v-=7','v+=ushr(v,5)','v*=5','^v+'+i,'}')
  }
  const s=body.join('\n')+'\n';
  assert(s.length<=40000);sources.set(name,s);spec.modules[name]={file,use};
  fs.writeFileSync(path.join(dir,file),s)
 }
 const manifest=path.join(dir,'project.json');
 fs.writeFileSync(manifest,JSON.stringify(spec));
 return manifest
}
function verify(p,patched){
 const runtime=p.runtime();
 for(let j=0;j<count;j++){
  let v=input+1;
  for(let i=0;i<count;i++){
   v=(Math.imul(v+(i+1)*100+j+(patched&&j===42&&i===34?1:0),3)^(j+23))-7|0;
   v=Math.imul(v+(v>>>5),5)+i|0;
   assert.equal(runtime.call('m'+i+'.rule'+j,input).value,v)
  }
 }
 return runtime.call(entry,input).value
}
function memory(){
 global.gc();const {rss,heapUsed,external}=process.memoryUsage();
 return {rss,heapUsed,external}
}
function time(fn){const t=performance.now(),value=fn();return {ms:+(performance.now()-t).toFixed(3),value}}
async function main(){
 if(!global.gc)throw Error('Use node --expose-gc');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-100k-'));
 try{
  const manifest=generate(dir),p=new Project();
  const lines=[...sources.values()].reduce((s,t)=>s+t.split('\n').length-1,0);assert.equal(lines,100000);
  const before=memory(),cold=time(()=>p.load(manifest)),loaded=memory();
  const original=verify(p,false);
  const get={op:'get',fn:target},part=p.request(get);
  const patch={op:'edit',fn:target,from:'v+=3542',to:'v+=3543'};
  const saved=[],edits=[];
  for(let i=0;i<11;i++){
   const t=time(()=>p.request(i%2?{...patch,from:patch.to,to:patch.from}:patch));
   assert.deepEqual(t.value.built,['m34']);assert.equal(t.value.reused,99);
   saved.push(t.value);edits.push(t.ms)
  }
  const edited=memory(),patched=verify(p,true);
  assert.notEqual(original,patched);
  const unchanged=time(()=>p.edit(target,patch.to,patch.to));assert.equal(unchanged.value.reused,100);
  const processPeakKiB=process.resourceUsage().maxRSS;
  const fresh=new Project(),next=new Map(sources);
  next.set('m34',next.get('m34').replace(patch.from,patch.to));
  const full=time(()=>fresh.build(spec,next));
  for(const name of next.keys())assert.deepEqual(p.bytes(name),fresh.bytes(name));
  assert.equal(verify(fresh,true),patched);
  tok.configure('tiktoken');
  const [getTokens,replyTokens,patchTokens,resultTokens,fileTokens,...files]=(await tok.count([
   JSON.stringify(get),JSON.stringify(part),JSON.stringify(patch),JSON.stringify(saved[0]),
   sources.get('m34'),...sources.values()])).counts;
  const report={node:process.version,cpu:os.cpus()[0].model,lines,modules:p.size,functions:count*count,
   coldFromDiskMs:cold.ms,cleanFromMemoryMs:full.ms,wasmBytes:cold.value.wasmBytes,
   editMs:edits,medianEditMs:edits.toSorted((a,b)=>a-b)[5],built:saved[0].built,reused:saved[0].reused,
   noChangeMs:unchanged.ms,before,loaded,edited,processPeakKiB,original,patched,
   tokensO200k:{allSource:files.reduce((a,b)=>a+b,0),file:fileTokens,getTokens,replyTokens,patchTokens,resultTokens,
    exchange:getTokens+replyTokens+patchTokens+resultTokens}};
  console.log(JSON.stringify(report,null,2))
 }finally{tok.close();fs.rmSync(dir,{recursive:true,force:true})}
}
module.exports={generate};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
