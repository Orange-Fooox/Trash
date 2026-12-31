'use strict';
const T=require('../../compiler'),assert=require('node:assert/strict');
let seed=19,checks=0;
const rand=()=>seed=(Math.imul(seed,1664525)+1013904223)|0;
const compile=(s,options={})=>T.verifyPack(s,{autoFuel:true,...options}).bytes;
function outcome(run,f,...args){
 try{return run.call(f,...args)}catch(e){return e.message}
}
async function compare(s,inputs,budgets){
 const fast=compile(s);
 const slow=compile(s,{noSIMD:true,noStream:true,noDirect:true,noLocalFuel:true,noPureGroup:true,noInline:true,noRangeProof:true});
 for(const maxSteps of budgets){
  const a=await T.createRuntime(fast,{maxSteps}),b=await T.createRuntime(slow,{maxSteps});
  const x=new Int32Array(a.exports.memory.buffer),y=new Int32Array(b.exports.memory.buffer);
  for(const args of inputs){
   for(let i=0;i<192;i++)x[i]=rand();
   y.set(x);
   assert.deepEqual(outcome(a,'test',...args),outcome(b,'test',...args),s+' '+args+' '+maxSteps);
   assert.deepEqual(x,y);checks++
  }
 }
}
async function dot(){
 const src='@left[45];@right[41];@log[1];'+
 '$half(i,j,n){^dot_i16(left,right,i,j,n)}$full(i,j,n){^dot_i32(left,right,i,j,n)}'+
 '$shared(i,n){^dot_i16(left,right,i,n)}'+
 '$record(v){log[0]=log[0]*10+v;^v}'+
 '$once(){^dot_i16(left,right,record(1),record(2),record(3))}';
 for(const noSIMD of [false,true]){
  const bytes=compile(src,{noSIMD}),r=await T.createRuntime(bytes);
  const data=new Int32Array(r.exports.memory.buffer);
  for(let i=0;i<86;i++)data[i]=rand();
  data[0]=data[45]=0x80008000;
  for(const [f,C,width] of [['half',Int16Array,2],['full',Int32Array,1]]){
   const a=new C(data.buffer,0,45*width),b=new C(data.buffer,180,41*width);
   for(let i=0;i<5;i++)for(let j=0;j<6;j++)for(let n=0;n<=b.length-j;n++){
    let value=0;
    for(let k=0;k<n;k++)value=value+Math.imul(a[k+i],b[j+k])|0;
    assert.deepEqual(r.call(f,i,j,n),{value,output:[],steps:n+2});
    if(f==='half'&&i===j)assert.equal(r.call('shared',i,n).value,value);
    checks++
   }
   assert.equal(r.call(f,a.length,b.length,0).value,0);
   for(const args of [[a.length,0,1],[0,b.length,1],[0,0,-1],[0,-1,1],[-1,0,1],[1,2,2147483647]])
    assert.throws(()=>r.call(f,...args),WebAssembly.RuntimeError)
  }
  r.call('once');assert.equal(data[86],123);
  const low=await T.createRuntime(bytes,{maxSteps:65});
  assert.equal(low.call('half',0,0,63).steps,65);
  assert.throws(()=>low.call('half',0,0,64),/Лимит шагов/);
 }
 assert.throws(()=>compile('@a[5];>dot_i16(a,a,0,1,2,3)'),T.TrashError)
}
(async()=>{
 await dot();
 const budget=[1,4,6,19,50,79,130,50000];
 const starts=[-2147483648,-9,-1,0,1,3,4,16,28,31,32,33,64,2147483647].map(i=>[i,rand()]);
 for(const n of [4,7,16,32])for(const body of [
  'b[i]=4*a[i]-a[i-1]-a[i+1];i++',
  'b[i+1]=a[i]*v+3;i++',
  'a[i]=a[i-1]+1;i++',
  'a[i]=a[i]*v;i++',
  'v=band(a[i],15);b[v]=b[v]+1;i++',
  'v=band(a[i],15);b[b[v]]=i;i++',
  'b[i]=a[i];i++;i++',
  'b[i]=a[i]*a[i-2];i--'
 ])await compare('@a[64];@b[64];$test(i,v){~'+n+'{'+body+'}^i}',starts,budget);
 const inputs=Array.from({length:60},()=>[rand(),rand()&31]);
 inputs.push([0,0],[-2147483648,-1],[-8,0],[1,1]);
 const lookup='@pad[3];@lut[17];@out[12];'+
  '$pick(z,bg){?z{^lut[1+band(z,15)]}^bg}'+
  '$wrap(x){?x<0{^lut[band(x,7)]}?x>9{^shl(x,3)}^bxor(x,19)}';
 for(const body of [
  '@i=0;~12{out[i]=pick(wrap(x+i),pick(y,i));i++}^i',
  'out[0]=pick(x,y);?pick(y,x){out[1]=wrap(x)}^pick(out[0],out[1])',
  'out[band(x,7)]=pick(y,x);^pick(lut[y],x)',
  '@i=0;~12{?x&&pick(i,y){out[i]=pick(x,i)}i++}^out[3]'
 ])await compare(lookup+'$test(x,y){'+body+'}',inputs,[1,2,3,4,5,6,7,8,10,14,16,20,42,100,130,150,170,500]);
 // An invalid read in a skipped branch must never be speculated.
 await compare('@a[8];$pick(x,b){?x{^a[1+band(b,7)]}^b}$test(x,y){^pick(x,y)}',
  [[0,7],[1,7],[1,6],[0,-1],[1,-1]],[1,2,3,4,5,10,50000]);
 for(const src of [
  '$test(x,y){@t=0;&y!=0{t=x%y;x=y;y=t}^x}',
  '$test(x,y){&y{y=0;x=x%y}^x}',
  '$test(x,y){&y{x+=y;y--}^x}',
  '$test(x,y){&y{x+=y}^x}',
  '$test(x,y){?x<0{^1}?x>y{^-1}^x}',
  '$f(x){?x<0{^-x}^x}$g(x,y){^x>=0&&x<y}$test(x,y){^g(f(x),f(y))}',
  '@a[1];$inc(x){a[0]=a[0]+1;^x}$id(x){^x+x}$test(x,y){^id(inc(x))+id(inc(y))}',
  '$test(x,y){?y==0{^x}^other(x+1,y-1)}$other(x,y){^test(x,y)}'
 ])await compare(src,inputs,[1,2,3,5,10,50,500]);
 console.log('PASS',checks,'packed dots, independent offsets, SIMD, aliasing, traps, partial effects, recursion and fuel')
})().catch(e=>{console.error(e);process.exitCode=1});
