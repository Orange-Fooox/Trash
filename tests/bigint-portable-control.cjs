'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),P=require('../src/bigint/portable.cjs'),T=require('../compiler');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-big-control-'));
(async()=>{
 const programs=[
  '$f(a:big,b:big):big{?a<b{^a-b}^a+b}',
  '$f(a:big,b:big):big{?a==0n||b/a>1n{^b}^a}',
  '$f(a:big,b:big):big{?a!=0n&&b/a>1n{^a}^b}',
  '$g(a:big):big{?a<0n{^0n-a}^a}$sum(a:big,b:big):big{^a+b}$f(a:big,b:big):big{^sum(g(a),g(b))*2n}',
  '$f(a:big,b:big):big{@v:big=b;@i:big=0n;&i<4n{v+=a;i+=1n}^v}',
  '$f(a:big,b:big):big{@v:big=0n;~5{v+=a;?v>b{break}}^v}',
  '$f(a:big,b:big):big{@v:big=b;@i:big=0n;~5{i+=1n;?i==3n{continue}v+=a}^v}',
  '$f(a:big,b:big){^!(a>b)||a==b}',
  '$f(a:big,b:big):big{@v:big=a;?a<b{v=b-a}:{v=a+b}^v}',
  '$h(a:big,b:big):big{@v:big=0n;~3{v+=a;?v>b{^v}}^b}$f(a:big,b:big):big{^h(a,b)+h(b,a)}'
 ];
 const pairs=[[0n,0n],[0n,3n],[3n,0n],[2n,3n],[3n,2n],[-2n,3n],[2n,-3n],[-2n,-3n],[9007199254740993n,9007199254740997n]];
 let checks=0;
 for(const [i,src] of programs.entries()){
  const p=P.lower(src,'f'),ref=await T.createRuntime(T.compile(src).bytes),bs=[await P.wasm(p),await P.wasm(p,'selfhost')];
  for(const fmt of process.platform==='win32'?['coff']:['elf','coff']){const d=path.join(dir,i+'-'+fmt);fs.mkdirSync(d);bs.push(P.native(p,d,fmt))}
  for(const pair of pairs){const args=pair.map(String),r=ref.call('f',...args),want={value:r.value,valueType:r.valueType??'i32'};for(const b of bs){assert.deepEqual(await b.call(args),want,src+' '+args);checks++}}
 }
 const bad=['$f(a:big):big{^f(a)}','$g(a:big):big{^f(a)}$f(a:big):big{^g(a)}','@x[2]:f64;$f(a:big):big{^a}',' $f(a:big):big{?a>0n{@v:big=1n;^v}^a}'];
 for(const src of bad)assert.throws(()=>P.lower(src,'f'),e=>e.code==='BIGINT_PORTABLE_UNSUPPORTED'||/Объявляй переменные/.test(e.message));
 const inf=P.lower('$f(a:big):big{&1{a+=1n}^a}','f');for(const mode of ['js','selfhost'])await assert.rejects((await P.wasm(inf,mode)).call(['0']),e=>e.code==='BIGINT_LIMIT');
 const d=path.join(dir,'limit');fs.mkdirSync(d);assert.throws(()=>P.native(inf,d).call(['0']),e=>e.code==='BIGINT_LIMIT');
 console.log(JSON.stringify({status:'PASS_PORTABLE_CONTROL_R8',exactResults:checks,inlineCalls:true,earlyReturn:true,whileRepeat:true,breakContinue:true,shortCircuit:true,budget:true,recursionRejected:true}));
})().finally(()=>fs.rmSync(dir,{recursive:true,force:true})).catch(e=>{console.error(e);process.exit(1)});
