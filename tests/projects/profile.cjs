'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {Project} = require('../../project.cjs');
const p = new Project();
p.build({entry:'a.go',modules:{a:{use:{scale:'b.scale'}},b:{}}},
  new Map([['a','$go(n){^scale(rec(n))}$rec(n){?n<=0{^0}^1+rec(n-1)}'],
           ['b','$scale(x){^twice(x)}$twice(x){^x*2}$half(x:f64):f64{^x/2.0}']]));
const original = p.bytes('a');
const test = {calls:[{fn:'a.go',args:[4],expect:8},{fn:'b.half',args:[7],expect:3.5}]};
const report = p.request({op:'profile',test});
const rows = Object.fromEntries(report.functions.map(r=>[r.fn,r]));
assert.equal(rows['a.rec'].calls,5);
assert.equal(rows['b.twice'].calls,1);
assert.equal(rows['a.go'].totalSteps+rows['b.half'].totalSteps,report.steps);
assert.equal(rows['a.go'].selfSteps,2);
assert.equal(rows['b.scale'].selfSteps,2);
assert.equal(rows['b.scale'].totalSteps,4);
assert(report.functions.every((r,i,a)=>r.selfNs>=0 && r.totalNs>=r.selfNs && (i===0||a[i-1].selfNs>=r.selfNs)));
assert.deepEqual(p.bytes('a'),original);
assert.throws(()=>p.profile({...test,maxSteps:3}),/Step limit/);
assert.throws(()=>p.profile({calls:[{fn:'a.go',args:[2],expect:3}]}),/unexpected/);
const world = fs.readFileSync(path.resolve(__dirname,'../benchmarks/scale/simulation/world.trash'),'utf8');
p.build({entry:'w.terrain',modules:{w:{}}},new Map([['w',world]]));
const terrain = p.profile({calls:[{fn:'w.terrain',args:[0,42],expect:128}]});
assert.equal(terrain.functions.find(r=>r.fn==='w.lattice').calls,1536);
assert.equal(terrain.functions.find(r=>r.fn==='w.sample').calls,384);
console.log('PASS trace, recursion, imports, inlined leaf, f64, budget and terrain',JSON.stringify(terrain));
