'use strict';
const assert=require('node:assert/strict'),T=require('../compiler'),{Project}=require('../project.cjs');
(async()=>{
 const src='@a[7]:big;@b[2]:big;@i[1];$read(k):big{^a[k]}$setval(k,v:big):big{a[k]=v;^a[k]}$addval(k,v:big):big{a[k]+=v;^a[k]}$divval(k,v:big):big{a[k]/=v;^a[k]}$transfer(k):big{b[0]=a[k];^b[0]}$scratch():big{^b[0]}$side():big{i[0]+=1;a[0]=999n;^2n}$precheck(k):big{a[k]=side();^a[k]}$compound():big{a[0]+=side();^a[0]}$effects(){^i[0]}$index(){i[0]+=1;^0}$indexed():big{a[index()]+=1n;^a[0]}';
 const big=(1n<<4096n)-1n;let checks=0;
 for(const opts of [{},{autoFuel:true}]){
  const c=T.compile(src,opts),rt=await T.createRuntime(c.bytes);for(let i=0;i<7;i++)assert.equal(rt.call('read',i).value,'0');
  for(const [i,n] of [0n,1n,-1n,9007199254740993123456789n,-(1n<<4095n),big,-big].entries()){
   const out=rt.call('setval',i,n.toString());assert.equal(out.value,n.toString());assert.equal(out.valueType,'big');assert.equal(rt.call('read',i).value,out.value);checks++;
  }
  let rand=31929n;for(let j=0;j<128;j++){rand=BigInt.asUintN(64,rand*6364136223846793005n+1n);let v=(rand<<(BigInt(j%63)*64n))|(rand^0xdeadbeefn);if(j%2)v=-v;assert.equal(rt.call('setval',2,v.toString()).value,v.toString());assert.equal(rt.call('read',2).value,v.toString());checks++}
  assert.equal(rt.call('transfer',5).value,big.toString());assert.equal(rt.call('setval',5,'1').value,'1');assert.equal(rt.call('scratch').value,big.toString());
  assert.equal(rt.call('addval',3,'-7').value,'9007199254740993123456782');assert.equal(rt.call('divval',3,'-3').value,'-3002399751580331041152260');
  assert.throws(()=>rt.call('divval',3,'0'),e=>e.details?.code==='BIGINT_DIV_ZERO');assert.equal(rt.call('read',3).value,'-3002399751580331041152260');
  assert.throws(()=>rt.call('addval',6,'-1'),e=>e.details?.code==='BIGINT_LIMIT');assert.equal(rt.call('read',6).value,(-big).toString());
  for(const k of [-1,7,2147483647,-2147483648])for(const f of ['read','setval'])assert.throws(()=>rt.call(f,k,...(f==='setval'?['123']:[])),e=>e.details?.code==='BIGINT_BOUNDS');
  assert.throws(()=>rt.call('precheck',7),e=>e.details?.code==='BIGINT_BOUNDS');assert.equal(rt.call('effects').value,0);
  rt.call('setval',0,'11');assert.equal(rt.call('compound').value,'13');assert.equal(rt.call('effects').value,1);assert.equal(rt.call('indexed').value,'14');assert.equal(rt.call('effects').value,2);
  assert.throws(()=>rt.call('setval',0,12),/BigInt/);
  const bytes=new Uint8Array(rt.exports.memory.buffer,0,516);rt.call('setval',0,'0');assert(bytes.every(x=>x===0));
  new DataView(rt.exports.memory.buffer).setInt32(0,513,true);assert.throws(()=>rt.call('read',0),e=>e.details?.code==='BIGINT_HANDLE');rt.call('setval',0,'1');assert.equal(rt.call('read',0).value,'1');
  const second=await T.createRuntime(c.bytes);assert.equal(second.call('read',0).value,'0');
 }
 const spec={entry:'app.getval',modules:{app:{},other:{}}},sources=new Map([['app','@a[2]:big;$getval():big{^a[0]}$putval(v:big):big{a[0]=v;^a[0]}$plus(v:big):big{^v+1n}'],['other','@a[2]:big;$getval():big{^a[0]}$putval(v:big):big{a[0]=v;^a[0]}']]);
 const p=new Project();p.build(spec,sources);const pr=p.runtime();assert.equal(pr.call('app.putval',big.toString()).value,big.toString());assert.equal(pr.call('other.getval').value,'0');assert.equal(pr.call('other.putval','7').value,'7');assert.equal(pr.call('app.getval').value,big.toString());assert.throws(()=>pr.slice('app.a',0,1),/BigInt/);
 const live=p.live();live.call('app.putval','123456789012345678901234567890');const patch=live.patch([{fn:'app.plus',from:'v+1n',to:'1n+v'}],{calls:[{fn:'app.plus',args:['9'],expect:'10'}]});assert.equal(patch.applied,true);assert.equal(live.call('app.getval').value,'123456789012345678901234567890');
 assert.throws(()=>T.compile('@a[5000000]:big'),/Массивы/);assert.throws(()=>T.compile('@a[2]:big;zero(a,2)'),/i32/);assert.throws(()=>T.compile('@a[2]:big; a[0]=1'),/тип/i);
 const old=T.compile('@a[2]:i32; a[0]=1; >a[0]').bytes;assert(!WebAssembly.Module.imports(new WebAssembly.Module(old)).some(x=>x.name.startsWith('big_')));
 console.log(JSON.stringify({status:'PASS_BIGINT_ARRAYS_R4',exactValueCases:checks,zeroInitialization:true,persistentSlots:true,compoundEvaluationOrder:true,boundsBeforeRhs:true,noPartialWrite:true,canonicalEncoding:true,linkedIsolation:true,livePatch:true}));
})().catch(e=>{console.error(e);process.exit(1)});
