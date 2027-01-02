'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),P=require('../src/bigint/portable.cjs'),T=require('../compiler');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-big-i32-'));
(async()=>{
 const programs=[
 ['$f(a:i32,b:i32){^a+b-b*a}',[[2147483647,3],[-2147483648,-1],[65536,65536],[0,-1],[-120,9]]],
 ['$f(a:i32,b:i32){^a/b}',[[12,3],[-12,5],[12,-5],[-2147483648,1],[-2147483648,-1],[3,0]]],
 ['$f(a:i32,b:i32){^a%b}',[[12,3],[-12,5],[12,-5],[-2147483648,1],[-2147483648,-1],[3,0]]],
 ['$f(a:i32,b:i32){^bxor(shl(a,b),ushr(a,b))+shr(a,b)+band(a,b)-bor(a,b)}',[[2147483647,31],[-2147483648,-1],[5,32],[1,0],[-120,9]]],
 ['$f(a:big,n:i32):big{@v:big=a;@i=0;&i<n{v+=1n;i+=1}^v}',[['9007199254740993',7],['-9007199254740993',-1],['0',0]]],
 ['$g(n:i32){^n+2}$f(a:big,n:i32):big{@v:big=a;~g(n){v+=2n}^v}',[['9007199254740993',7],['-9007199254740993',-3],['0',0]]],
 ['$f(a:i32,b:i32){?a<b{^0-a}^a>b}',[[2147483647,-1],[-2147483648,0],[1,1],[0,2]]]
 ];
 let seed=11;for(let i=0;i<32;i++){seed=(Math.imul(seed,1664525)+1013904223)|0;let a=seed;seed=(Math.imul(seed,1664525)+1013904223)|0;let b=seed;for(let j of [0,1,2,3])programs[j][1].push([a,b])}
 let checks=0;
 for(const [i,[src,pairs]] of programs.entries()){
  const p=P.lower(src,'f'),ref=await T.createRuntime(T.compile(src).bytes),bs=[await P.wasm(p),await P.wasm(p,'selfhost')];
  for(const fmt of process.platform==='win32'?['coff']:['elf','coff']){const d=path.join(dir,i+'-'+fmt);fs.mkdirSync(d);bs.push(P.native(p,d,fmt))}
  for(const args of pairs){let want,error;try{const r=ref.call('f',...args);want={value:r.value,valueType:r.valueType??'i32'}}catch(e){error=e.details?.code==='DIV_ZERO'?'DIV_ZERO':'DIV_OVERFLOW'}
   for(const b of bs){try{const got=await b.call(args);assert(!error);assert.deepEqual(got,want)}catch(e){if(e.code==='ERR_ASSERTION')throw e;assert.equal(e.code,error)}checks++}
  }
 }
 const mix=P.lower('$f(a:big,n:i32):big{^a}','f'),rt=await P.wasm(mix);
 for(const wrong of [['1',2147483648],['1','-2147483649'],['1','1.0'],['1','1e3'],[1,'1']])await assert.rejects(rt.call(wrong),e=>e.code==='BIGINT_ABI');
 assert.throws(()=>P.lower('$f(a:big,b:i32):big{^a+b}','f'),/тип/i);
 console.log(JSON.stringify({status:'PASS_PORTABLE_I32_R9',exactResults:checks,i32Wrapping:true,divisionTraps:true,mixedSignatures:true,dynamicRepeat:true,bitwise:true,strictBigArguments:true}));
})().finally(()=>fs.rmSync(dir,{recursive:true,force:true})).catch(e=>{console.error(e);process.exit(1)});
