'use strict';
const T=require('../compiler'), assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
(async()=>{
 for(const [code,stmt] of [['DIV_ZERO','^42/i'],['BOUNDS_OR_TRAP','^a[i+4]'],['FUEL','&1{}^0']]){
   const src='@a[2];$f(i){\n  '+stmt+'\n}\n$g(n){^f(n)}\n>g(0)';
   for(const autoFuel of [false,true]){
     const r=T.compile(src,{autoFuel});
     const module=T.attachMap(await WebAssembly.compile(r.bytes),r.bytes);
     await assert.rejects(T.run(module,{maxSteps:500}),(e)=>{
       assert.equal(e.line,2);assert.equal(e.details.code,code);
       assert.equal(e.details.frames[0].fn,'f');
       assert(e.details.frames.some(x=>x.fn==='g'));return true
     })
   }
 }
 const {Project}=require('../project.cjs'),p=new Project();
 p.build({entry:'y.main',modules:{x:{file:'x.trash'},y:{file:'y.trash',use:{divide:'x.d'}}}},
  new Map([['x','$d(n){\n^2/n}'],['y','$main(){^divide(0)}']]));
 assert.throws(()=>p.runtime().call(),e=>{
  assert.deepEqual(e.details.frames.map(x=>x.fn),['x.d','y.main']);
  assert.equal(e.details.frames[0].line,2);return true
 });
 const q=spawnSync(process.execPath,['trash-ai.cjs'],{input:'{"m":"check","s":">1"}\n',encoding:'utf8',env:{...process.env,TRASH_TOKENIZER_PYTHON:'nonexistent-python-trash-test'}});
 assert.match(JSON.parse(q.stdout).e,/TRASH_TOKENIZER_PYTHON/);
 console.log('PASS runtime source locations, stack and missing Python')
})().catch(e=>{console.error(e);process.exitCode=1});
