'use strict';
// Ordered, bounded frame pipeline. Only two output slots per worker.
// Frame generation, transfer back to the host, ordering and SHA-256 are timed.
const {isMainThread,Worker,workerData,parentPort}=require('node:worker_threads');
const {once}=require('node:events'),assert=require('node:assert/strict');
const fs=require('node:fs'),crypto=require('node:crypto');
const frames=600,count=3,nbytes=1920*1080*4;
if(!isMainThread){
 const {lang,layers,bytes,cells}=workerData;
 const engine=require('./runtime.cjs').engine(lang,layers,bytes,cells,require('./eagle.cjs')());
 for(let i=0;i<12;i++)engine.render(i*47);
 parentPort.on('message',({index,buffer})=>{
  engine.render(index);new Uint8Array(buffer).set(engine.buffer);
  parentPort.postMessage({index,buffer})
 });
 parentPort.postMessage('ready')
}
async function run(options,reference){
 const workers=[],hash=crypto.createHash('sha256');
 const free=Array.from({length:count*2},()=>new SharedArrayBuffer(nbytes));
 const ready=new Map(),idle=[];
 let next=0,done=0;
 try{
  await Promise.all(Array.from({length:count},async()=>{
   const w=new Worker(__filename,{workerData:options});
   workers.push(w);await once(w,'message');idle.push(w)
  }));
  function dispatch(){
   while(idle.length&&free.length&&next<frames){
    idle.pop().postMessage({index:next++,buffer:free.pop()})
   }
  }
  const t=performance.now();
  await new Promise((resolve,reject)=>{
   for(const w of workers){
    w.on('error',reject);
    w.on('message',({index,buffer})=>{
     idle.push(w);ready.set(index,buffer);
     while(ready.has(done)){
      const slot=ready.get(done);ready.delete(done++);
      hash.update(new Uint8Array(slot));free.push(slot)
     }
     if(done===frames)resolve();else dispatch()
    })
   }
   dispatch()
  });
  const ms=performance.now()-t;
  assert.equal(hash.digest('hex'),reference);
  return {lang:options.lang,ms:+ms.toFixed(3),fps:+(1000*frames/ms).toFixed(3)}
 }finally{await Promise.all(workers.map(w=>w.terminate()))}
}
async function main(){
 if(!process.env.OUT)throw Error('Set OUT to the run.cjs output directory');
 const {file,load}=require('./run.cjs'),ref=JSON.parse(fs.readFileSync(file('results.json')));
 const layers=load();
 for(const a of layers){
  const b=new Int32Array(new SharedArrayBuffer(a.data.byteLength));b.set(a.data);a.data=b
 }
 const cells=require('../../../compiler').parse(fs.readFileSync(__dirname+'/flight.trash','utf8')).cells;
 const report={workers:count,frames,warmupPerWorker:12,rgbaSha256:ref.rgbaSha256,samples:[]};
 for(const lang of ['trash','blood','blood','trash']){
  const bytes=fs.readFileSync(file(lang+'.wasm'));
  const result=await run({lang,layers,bytes,cells},ref.rgbaSha256);
  report.samples.push(result);console.log(result)
 }
 for(const lang of ['trash','blood']){
  const total=report.samples.filter(a=>a.lang===lang).reduce((a,b)=>a+b.ms,0);
  report[lang+'Fps']=+(frames*2000/total).toFixed(3)
 }
 fs.writeFileSync(file('parallel.json'),JSON.stringify(report,null,2)+'\n')
}
if(isMainThread)main().catch(e=>{console.error(e);process.exitCode=1});
