'use strict';
const fs = require('node:fs');
const path = require('node:path');
const T = require('../../compiler.js');
const source = fs.readFileSync(path.join(__dirname,'../../tests/benchmarks/scale/simulation/world.trash'),'utf8');

// Build the oracle from the unmodified simulation in the repository.
async function reference(capture=false) {
  const {ast,bytes} = T.compile(source,{skipCompact:true});
  const runtime = await T.createRuntime(bytes);
  const memory = new Int32Array(runtime.exports.memory.buffer,0,ast.cells);
  const arrays = Object.fromEntries(ast.arrays.map(a=>[a.name,memory.subarray(a.base/4,a.base/4+a.size)]));
  let rng=173429, calls=0, steps=0;
  function random() {
    rng^=rng<<13; rng^=rng>>>17; rng^=rng<<5;
    return rng>>>0;
  }
  const {px,py,vx,vy,height,vox}=arrays;
  for (const [arr,lo,hi] of [[px,64,32704],[py,64,16320],[vx,-8,9],[vy,-8,9]]) {
    for(let i=0;i<arr.length;i++) arr[i]=lo+random()%(hi-lo);
  }
  px[0]=px[1]=py[0]=py[1]=64;
  px[2]=32703;py[2]=16319;vx[2]=vy[2]=15;
  height.fill(-1);vox.fill(-1);
  const records=[],hits=[];
  let trace=[];
  function call(fn,...args) {
    const r=runtime.call(fn,...args);
    calls++;steps+=r.steps;
    if(capture) trace.push(r.value,50000-r.steps);
    return r.value;
  }
  function snapshot() {
    if(!capture) return;
    records.push(Buffer.from(Int32Array.from(trace).buffer),Buffer.from(memory.slice().buffer));
    trace=[];
  }
  call('lattice',-15,127,92417);
  call('sample',-35,127,92417);
  for(let t=0;t<4;t++) {
    for(let i=0;i<131072;i+=32768) call('reset',i);
    const batch=(fn,n,...args)=>{
      let total=0;
      for(let i=0;i<100000;i+=n) total+=call(fn,i,Math.min(n,100000-i),...args);
      return total;
    };
    batch('insert',1024);
    hits.push(batch('contacts',32));
    batch('integrate',512,19000,7850);
    snapshot();
  }
  for(let i=0;i<16384;i+=128) call('terrain',i,92417);
  for(let i=0;i<16384;i+=64) call('blocks',i);
  snapshot();
  let hash=2166136261;
  for(const word of memory) hash=Math.imul(hash^word,16777619)>>>0;
  const histogram=Array(6).fill(0);
  for(const v of vox) histogram[v]++;
  return {hash,steps,calls,hits,histogram,records};
}
module.exports={source,reference};
