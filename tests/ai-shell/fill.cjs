'use strict';
const assert=require('node:assert/strict'),T=require('../../compiler');
let checks=0;
(async()=>{
 for(const expression of ['v','1','0','i','v+i','a[0]']){
  const s='@pad[7];@a[37];@endpad[4];$f(i,n,v){~n{a[i]='+expression+';i++}^i}';
  const make=opts=>T.verifyPack(s,{autoFuel:true,...opts}).bytes;
  const simd=make({}),scalar=make({noSIMD:true,noLocalFuel:true,noStream:true});
  for(const maxSteps of [1,2,5,8,12,15,18,19,20,41,50000]){
   const a=await T.createRuntime(simd,{maxSteps}),b=await T.createRuntime(scalar,{maxSteps});
   const actual=new Int32Array(a.exports.memory.buffer,0,48),ref=new Int32Array(b.exports.memory.buffer,0,48);
   for(const i of [-2147483648,-1,0,1,4,16,33,36,37,2147483647]){
    for(const n of [-1,0,1,2,3,4,5,6,7,8,10,16,36,37,38,2147483647]){
     actual.fill(123);ref.set(actual);
     function call(r){try{return r.call('f',i,n,-1234567)}catch(e){return e.message}}
     assert.deepEqual(call(a),call(b));assert.deepEqual(actual,ref);checks++
    }
   }
  }
 }
 console.log('PASS',checks,'dynamic fills, nonzero base, scalar tails, aliases, exclusions, budget and bounds')
})().catch(e=>{console.error(e);process.exitCode=1});
