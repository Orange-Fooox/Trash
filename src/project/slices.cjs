'use strict';
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const {runtime}=require('./project-runtime.cjs');

if(!isMainThread&&require.main===module){
 const {items,array,fn,start,input,args}=workerData;
 const rt=runtime(items,fn,50000);
 const part=rt.slice(array,start,input.length);
 part.set(input);
 const {value,steps}=rt.call(fn,start,input.length,...args);
 parentPort.postMessage({value,steps,part:part.slice()})
}

// Each kernel sees its slice at its original indices, with zeroes elsewhere.
// Join publishes only the declared slice and only after every worker succeeds.
async function fork(items,rt,{array,fn,start=0,count,workers=2,args=[]}){
 if(!Number.isInteger(workers)||workers<1||workers>8||!Number.isInteger(count)||count<1||
    !Array.isArray(args)||args.length>14||!args.every(Number.isFinite))throw Error('Invalid slice job');
 const output=rt.slice(array,start,count),before=output.slice();
 const snapshot=new Map([...items].map(([k,{module,functions,links,memoryGroup,cells,layout}])=>
   [k,{module,functions,links,memoryGroup,cells,layout}]));
 const pool=[],width=Math.min(count,workers);
 try {
  const results=await Promise.all(Array.from({length:width},(_,i)=>new Promise((resolve,reject)=>{
   const lo=Math.floor(i*count/width),hi=Math.floor((i+1)*count/width);
   const worker=new Worker(__filename,{workerData:{items:snapshot,array,fn,start:start+lo,input:before.slice(lo,hi),args}});
   pool.push(worker);
   worker.once('message',result=>resolve({...result,lo}));
   worker.once('error',reject);
   worker.once('exit',code=>reject(Error('Slice worker exited '+code)))
  })));
  if(!before.every((x,i)=>Object.is(x,output[i])))throw Error('Slice modified during join');
  for(const {lo,part} of results)output.set(part,lo);
  return results.map(({value,steps})=>({value,steps}))
 } finally {await Promise.allSettled(pool.map(w=>w.terminate()))}
}
module.exports={fork};
