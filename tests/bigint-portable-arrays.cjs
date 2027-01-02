'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),P=require('../src/bigint/portable.cjs'),T=require('../compiler');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-big-arrays-'));
(async()=>{
 const programs=[
 ['@a[5]:big;@total:big=9007199254740993n;$f(n:i32,x:big):big{a[n]=x;a[n]+=total;total=a[n];^total}',[[0,'2'],[4,'-1'],[2,'9007199254740993'],[-1,'3'],[5,'3']]],
 ['@a[5]:big;$f(n:i32,x:big):big{@i=0;~n{a[i]=x;i+=1}^a[3]}',[[0,'12'],[4,'-9007199254740993'],[6,'1'],[-1,'5']]],
 ['@total:big=-9007199254740993n;$add(x:big):big{total+=x;^total}$f(x:big,y:big):big{^add(x)+add(y)}',[['0','0'],['1','-2'],['9007199254740993','9']]],
 ['@a[2]:big;@i[1];$side():big{i[0]+=1;a[0]=999n;^2n}$index(){i[0]+=1;^0}$f(x:big):big{a[0]=x;a[index()]+=side();^a[0]}',[['11'],['9999999999999999999999999999']]],
 ['@a[2]:big;$bad():big{^1n/0n}$f(k:i32):big{a[k]=bad();^a[k]}',[[2],[-1],[0]]],
 ['@a[3];@g:i32=-2147483648;$f(n:i32){a[n]=g;a[n]-=1;^a[n]}',[[0],[2],[-1],[3]]],
 ['@a[2]:big;$f(n:i32,x:big):big{a[n]=x;^a[0]}',[[0,'7'],[1,'9999999999999999999999999999']]],
 ];
 let seed=5n;for(let i=0;i<32;i++){seed=BigInt.asUintN(64,seed*6364136223846793005n+1n);let v=seed<<BigInt(31*i);if(i%2)v=-v;programs[0][1].push([i%5,v.toString()]);programs[2][1].push([v.toString(),(-v).toString()])}
 let n=0;
 for(const [i,[src,pairs]] of programs.entries()){
  let p=P.lower(src,'f'),bs=[await P.wasm(p),await P.wasm(p,'selfhost')],c=T.compile(src).bytes;
  for(const fmt of process.platform==='win32'?['coff']:['elf','coff']){let d=path.join(dir,i+'-'+fmt);fs.mkdirSync(d);bs.push(P.native(p,d,fmt))}
  for(const args of pairs){let want,error;try{let r=(await T.createRuntime(c)).call('f',...args);want={value:r.value,valueType:r.valueType??'i32'}}catch(e){let code=e.details?.code;error=code==='BOUNDS_OR_TRAP'?'BIGINT_BOUNDS':code;assert(['BIGINT_BOUNDS','BIGINT_DIV_ZERO'].includes(error),e.message)}
   for(const backend of bs){try{let got=await backend.call(args);assert(!error);assert.deepEqual(got,want)}catch(e){if(e.code==='ERR_ASSERTION')throw e;assert.equal(e.code,error,src+' '+args)}n++}
  }
 }
 assert.throws(()=>P.lower('@a[200]:big;$f(i:i32):big{^a[i]}','f'),e=>e.code==='BIGINT_LIMIT');
 assert.throws(()=>P.lower('@a[2]:f32;$f(a:big):big{^a}','f'),e=>e.code==='BIGINT_PORTABLE_UNSUPPORTED');
 assert.throws(()=>P.lower('@a[2];$f(n:i32){^sum_i32(a,n,2)}','f'),e=>e.code==='BIGINT_PORTABLE_UNSUPPORTED');
 console.log(JSON.stringify({status:'PASS_PORTABLE_ARRAYS_R10',exactResults:n,globals:true,arrays:true,oneInvocationState:true,compoundSideEffects:true,boundsBeforeRhs:true,freshInstanceEachCall:true}));
})().finally(()=>fs.rmSync(dir,{recursive:true,force:true})).catch(e=>{console.error(e);process.exit(1)});
