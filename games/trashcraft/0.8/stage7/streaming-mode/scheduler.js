/* Stream scheduling only; all authoritative block reads/writes use Trash WASM.
 * One owner manages column residency. Renderer may stream_get/stream_set.
 * Storage is an injected async adapter; no network or remote services needed. */
(function(root){
'use strict';
const N=16*128*16,STRIDE=512;
const now=()=>typeof performance!=='undefined'?performance.now():Date.now();
const id=(x,z)=>x+','+z;
const slot=(x,z)=>(x&15)+((z&15)<<4);
const valid=(x,z)=>Number.isInteger(x)&&Number.isInteger(z)&&x>=-65536&&x<=65535&&z>=-65536&&z<=65535;
function snapshot(v){if(!(v instanceof Uint16Array)||v.length!==N)throw Error('Malformed chunk snapshot');return v;}
class StreamScheduler{
 constructor(runtime,layout,storage,{seed=0,baseProvider=null}={}){
  if(!Number.isInteger(seed))throw Error('Invalid seed');
  this.runtime=runtime;this.layout=layout;this.storage=storage;this.seed=seed;
  this.baseProvider=baseProvider;this.slots=new Array(256);this.targets=[];this.wanted=new Set();this.job=null;this.active=false;this.flushActive=false;
  this.stats={calls:0,peakFuel:0,frames:0,maxCallsPerTick:0,loaded:0,saved:0};this.lastLoad=[];
  this.buf=new Int32Array(runtime.exports.memory.buffer,layout.importOffset,512);
  this.dump=new Int32Array(runtime.exports.memory.buffer,layout.dumpOffset,4096);
  const init=this.call('stream_init',seed);if(init!==1)throw Error('Stream initialization refused: '+init);
 }
 call(f,...a){const r=this.runtime.call(f,...a);this.stats.calls++;this.stats.peakFuel=Math.max(this.stats.peakFuel,r.steps);if(r.steps>50000)throw Error('Fuel limit violated');return r.value;}
 key(x,z){return 'trash6:'+this.seed+':'+id(x,z);}
 focus(cx,cz,radius=7){
  if(!valid(cx,cz)||!Number.isInteger(radius)||radius<0||radius>8)throw Error('Invalid focus/radius');
  const hi=radius===8?7:radius,list=[];
  for(let dz=-radius;dz<=hi;dz++)for(let dx=-radius;dx<=hi;dx++){
   const x=cx+dx,z=cz+dz;if(valid(x,z))list.push({x,z,d:dx*dx+dz*dz});
  }
  list.sort((a,b)=>a.d-b.d||Math.abs(a.x-cx)-Math.abs(b.x-cx)||a.x-b.x||a.z-b.z);
  this.targets=list;this.wanted=new Set(list.map(t=>id(t.x,t.z)));
  return list.length;
 }
 isReady(x,z){let q=this.slots[slot(x,z)];return !!(q&&q.x===x&&q.z===z&&q.ready);}
 pending(){return this.targets.filter(t=>!this.isReady(t.x,t.z)).length;}
 choose(){
  const t=this.targets.find(t=>!this.isReady(t.x,t.z));if(!t)return;
  const old=this.slots[slot(t.x,t.z)];this.job={...t,old,phase:old?'evictCheck':'begin',offset:0,loading:false};
 }
 need(got,want,f){if(got!==want)throw Error(f+' returned '+got+' expected '+want);}
 async step(){
  if(!this.job){this.choose();if(!this.job)return false;}
  const j=this.job,needed=j.force||this.wanted.has(id(j.x,j.z));
  // Do not spend more generation work on a column the camera no longer needs.
  // A dirty snapshot already in progress is completed before choosing again.
  if(!needed&&j.loading){
   this.need(this.call('stream_cancel',j.x,j.z),0,'cancel');this.slots[slot(j.x,j.z)]=undefined;this.job=null;return true;
  }
  if(!needed&&['evictCheck','begin'].includes(j.phase)){this.job=null;return true;}
  switch(j.phase){
   case 'evictCheck':
    j.phase=this.call('stream_dirty',j.old.x,j.old.z)===1?'revision':'begin';break;
   case 'revision':
    j.rev=this.call('stream_revision',j.old.x,j.old.z);
    if(j.rev<0)throw Error('Dirty chunk vanished');
    j.data=new Uint16Array(N);j.offset=0;j.phase='export';break;
   case 'export':{
    const sy=j.offset>>>12,start=j.offset&4095;
    this.need(this.call('stream_export',j.old.x,j.old.z,sy,start,STRIDE),STRIDE,'export');
    for(let i=0;i<STRIDE;i++)j.data[j.offset+i]=this.dump[start+i];
    j.offset+=STRIDE;if(j.offset===N)j.phase='save';break;
   }
   case 'save':
    await this.storage.save(this.key(j.old.x,j.old.z),j.data);
    j.phase='ack';break;
   case 'ack':{
    const result=this.call('stream_mark_saved',j.old.x,j.old.z,j.rev);
    // User may have edited the old chunk during asynchronous persistence.
    if(result===-4){j.phase='revision';break;}
    this.need(result,0,'mark_saved');this.stats.saved++;j.data=null;j.phase='begin';break;
   }
   case 'begin': {
    const result=this.call('stream_begin',j.x,j.z);
    if(result===-3&&j.old){j.phase='revision';break;}
    this.need(result,1,'begin');
    this.slots[slot(j.x,j.z)]={x:j.x,z:j.z,ready:false};j.loading=true;j.phase='load';break;
   }
   case 'load':{
    let saved=await this.storage.load(this.key(j.x,j.z));
    if(saved==null&&this.baseProvider)saved=await this.baseProvider(j.x,j.z);
    if(saved==null){j.nonempty=[0,1];j.phase='generate';j.offset=0;}
    else{j.data=snapshot(saved);j.nonempty=[];for(let sy=0;sy<8;sy++)if(j.data.subarray(sy*4096,(sy+1)*4096).some(v=>v!==0))j.nonempty.push(sy);j.phase='import';j.offset=0;}
    break;
   }
   case 'generate':
    this.need(this.call('stream_generate_layer',j.x,j.z,j.offset),256,'generate');
    if(++j.offset===17)j.phase='finish';break;
   case 'import':{
    while(j.offset<N&&!j.nonempty.includes(j.offset>>>12))j.offset=((j.offset>>>12)+1)*4096;
    if(j.offset===N){j.phase='finish';break;}
    const sy=j.offset>>>12,start=j.offset&4095;
    this.buf.set(j.data.subarray(j.offset,j.offset+STRIDE));
    this.need(this.call('stream_import',j.x,j.z,sy,start,STRIDE),STRIDE,'import');
    j.offset+=STRIDE;if(j.offset===N)j.phase='finish';break;
   }
   case 'finish':
    this.need(this.call('stream_finish',j.x,j.z),0,'finish');
    this.slots[slot(j.x,j.z)].ready=true;this.slots[slot(j.x,j.z)].nonempty=j.nonempty||[];this.lastLoad.push([j.x,j.z]);if(this.lastLoad.length>1024)this.lastLoad.shift();this.stats.loaded++;this.job=null;break;
   default:throw Error('Unknown scheduler phase');
  }
  return true;
 }
 async tick({maxCalls=8,maxMs=8}={}){
  if(this.active||this.flushActive)return {busy:true,calls:0,pending:this.pending()};
  if(!Number.isInteger(maxCalls)||maxCalls<1||maxCalls>128||!(maxMs>0))throw Error('Invalid tick budget');
  this.active=true;const started=now(),before=this.stats.calls;let transitions=0;
  try{
   do{
    if(!(await this.step()))break;
    transitions++;
   }while(this.stats.calls-before<maxCalls&&transitions<maxCalls*3&&now()-started<maxMs);
   return {busy:false,calls:this.stats.calls-before,pending:this.pending(),elapsedMs:now()-started};
  }finally{this.stats.frames++;this.stats.maxCallsPerTick=Math.max(this.stats.maxCallsPerTick,this.stats.calls-before);this.active=false;}
 }
 // Explicit persistence before a clean shutdown of the world.
 // Does not evict. No partial snapshot can be acknowledged as current.
 async flushDirty(x,z,{maxCalls=8,maxMs=8}={}){
  if(this.active||this.flushActive||this.job)throw Error('Finish current stream job before flush');
  if(!this.isReady(x,z))throw Error('Chunk not resident');
  return this.saveOnly(x,z,maxCalls,maxMs);
 }
 async saveOnly(x,z,maxCalls,maxMs){
  // This API is deliberately not auto-looped by the renderer.
  // Use a transient job and tick with the same budget until phase 'begin';
  // then discard it without replacing resident data.
  if(!Number.isInteger(maxCalls)||maxCalls<1||maxCalls>128||!(maxMs>0))throw Error('Invalid flush budget');
  const old={x,z,ready:true};this.job={x,z,old,phase:'evictCheck',offset:0,loading:false,force:true};this.flushActive=true;
  let chunks=0,peak=0;
  try{
   while(this.job&&this.job.phase!=='begin'){
    this.active=true;const before=this.stats.calls,t=now();let steps=0;
    try{do{await this.step();steps++;}while(this.job.phase!=='begin'&&this.stats.calls-before<maxCalls&&now()-t<maxMs&&steps<maxCalls*3);}
    finally{this.active=false;}
    chunks++;peak=Math.max(peak,this.stats.calls-before);
    await new Promise(r=>setTimeout(r,0));
   }
   this.job=null;return {slices:chunks,peakCalls:peak};
  }finally{if(this.job?.force)this.job=null;this.flushActive=false;}
 }
}
// Browser durable persistence adapter. Writes are acknowledged only after
// the IndexedDB transaction commits, not merely when put() is enqueued.
class IndexedDBStorage{
 constructor(name='trashcraft-streaming-v1'){this.db=new Promise((resolve,reject)=>{
  const q=indexedDB.open(name,1);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains('chunks'))q.result.createObjectStore('chunks')};
  q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
 });}
 async load(k){const db=await this.db;return new Promise((resolve,reject)=>{
  const tx=db.transaction('chunks','readonly'),q=tx.objectStore('chunks').get(k);
  q.onsuccess=()=>resolve(q.result==null?null:new Uint16Array(q.result));q.onerror=()=>reject(q.error);tx.onabort=()=>reject(tx.error);
 });}
 async save(k,v){const db=await this.db;return new Promise((resolve,reject)=>{
  const tx=db.transaction('chunks','readwrite');tx.objectStore('chunks').put(v.slice().buffer,k);
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}
}
const API={StreamScheduler,IndexedDBStorage};if(typeof module==='object'&&module.exports)module.exports=API;else root.TrashStreaming=API;
})(globalThis);
