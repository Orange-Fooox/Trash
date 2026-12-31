'use strict';
const assert=require('node:assert/strict'),T=require('../../compiler');
const srcs=[
 '?a[i]{b[i]=17}:{b[i]=18}^b[i]',
 '?a[i+1]{b[i+1]=1}:{b[i+1]=2}^a[i]',
 '?a[i-1]{b[i-1]=1}^b[i]',
 '?v&&a[i]{b[i]=3}:{b[i]=4}^v',
 '?v||a[i]{b[i]=3}:{b[i]=4}^v',
 '?a[i]&&a[i+1]{b[i+1]=1}^b[i+1]',
 '?a[i]{i=v}^a[i]',
 '?a[i]{i=5}:{i=v}^b[i]',
 '?a[i]{?v{i=-1}:{i=7}}^b[i]',
 '?a[i]{b[i]=1;i++;b[i]=2}^i',
 '?a[i+2147483647]{b[i]=5}^a[i]',
 '?a[i-2147483647]{b[i]=6}^a[i]',
 '~8{?a[i]{b[i]=a[i]}i++}^i',
 '~8{?a[i]{b[i]=a[i];i++}i++}^i',
 '~8{?v{?a[i]{b[i]=1}:{i=v}}i++}^i',
 '~8{?a[i]{b[i]=b[i]+1}:{b[i+2]=v}i++}^i',
 '~8{?a[i]{c[i]=v}i++}^i',
 '~8{b[i]=a[b[i]];i++}^i',
 '~8{a[i]=a[a[i]];i++}^i',
 '~8{b[i]=c[b[i+1]];i++}^i',
 '~8{?a[i]{b[i]=a[i]}:{b[i]=c[i]}i++}^i',
 '~8{?a[i]{^i}i++}^i',
 '?a[i]{~v{i++}}^a[i]',
 '?a[i]{&v>0{i++;v--}}^b[i]'
];
let checks=0;
function outcome(r,i,v){
 try{return r.call('test',i,v)}catch(e){return [e.name,e.message]}
}
(async()=>{
 for(const body of srcs){
  const s='@a[16];@b[16];@c[8];$test(i,v){'+body+'}';
  const compile=options=>T.verifyPack(s,{autoFuel:true,...options}).bytes;
  const a=compile({}),b=compile({noBranchProof:true,noStream:true,noRangeProof:true,noUnroll:true,noLocalFuel:true,noSIMD:true});
  for(const maxSteps of [1,3,6,9,11,16,28,33,48,54,50000]){
   const x=await T.createRuntime(a,{maxSteps}),y=await T.createRuntime(b,{maxSteps});
   const mem=new Int32Array(x.exports.memory.buffer,0,40),ref=new Int32Array(y.exports.memory.buffer,0,40);
   for(const i of [-2147483648,-2147483647,-1,0,1,6,7,8,9,14,15,16,2147483647]){
    for(const v of [-1,0,1,16]){
     for(let j=0;j<40;j++)mem[j]=v===0?0:v===1?j%8:v===16&&j%8===6?16:(j+1)%16;
     ref.set(mem);
     const msg=[body,i,v,maxSteps].join(' ');
     assert.deepEqual(outcome(x,i,v),outcome(y,i,v),msg);
     assert.deepEqual(mem,ref,msg);checks++
    }
   }
  }
 }
 console.log('PASS',checks,'branch and gather cases including aliasing, bounds, skipped reads, fuel and partial writes')
})().catch(e=>{console.error(e);process.exitCode=1});
