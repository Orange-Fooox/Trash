'use strict';
const {build,compare,stats}=require('../build.cjs'),assert=require('node:assert/strict');
const engines=build('attention','attention.trash','append',process.argv.includes('--generate'),{noSIMD:true});
const D=64,L=256,prefix=240,rounds=11,warmups=3,seed=513347;
let state=seed;
function signed(max){state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)%(2*max+1)-max}
const input=Int32Array.from({length:L*D},()=>signed(7));
const matrix=Int32Array.from({length:D*D*3},()=>signed(4));
const expq=Int32Array.from({length:4097},(_,i)=>Math.round(Math.exp(-i/256)*65536));
function reference(tokens){
 const project=(token,part,j)=>{
  let s=0;
  for(let k=0;k<D;k++)s+=tokens[token*D+k]*matrix[(part*D+j)*D+k];
  return Math.trunc(s/16)
 };
 const keys=new Int32Array(L*D),values=new Int32Array(L*D);
 const out=new Int32Array(L*D),denom=new Int32Array(L),numerator=new Int32Array(L*D);
 for(let i=0;i<L;i++)for(let j=0;j<D;j++){
  keys[i*D+j]=project(i,1,j);values[j*L+i]=project(i,2,j)
 }
 let maxSoftmaxError=0;
 for(let t=prefix;t<L;t++){
  const query=Array.from({length:D},(_,j)=>project(t,0,j));
  const logits=Array.from({length:t+1},(_,i)=>query.reduce((s,x,j)=>s+x*keys[i*D+j],0));
  const max=Math.max(...logits),weights=logits.map(x=>Math.exp((x-max)/256));
  const exact=weights.reduce((a,b)=>a+b,0);
  const quantized=weights.map(x=>Math.round(65536*x));
  denom[t]=quantized.reduce((a,b)=>a+b,0);
  for(let j=0;j<D;j++){
   const i=t*D+j;
   const v=quantized.reduce((s,w,k)=>s+w*values[j*L+k],0);
   assert(v>=-2147483648&&v<=2147483647);
   numerator[i]=v;out[i]=Math.trunc(v/denom[t]);
   const full=weights.reduce((s,w,k)=>s+w*values[j*L+k],0)/exact;
   maxSoftmaxError=Math.max(maxSoftmaxError,Math.abs(v/denom[t]-full))
  }
 }
 return {arrays:{keys,values,denom,numerator,out},maxSoftmaxError}
}
const ref=reference(input);
function check(m,expected){
 for(const [name,data] of Object.entries(expected.arrays))compare(m[name],data,name);
 assert.equal(m.state[0],L)
}
function run({m,f},cached){
 m.input.set(input);m.matrix.set(matrix);m.expq.set(expq);
 for(const name of Object.keys(ref.arrays))m[name].fill(0);
 f.invalidate(0);
 const t0=performance.now();
 if(cached)for(let i=0;i<prefix;i++)f.append(i);
 const t1=performance.now();
 for(let i=prefix;i<L;i++){
  if(!cached){
   f.invalidate(0);for(let k=0;k<i;k++)f.append(k)
  }
  f.append(i);f.attend(i);f.mix(i)
 }
 const t2=performance.now();check(m,ref);
 return {prefix:cached?t1-t0:0,decode:t2-t1,total:t2-t0}
}
const langs=['trash','blood','control'],table={};
for(const name of langs)table[name]={cached:[],recompute:[]};
for(let i=-warmups;i<rounds;i++)for(let j=0;j<3;j++){
 const lang=langs[(i+warmups+j)%3];
 for(const cached of (i+j)&1?[true,false]:[false,true]){
  const sample=run(engines[lang],cached);
  if(i>=0)table[lang][cached?'cached':'recompute'].push(sample)
 }
}
// A changed input invalidates its K and V and the suffix. Stale attention
// weights must not be used for mixing or for a future token.
const changed=input.slice(),cut=217;
changed[cut*D]=changed[cut*D]===7?-7:7;
const ref2=reference(changed);assert.notDeepEqual(ref2.arrays.keys,ref.arrays.keys);
for(const lang of langs){
 const {m,f}=engines[lang];
 assert.equal(f.append(L),-1);assert.equal(f.invalidate(-1),-1);assert.equal(f.invalidate(L+1),-1);
 m.input.set(changed);assert.equal(f.invalidate(cut),cut);
 assert.equal(f.mix(L-1),-1);assert.equal(f.attend(cut),-1);assert.equal(f.append(cut+1),-1);
 for(let i=cut;i<L;i++){
  assert.equal(f.append(i),i+1);
  if(i>=prefix){assert(f.attend(i)>0);assert.equal(f.mix(i),i*D)}
 }
 check(m,ref2);
 for(const mode of ['cached','recompute'])table[lang][mode]=stats(table[lang][mode])
}
console.log(JSON.stringify({...engines.report,D,L,prefix,seed,rounds,warmups,
 cacheBytes:2*D*L*4,maxSoftmaxError:ref.maxSoftmaxError,...table},null,2))
