'use strict';
const {Worker, workerData, isMainThread, parentPort, threadId} = require('node:worker_threads');
const {availableParallelism} = require('node:os');
const {runtime} = require('./project-runtime.cjs');
const {run,normalize} = require('./regression.cjs');

if (!isMainThread && workerData?.trashBatch && require.main === module) {
  const {items,entry,jobs} = workerData.trashBatch;
  const project = {runtime:n=>runtime(items,entry,n)};
  const results = jobs.map(([index,job])=>{
    let last;
    const status = run(project,job,actual=>{last=actual.value});
    return [index,{...status,last}];
  });
  parentPort.postMessage({threadId,results});
}

// Modules are structured-cloned by Node, never recompiled from source here.
// Each trace owns its instances, memory and fuel. No mutable state is shared.
async function parallel(snapshot,entry,jobs,workers=Math.min(availableParallelism(),4)) {
  if (!Array.isArray(jobs) || !jobs.length || jobs.length>256) throw Error('Expected 1..256 jobs');
  if (!Number.isInteger(workers) || workers<1 || workers>8) throw Error('Expected 1..8 workers');
  const tests = jobs.map(normalize);
  if (tests.reduce((n,t)=>n+t.calls.length,0)>16384) throw Error('Too many calls');
  const groups = Array.from({length:Math.min(workers,jobs.length)},()=>[]);
  tests.forEach((t,i)=>groups[i%groups.length].push([i,t]));
  const items = new Map([...snapshot].map(([name,{module,functions,links,memoryGroup,cells,layout}])=>[name,{module,functions,links,memoryGroup,cells,layout}]));
  const pool = [], results = Array(jobs.length);
  try {
    const threads = await Promise.all(groups.map(group=>new Promise((resolve,reject)=>{
      const w = new Worker(__filename,{workerData:{trashBatch:{items,entry,jobs:group}}});
      pool.push(w);
      w.once('error',reject);
      w.once('exit',code=>reject(Error('Worker exited without results: '+code)));
      w.once('message',msg=>{
        for (const [index,value] of msg.results) results[index] = value;
        resolve(msg.threadId);
      });
    })));
    return {ok:results.every(r=>r.ok),threads,results};
  } finally {
    await Promise.all(pool.map(w=>w.terminate()));
  }
}
module.exports = {parallel};
