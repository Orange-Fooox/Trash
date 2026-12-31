'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),readline=require('node:readline');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createHash}=require('node:crypto');
const {build,source}=require('./build.cjs');
const {reference}=require('../../../examples/native-world/reference.cjs');
const {compare}=require('../scale/build.cjs');
const {initial,refs,map,N,steps,tx,ty,seed}=require('../scale/simulation/run.cjs');
const names=['trashX64','rustX64','bloodX64','baselineX64','trashWasm','bloodWasm'];
const columns=['grid','contacts','update','terrain','blocks','tick','world'];
const hits=refs.map(r=>r.hits);
const buf=m=>Buffer.from(m.buffer,m.byteOffset,m.byteLength);

async function oracle(cwd,ast){
  // Validate r46 memory dumps against the independent JS sweep and floating
  // point noise interpolation before using them to check the entire arena.
  const {records,hash,histogram,hits:actual}=await reference(true);
  assert.deepEqual(actual,hits);assert.deepEqual(histogram,map.histogram);
  assert.equal(hash,0x6bef99f6);
  const snapshots=records.filter((_,i)=>i%2);
  const input=new Int32Array(ast.cells);
  const layout=m=>Object.fromEntries(ast.arrays.map(a=>[a.name,m.subarray(a.base/4,a.base/4+a.size)]));
  const arrays=layout(input);
  for(const [key,a] of Object.entries(initial))arrays[key].set(a);
  arrays.height.fill(-1);arrays.vox.fill(-1);
  assert.equal(snapshots.length,steps+1);
  for(const [i,b] of snapshots.entries()){
    assert.equal(b.length,ast.cells*4);
    const view=layout(new Int32Array(b.buffer,b.byteOffset,ast.cells));
    const expected=i<steps?refs[i].arrays:{height:map.height,vox:map.vox};
    for(const [key,a] of Object.entries(expected))compare(view[key],a,key);
  }
  const fd=fs.openSync(path.join(cwd,'oracle.bin'),'wx');
  try{for(const data of [buf(input),...snapshots])fs.writeFileSync(fd,data)}
  finally{fs.closeSync(fd)}
  return {input,snapshots,hash};
}
function runWasm({f,memory},{input,snapshots}){
  memory.set(input);
  const view=buf(memory);
  let grid=0,contacts=0,update=0;
  for(let step=0;step<steps;step++){
    let count=0;
    const t0=performance.now();
    for(let i=0;i<131072;i+=32768)f.reset(i);
    for(let i=0;i<N;i+=1024)f.insert(i,Math.min(1024,N-i));
    const t1=performance.now();
    for(let i=0;i<N;i+=32)count+=f.contacts(i,32);
    const t2=performance.now();
    for(let i=0;i<N;i+=512)f.integrate(i,Math.min(512,N-i),tx,ty);
    const t3=performance.now();
    grid+=t1-t0;contacts+=t2-t1;update+=t3-t2;
    assert.equal(count,hits[step]);
    assert(view.equals(snapshots[step]),'WASM state mismatch at step '+step);
  }
  const t0=performance.now();
  for(let i=0;i<16384;i+=128)f.terrain(i,seed);
  const t1=performance.now();
  for(let i=0;i<16384;i+=64)f.blocks(i);
  const t2=performance.now();
  assert(view.equals(snapshots[steps]),'WASM world mismatch');
  return [grid/steps,contacts/steps,update/steps,t1-t0,t2-t1];
}
function summarize(rows){
  const percentile=p=>Object.fromEntries(columns.map((key,i)=>{
    const xs=rows.map(r=>r[i]).sort((a,b)=>a-b);
    const k=(xs.length-1)*p,lo=Math.floor(k);
    return [key,+(xs[lo]+(k-lo)*(xs[Math.ceil(k)]-xs[lo])).toFixed(5)];
  }));
  return {median:percentile(.5),p95:percentile(.95),ms:rows};
}
// Rotate the start and reverse direction every six rounds to balance order.
function order(i){
  const direction=Math.floor(i/names.length)%2?-1:1;
  return names.map((_,j)=>names[(i+direction*j+names.length)%names.length]);
}
async function main(cwd,smoke){
  const engines=build(cwd,hits);
  const expected=await oracle(cwd,engines.ast);
  const samples=Object.fromEntries(names.map(k=>[k,[]]));
  const proc=spawn(path.join(cwd,'native'),[],{cwd,stdio:['pipe','pipe','inherit']});
  const closed=once(proc,'close');
  const output=readline.createInterface({input:proc.stdout})[Symbol.asyncIterator]();
  const rounds=smoke?1:36,warmups=smoke?0:6;
  try{
    for(let i=-warmups;i<rounds;i++){
      for(const name of order(i+warmups)){
        const id=names.indexOf(name);
        let row;
        if(id<4){
          proc.stdin.write(String(id));
          const line=await output.next();
          assert(!line.done,'native host stopped at '+name);
          row=JSON.parse(line.value);
        }else row=runWasm(engines[name],expected);
        assert(row.length===5&&row.every(x=>Number.isFinite(x)&&x>0),'invalid sample');
        if(i>=0)samples[name].push([...row,row[0]+row[1]+row[2],row[3]+row[4]].map(x=>+x.toFixed(6)));
        if(i===-warmups)console.error('PASS '+name+' · five snapshots');
      }
    }
  }finally{
    proc.stdin.end();
    const [code,signal]=await closed;
    assert.equal(code,0,'native exit '+(signal||code));
  }
  return {cpu:os.cpus()[0].model,platform:process.platform,arch:process.arch,node:process.version,
    affinity:fs.readFileSync('/proc/self/status','utf8').match(/^Cpus_allowed_list:\s*(.+)$/m)?.[1],
    ...engines.buildInfo,sourceSHA256:createHash('sha256').update(source).digest('hex'),
    N,steps,seed,hits,histogram:map.histogram,cells:engines.ast.cells,hash:expected.hash.toString(16),
    warmups,rounds,orders:Array.from({length:rounds},(_,i)=>order(i+warmups)),columns,
    results:Object.fromEntries(names.map(k=>[k,summarize(samples[k])]))};
}
module.exports={summarize,order,columns};
if(require.main===module){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'trash-r47-'));
  main(cwd,process.argv.includes('--smoke')).then(r=>console.log(JSON.stringify(r,null,2)))
    .catch(e=>{console.error(e);process.exitCode=1})
    .finally(()=>fs.rmSync(cwd,{recursive:true,force:true}));
}
