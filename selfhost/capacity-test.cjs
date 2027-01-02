'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {makeCompiler,run,sha}=require('./bootstrap.cjs');
const T=require('../compiler.js');
(async()=>{
 const seed=Buffer.from(fs.readFileSync(path.join(__dirname,'compiler.wasm.b64'),'utf8'),'base64');
 const compile=await makeCompiler(seed);
 const source='>42;\n';
 for(const size of [39999,40000,40001,63999,79999,80000]){
  const padded='#'+'a'.repeat(size-source.length-2)+'\n'+source;
  assert.equal(Buffer.byteLength(padded),size);
  assert.deepEqual(compile(padded),compile(source));
  assert.deepEqual((await run(compile(padded))).output,['42']);
 }
 assert.throws(()=>compile('#'+'x'.repeat(80000)+'\n>1'),/bootstrap limit: 80000 bytes/);
 const many='>0;'.repeat(20000);
 assert(WebAssembly.validate(compile(many)));
 assert.throws(()=>compile('>0;'.repeat(22000)),/Trash error 1/);
 const float='>0.'+'0'.repeat(50000)+'1';
 assert.deepEqual((await run(compile(float))).output,['0']);
 for(let i=0;i<200;i++){
  const src='$f(x){^x*'+(i+1)+'};>f(7);>'+i+'.125f64;>0.25f32';
  assert.deepEqual(await run(compile(src)),await run(T.compile(src,{skipCompact:true}).bytes));
 }
 // Instantiate a legacy-layout compiler with a known output offset, no capacity export.
 const oldSource=fs.readFileSync(path.join(__dirname,'compiler.trash'),'utf8').replace('@src[80000]','@src[40000]').replaceAll('[64001]','[32001]').replace('n>=64000','n>=32000').replace('n>80000','n>40000').replaceAll('[81000]','[41000]').replace('$source_capacity(){^80000}\n','');
 const oldSeed=T.compile(oldSource,{skipCompact:true,limits:{sourceUnits:80000,lexerTokens:64000,functions:448}}).bytes,legacy=await makeCompiler(oldSeed);
 assert.deepEqual(legacy(source),compile(source)); 
 assert.throws(()=>legacy('#'+'z'.repeat(40000)+'\n>1'),/bootstrap limit: 40000 bytes/);
 for(let i=0;i<200;i++){
  const src='@x='+i+';~4{x+=2};>x;>'+i+'.0625f64';
  assert.deepEqual(compile(src),legacy(src));
 }
 console.log('PASS 80000-byte source, expanded token tables, long decimal, legacy seed, 200 runtime and 200 binary parity checks:',sha(seed));
})().catch(e=>{console.error(e);process.exitCode=1});
