'use strict';
const {normalize, run, json} = require('./regression.cjs');
const {createHash} = require('node:crypto');

// id > 0 enters a function. Zero leaves it with its result on the WASM stack.
// A single stack spans all imports. Own costs exclude completed child frames.
class Profiler {
  #stack = [];
  #rows = new Map();
  bind(name, functions, fuel) {
    const names = [...functions.keys()].map(f=>name+'.'+f);
    return id => {
      const now = process.hrtime.bigint(), remaining = fuel.value;
      if (id) {
        const fn = names[id-1];
        if (!this.#rows.has(fn)) this.#rows.set(fn,{fn,calls:0,selfSteps:0,totalSteps:0,selfNs:0,totalNs:0});
        this.#stack.push({row:this.#rows.get(fn),now,remaining,childNs:0,childSteps:0});
        return;
      }
      const {row,now:start,remaining:before,childNs,childSteps} = this.#stack.pop();
      const ns = Number(now-start), steps = before-remaining;
      row.calls++;
      row.totalNs += ns;
      row.totalSteps += steps;
      row.selfNs += ns-childNs;
      row.selfSteps += steps-childSteps;
      const parent = this.#stack.at(-1);
      if (parent) { parent.childNs += ns; parent.childSteps += steps; }
    };
  }
  report(steps) {
    const rows = [...this.#rows.values()];
    if (this.#stack.length || rows.reduce((n,r)=>n+r.selfSteps,0)!==steps) throw Error('Profile accounting mismatch');
    return rows.sort((a,b)=>b.selfNs-a.selfNs || b.selfSteps-a.selfSteps);
  }
}

function profile(project, instrumented, raw) {
  const test = normalize(raw), profiler = new Profiler();
  function measure(p) {
    const hash = createHash('sha256');
    const result = run(p,test,value=>hash.update(json(value)+'\n'));
    if (!result.ok) throw Error('Profile failed at '+result.fn+' #'+result.index+': '+(result.error || 'unexpected result'));
    return {...result,hash:hash.digest('hex')};
  }
  const reference = measure(project);
  const measured = measure({runtime:n=>instrumented(n,profiler)});
  if (reference.hash !== measured.hash || reference.steps !== measured.steps) throw Error('Profile changed behavior');
  return {calls:measured.calls,steps:measured.steps,functions:profiler.report(measured.steps)};
}
module.exports = {profile};
