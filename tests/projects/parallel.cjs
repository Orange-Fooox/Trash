'use strict';
const assert = require('node:assert/strict');
const {Project} = require('../../project.cjs');
async function main() {
  const p = new Project();
  p.build({entry:'a.go',modules:{a:{use:{add:'b.add'}},b:{}}},new Map([
    ['a','$go(x){^add(x)}'],['b','@a[1];$add(x){a[0]=a[0]+x;^a[0]}']]));
  const jobs = Array.from({length:12},(_,i)=>({calls:[
    {fn:'a.go',args:[i],expect:i},{fn:'a.go',args:[10],expect:i+10}
  ]}));
  const current = p.parallel(jobs,3);
  p.edit('b.add','+x','+x*2');
  const {ok,threads,results} = await current;
  assert(ok);
  assert.equal(new Set(threads).size,3);
  assert.deepEqual(results.map(r=>r.last),jobs.map((_,i)=>10+i));
  const failed = await p.request({op:'parallel',jobs:[
    {calls:[{fn:'a.go',args:[4],expect:8}]},
    {maxSteps:2,calls:[{fn:'a.go',args:[3]}]}, jobs[2]
  ],workers:2});
  assert.equal(failed.ok,false);
  assert.equal(failed.results[0].last,8);
  assert.match(failed.results[1].error,/Step limit/);
  assert.equal(failed.results[2].actual.value,4);
  assert.equal(p.runtime().call(undefined,1).value,2);
  await assert.rejects(p.parallel(jobs,9),/workers/);
  await assert.rejects(p.parallel([],2),/jobs/);
  console.log('PASS 12 ordered jobs across 3 threads, isolated state, snapshot, budget and failure handling');
}
main().catch(e=>{console.error(e);process.exitCode=1});
