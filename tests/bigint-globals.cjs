'use strict';
const assert=require('node:assert/strict'),T=require('../compiler'),{Project}=require('../project.cjs');
(async()=>{
 let cases=0;
 const vals=[0n,1n,-1n,9007199254740993123456789n,-9007199254740993123456789n,(1n<<4096n)-1n,-((1n<<4096n)-1n)];
 for(const opts of [{},{autoFuel:true}])for(const v of vals){
  const source=`@total:big=${v}n;@other:big=-0n;$get():big{^total}$change(x:big):big{total=x;^total}$add(x:big):big{total+=x;^total}$othernum():big{^other}$shadow(total:big):big{^total+1n}`;
  const c=T.compile(source,opts);assert.equal(c.ast.arrays[0].initial,v.toString());assert.equal(typeof c.ast.arrays[0].initial,'string');
  const rt=await T.createRuntime(c.bytes);assert.equal(rt.call('get').value,v.toString());assert.equal(rt.call('othernum').value,'0');assert.equal(rt.call('shadow','17').value,'18');assert.equal(rt.call('get').value,v.toString());
  assert.equal(rt.call('change','9007199254740993123456789').value,'9007199254740993123456789');assert.equal(rt.call('add','-7').value,'9007199254740993123456782');assert.equal(rt.call('get').value,'9007199254740993123456782');
  const fresh=await T.createRuntime(c.bytes);assert.equal(fresh.call('get').value,v.toString());cases++;
 }
 let seed=5n;for(let i=0;i<128;i++){seed=BigInt.asUintN(64,seed*6364136223846793005n+1n);let v=(seed<<BigInt(31*i))^seed;if(i%2)v=-v;const rt=await T.createRuntime(T.compile(`@x:big=${v}n;$get():big{^x}`).bytes);assert.equal(rt.call('get').value,v.toString());cases++}
 for(const s of ['@x:big=1n+2n;$f():big{^x}','@x:big=1.5;$f():big{^x}','@x:big=1;$f():big{^x}','@x:big=4n;$f():big{^x[0]}'])assert.throws(()=>T.compile(s));
 const mixed='@n:i32=17;@x:big=999999999999999999999n;@d:f64=1.5;@arr[2]:big;$get():big{^x}$mut(y:big):big{arr[1]=y;x+=y;^x}$count(){n+=1;^n}$floatval():f64{d+=1.0;^d}$getarr():big{^arr[1]}';
 const p=new Project();p.build({entry:'main.get',modules:{main:{}}},new Map([['main',mixed]]));
 const pr=p.runtime();assert.equal(pr.call('main.get').value,'999999999999999999999');assert.equal(pr.call('main.mut','2').value,'1000000000000000000001');assert.equal(pr.call('main.getarr').value,'2');assert.equal(pr.call('main.count').value,18);assert.equal(pr.call('main.floatval').value,2.5);
 const live=p.live();assert.equal(live.call('main.mut','17').value,'1000000000000000000016');const patch=live.patch([{fn:'main.count',from:'n+=1',to:'n=n+1'}],{calls:[{fn:'main.count',expect:18}]});assert.equal(patch.applied,true);assert.equal(live.call('main.get').value,'1000000000000000000016');assert.equal(live.call('main.getarr').value,'17');
 assert.equal(p.runtime().call('main.get').value,'999999999999999999999');
 const c=T.compile('@x:big=2n;>x');assert.equal(c.ast.arrays.length,0);assert.equal((await T.run(c.bytes)).output[0],'2');
 console.log(JSON.stringify({status:'PASS_BIGINT_GLOBALS_R5',exactInitializers:cases,shadowing:true,persistentCaptured:true,independentInstances:true,mixedLayout:true,livePatch:true,invalidInitializersRejected:true,uncapturedUnchanged:true}));
})().catch(e=>{console.error(e);process.exit(1)});
