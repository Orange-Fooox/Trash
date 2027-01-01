'use strict';
const {createHash} = require('node:crypto');
const {normalize,run,json} = require('./regression.cjs');
const {runtime,target} = require('./project-runtime.cjs');
const T = require('../../compiler.js');

// Match an entire function: two zero-initialized locals, a constant length
// reduction over a proven in-bounds array, then return the accumulator.
function suggest(items,fn) {
  const [name,symbol] = target(fn), item = items.get(name);
  if (!item) throw Error('Unknown module: '+name);
  const f = T.parse(item.source,item.links).functions.find(f=>f.name===symbol);
  if (!f || f.hasFloat || f.params.length || f.body.length!==4) return null;
  const [i,sum,loop,ret] = f.body;
  if (![i,sum].every(v=>v.k==='let' && v.x.k==='n' && v.x.v===0) ||
      loop.k!=='loop' || loop.x.k!=='n' || loop.b.length!==2 ||
      ret.k!=='ret' || ret.x.k!=='v' || ret.x.idx!==sum.idx) return null;
  const [add,inc] = loop.b;
  const plus = (s,index)=>s.k==='set' && s.idx===index && s.x.k==='bin' && s.x.op==='+' &&
    s.x.a.k==='v' && s.x.a.idx===index;
  if (!plus(inc,i.idx) || inc.x.b.k!=='n' || inc.x.b.v!==1 || !plus(add,sum.idx)) return null;
  const array = add.x.b;
  if (array.k!=='arr' || array.i.k!=='v' || array.i.idx!==i.idx || loop.x.v>array.size) return null;
  return '^sum_i32('+array.name+',0,'+loop.x.v+')';
}

// Compare observable results, output and final persistent arrays on every
// workload. Fuel can differ, but all versions must respect the same budget.
function signature(items,test) {
  const hash = createHash('sha256'), state = {instances:new Map()};
  const result = run({runtime:n=>runtime(items,null,n,null,state)},test,o=>hash.update(json(o)+'\n'));
  if (!result.ok) throw Error('Failed '+result.fn+' #'+result.index+': '+(result.error||'expectation'));
  for (const name of [...items.keys()].sort()) {
    const {cells} = items.get(name);
    if (!cells) continue;
    const memory = state.instances.get(name)?.memory;
    hash.update(memory ? Buffer.from(memory.buffer,0,cells*4) : Buffer.alloc(cells*4));
  }
  return hash.digest('hex');
}
function sample(items,test) {
  const rt = runtime(items,null,test.maxSteps,null,{instances:new Map(),prelink:test.calls});
  const start = process.hrtime.bigint();
  for (const call of test.calls) rt.call(call.fn,...call.args);
  return Number(process.hrtime.bigint()-start);
}

function tune(items,raw,suite,options,stage) {
  const test = normalize(raw);
  let {candidates = [],auto} = options;
  if (!Array.isArray(candidates) || candidates.length>8) throw Error('Expected at most 8 candidates');
  candidates = candidates.slice();
  if (auto) {
    const body = suggest(items,auto);
    if (body) {
      const from = options.source;
      const left = from.indexOf('{');
      if (left>=0 && !from.slice(0,left).includes('#') && !from.slice(0,left).includes('//'))
        candidates.push([{fn:auto,from,to:from.slice(0,left+1)+body+'}'}]);
    }
  }
  if (!candidates.length) throw Error('No candidate, provide edits or a supported reduction');
  const all = [...suite,test], checks = all.map(t=>signature(items,t));
  const valid = [{index:0,items,ns:[]}], rejected = [];
  for (const [i,edits] of candidates.entries()) {
    try {
      const next = stage(edits);
      for (const [k,t] of all.entries()) {
        if (signature(next,t)!==checks[k]) throw Error('Behavior differs on trace '+k);
      }
      valid.push({index:i+1,items:next,ns:[],edits});
    } catch (e) { rejected.push({index:i+1,error:e.message}); }
  }
  // Rotate the first candidate. Linking and verification stay outside timing.
  for (let round=0;round<10;round++) {
    for (let i=0;i<valid.length;i++) {
      const v = valid[(i+round)%valid.length], ns = sample(v.items,test);
      if (round>=3) v.ns.push(ns);
    }
  }
  const base = valid[0];
  for (const v of valid) v.medianNs = v.ns.toSorted((a,b)=>a-b)[3];
  let winner = base;
  for (const v of valid.slice(1)) {
    const wins = v.ns.filter((n,i)=>n<base.ns[i]).length;
    if (wins>=5 && v.medianNs<base.medianNs*0.95 && v.medianNs<winner.medianNs) winner = v;
  }
  return {items:winner.items,report:{
    winner:winner.index,applied:winner!==base,edits:winner.edits??[],verified:all.length,
    timings:valid.map(({index,medianNs,ns})=>({index,medianNs,ns})),rejected
  }};
}
module.exports = {tune};
