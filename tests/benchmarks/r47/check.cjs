'use strict';
// Fast integrity check of the published data. Does not depend on the external
// compilers or enforce a timing threshold on another machine.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {createHash}=require('node:crypto');
const {summarize,order,columns}=require('./run.cjs');
const {source}=require('./build.cjs');
const {refs,map}=require('../scale/simulation/run.cjs');
const r=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2],'utf8')):require('./results.json');
assert.equal(r.sourceSHA256,createHash('sha256').update(source).digest('hex'));
assert.equal(r.hash,'6bef99f6');
assert.deepEqual(r.hits,refs.map(ref=>ref.hits));
assert.deepEqual(r.histogram,map.histogram);
assert.deepEqual([r.N,r.steps,r.seed,r.cells,r.warmups,r.rounds],[100000,4,92417,1896032,6,36]);
assert.deepEqual(r.columns,columns);
assert.deepEqual(Object.keys(r.results).sort(),order(0).sort());
assert.deepEqual(r.orders,Array.from({length:r.rounds},(_,i)=>order(i+r.warmups)));
for(const [name,stats] of Object.entries(r.results)){
  for(let i=0;i<6;i++)assert.equal(r.orders.filter(row=>row[i]===name).length,6);
  assert.equal(stats.ms.length,r.rounds);
  for(const row of stats.ms){
    assert(row.length===columns.length&&row.every(x=>Number.isFinite(x)&&x>0));
    assert(Math.abs(row[0]+row[1]+row[2]-row[5])<0.0000021);
    assert(Math.abs(row[3]+row[4]-row[6])<0.0000016);
  }
  assert.deepEqual(summarize(stats.ms),stats);
}
console.log('PASS r47: scene, orders, 216 samples, stage totals, medians and p95');
