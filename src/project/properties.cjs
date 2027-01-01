'use strict';
const {isDeepStrictEqual}=require('node:util');
function integer(x){return Number.isInteger(x)&&x>=-2147483648&&x<=2147483647}
function validate(ranges){
 if(!Array.isArray(ranges)||ranges.length>16||ranges.some(r=>
   !Array.isArray(r)||r.length!==2||!r.every(integer)||r[0]>r[1]))
   throw Error('Expected up to 16 [min,max] i32 ranges')
}
// Replayable generator with boundary bias. No ambient random state.
function* inputs(ranges,count,seed){
 validate(ranges);
 if(!integer(count)||count<1||count>10000||!integer(seed))throw Error('Invalid trial count or seed');
 let state=seed>>>0;
 const next=()=>state=(Math.imul(state,1664525)+1013904223)>>>0;
 for(let n=0;n<count;n++)yield ranges.map(([lo,hi])=>{
  const zero=Math.min(hi,Math.max(lo,0));
  if(n<3)return [zero,lo,hi][n];
  const roll=next()>>>27;
  if(roll<5)return Math.min(hi,Math.max(lo,[0,-1,1,lo,hi][roll]));
  return lo+Math.floor(next()/4294967296*(hi-lo+1))
 })
}
// Minimize one coordinate at a time, preserving the failure category.
function shrink(original,ranges,fails,limit=1024){
 let args=original.slice(),changed=true,checks=0;
 while(changed&&checks<limit){
  changed=false;
  for(let i=0;i<args.length&&checks<limit;i++){
   const [lo,hi]=ranges[i],x=args[i],zero=Math.min(hi,Math.max(lo,0));
   const candidates=new Set([zero]);
   for(let delta=Math.trunc((x-zero)/2);delta;delta=Math.trunc(delta/2))
     candidates.add(x-delta);
   candidates.add(x-Math.sign(x-zero));
   for(const v of candidates){
    if(Math.abs(v-zero)>=Math.abs(x-zero)||v<lo||v>hi)continue;
    if(checks>=limit)break;
    const probe=args.slice();probe[i]=v;checks++;
    if(fails(probe)){args=probe;changed=true;break}
   }
  }
 }
 return {args,checks,limited:checks>=limit}
}
function fuzz(project,{fn,oracle,ranges,count=256,seed=1,maxSteps=50000}){
 if(!integer(maxSteps)||maxSteps<1||maxSteps>50000)throw Error('Invalid maxSteps');
 if(typeof fn!=='string'||typeof oracle!=='string'||fn===oracle)throw Error('Two distinct functions required');
 const run=(name,args)=>project.runtime(maxSteps).call(name,...args);
 function compare(args){
  // The oracle must be defined over the supplied domain.
  const expected=run(oracle,args);
  try{
   const got=run(fn,args);
   if(!Object.is(expected.value,got.value)||!isDeepStrictEqual(got.output,expected.output))
     return {kind:'mismatch',expected,got}
  }catch(e){
   if(!(e instanceof WebAssembly.RuntimeError)&&!/^(Step limit:|Output limit)/.test(e.message))throw e;
   return {kind:e.message,expected}
  }
 }
 let trials=0;
 for(const original of inputs(ranges,count,seed)){
  trials++;
  const error=compare(original);if(!error)continue;
  const minimal=shrink(original,ranges,a=>compare(a)?.kind===error.kind);
  const {expected,got}=compare(minimal.args);
  const test={maxSteps,calls:[{fn,args:minimal.args,expect:Number.isFinite(expected.value)?expected.value:String(expected.value),output:expected.output}]};
  const saved=project.check(test);
  return {ok:false,seed,trials,original,...minimal,kind:error.kind,test,got,testId:saved.testId}
 }
 return {ok:true,seed,trials}
}
module.exports={inputs,shrink,fuzz};
