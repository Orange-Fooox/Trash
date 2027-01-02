'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const {link}=require('../native.cjs'),T=require('../compiler');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-exe-'));
 try{
  const source=fs.readFileSync(path.join(__dirname,'../examples/native/score.trash'),'utf8');
  const dest=path.join(dir,process.platform==='win32'?'score.exe':'score');
  link(source,'score',dest);
  assert.throws(()=>link(source,'score',dest),/already exists/);
  const run=args=>spawnSync(dest,args,{encoding:'utf8',timeout:5000});
  const bytes=T.compile(source).bytes;
  for(const n of [-2147483648,-1,0,1,2,3,7,8,9,2147483647]){
   const r=run([String(n)]);assert.equal(r.status,0);
   const x=(await T.createRuntime(bytes)).call('score',n);
   assert.equal(r.stdout.trim(),String(x.value))
  }
  for(const args of [[],['2147483648'],['abc'],['2','3']])assert.equal(run(args).status,64);
  console.log('PASS standalone x64, argument checks, WASM parity and no overwrite')
  require('./win64.cjs');
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
