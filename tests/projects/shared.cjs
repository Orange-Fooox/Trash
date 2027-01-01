'use strict';
const assert=require('node:assert/strict'),{Project}=require('../../project.cjs');
(async()=>{
 const p=new Project(),spec={entry:'left.setAt',modules:{
   left:{file:'left.trash',memory:'pool'},right:{file:'right.trash',memory:'pool',use:{storeAt:'left.setAt'}}
 }};
 const source=new Map([['left','@data[32];@real[8]:f64;$setAt(i,v){data[i]=v;^v}'],
 ['right','@data[32];@real[8]:f64;$get(i){^data[i]}$both(n){storeAt(0,n);^data[0]}$scale(i,n,k){~n{data[i]*=k;i++}^i}$bad(i,n){data[i]=42;^10/(i-8)}']]);
 p.build(spec,source);
 const rt=p.runtime();
 assert.equal(rt.call('right.both',41).value,41);
 assert.equal(p.runtime().call('right.get',0).value,0);
 const a=rt.slice('left.data',0,32),b=rt.slice('right.data',0,32);
 assert.equal(a.buffer,b.buffer);
 rt.slice('left.real',2,1)[0]=0.125;assert.equal(rt.slice('right.real',2,1)[0],0.125);
 assert.throws(()=>rt.slice('left.data',31,2));
 a.fill(6);
 const job={array:'left.data',fn:'right.scale',count:32,workers:4,args:[3]};
 const done=await rt.fork(job);
 assert.deepEqual(done.map(v=>v.value),[8,16,24,32]);assert(a.every(v=>v===18));
 await assert.rejects(rt.fork({...job,fn:'right.bad',args:[]}));
 assert(a.every(v=>v===18));
 const parallel=await p.parallel([{calls:[{fn:'right.both',args:[2],expect:2}]},{calls:[{fn:'right.get',args:[0],expect:0}]}],2);
 assert(parallel.ok);
 const bad=new Map(source);bad.set('right',bad.get('right').replace('[32]','[16]'));
 assert.throws(()=>p.build(spec,bad),/Conflicting memory/);
 assert.equal(rt.call('right.get',0).value,18);
 console.log('PASS shared memory, typed slices, fork/join rollback, worker isolation and layout checks');
})().catch(e=>{console.error(e);process.exitCode=1})
