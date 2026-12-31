'use strict';
const T=require('../../compiler'),assert=require('node:assert/strict');
const source='@left[83];@right[69];@flag[1];'+
 '$sum(p,n){^sum_i32(left,p,n)}$dot(p,n){^dot_i32(left,right,p,n)}'+
 '$both(p,n){^dot_i32(left,left,p,n)+sum_i32(right,p,n)}'+
 '$inc(x){flag[0]=flag[0]+1;^x}$once(){^dot_i32(left,right,inc(0),inc(7))}'+
 '$mix(x:f64):f64{^x+f64(sum_i32(left,0,35))}'+
 '$nested(){^sum_i32(left,0,sum_i32(flag,0,1))}'+
 '$stop(){@i=0;~4{flag[0]=i;i++;sum_i32(left,0,32)}^i}'+
 '$recur(n){?n==0{^0}^1+recur(n-1)}$forever(){&1{}^1}';
let seed=0x77e461;
function random(){seed=(Math.imul(seed,1664525)+1013904223)|0;return seed}
function outcome(x,name,...args){
 try{return x.call(name,...args)}catch(e){return e.message}
}
async function numeric(){
 const data=Int32Array.from({length:152},random);
 function ref(p,n,dot=false,same=false){
  let s=0;for(let i=p;i<p+n;i++)s=s+(dot?Math.imul(data[i],data[i+(same?0:83)]):data[i])|0;
  return s
 }
 let checks=0;
 for(const autoFuel of [false,true])for(const noSIMD of [false,true]){
  const {ast,bytes}=T.verifyPack(source,{autoFuel,noSIMD});
  const packed=T.compact(ast,{arrays:true,functions:true,threshold:0,seed:11});
  assert.deepEqual(T.compile(packed,{autoFuel,noSIMD}).bytes,bytes);
  const x=await T.createRuntime(bytes),m=new Int32Array(x.exports.memory.buffer);
  m.set(data);
  for(let p=0;p<=69;p++)for(let n=0;n<=69-p;n++){
   assert.deepEqual(x.call('sum',p,n),{value:ref(p,n),steps:n+2,output:[]});
   assert.deepEqual(x.call('dot',p,n),{value:ref(p,n,true),steps:n+2,output:[]});
   assert.deepEqual(x.call('both',p,n),{value:ref(p,n,true,true)+ref(p+83,n)|0,steps:2*n+2,output:[]});
   checks+=3
  }
  for(const [p,n] of [[-1,1],[0,-1],[70,0],[69,1],[0,70],[2147483647,2],[2,2147483647]]){
   assert.throws(()=>x.call('dot',p,n),WebAssembly.RuntimeError)
  }
  assert.equal(x.call('sum',83,0).value,0);
  assert.throws(()=>x.call('sum',83,1),WebAssembly.RuntimeError);
  assert.equal(x.call('once').value,ref(0,7,true));
  assert.equal(m[152],2);
  assert.equal(x.call('nested').value,ref(0,2));
  assert.equal(x.call('mix',1.25).value,ref(0,35)+1.25);
  assert.deepEqual(m.slice(0,152),data);
  assert.equal(x.call('recur',8).value,8);
  for(const maxSteps of [1,2,4,33,34,37,64,79,125]){
   const low=await T.createRuntime(bytes,{maxSteps});
   const m=new Int32Array(low.exports.memory.buffer);
   m.set(data);
   if(maxSteps<34)assert.throws(()=>low.call('sum',0,32),/Лимит шагов/);
   else assert.equal(low.call('sum',0,32).steps,34);
   assert.throws(()=>low.call('recur',300),/Лимит шагов/);
   assert.throws(()=>low.call('forever'),/Лимит шагов/);
   assert.throws(()=>low.call('stop'),/Лимит шагов/);
   // Entry + i declaration + loop, then (iteration, store, i++, reduction, 32 items).
   assert.equal(m[152],maxSteps<5?0:Math.floor((maxSteps-5)/36));
   if(maxSteps>=2)assert.equal(low.call('sum',0,0).value,0)
  }
 }
 for(const bad of ['dot_i32(left,right,0)','dot_i32(left,right,1.0,1)','sum_i32(left,0,1.0)','dot_i32(left,absent,0,1)'])
  assert.throws(()=>T.compile(source+'>'+bad),T.TrashError);
 const mixed=Array.from({length:140},(_,i)=>'@v'+i+(i%2?':f64=0.0;':'=0;')).join('');
 T.verifyPack('@a[4];$mixed(){'+mixed+'^sum_i32(a,0,4)}');
 const scalar=T.verifyPack('$sum_i32(x){^x+1}>sum_i32(4)');
 assert.deepEqual((await T.run(scalar.bytes)).output,['5']);
 const forms=['array a[4];fn s(n){return sum_i32(a,0,n)}','массив a[4];функция s(n){верни sum_i32(a,0,n)}','数组 a[4];函数 s(n){返回 sum_i32(a,0,n)}'];
 for(const s of forms)assert.deepEqual(T.verifyPack(s).bytes,T.verifyPack(forms[0]).bytes);
 return checks
}
async function series(){
 let checks=0;
 for(const body of ['s+=x;x+=d','x+=d;s+=x','s-=x;x-=d','x-=d;s+=x','s+=x;x++','s+=x;x-=17',
  's+=d;x-=d','s+=x;x+=s','s+=x;x+=d;d++','x+=x','s+=x;x++;x--','x*=d;s+=x','s+=x/d','s+=x;d=s;d++']){
  const src='@out[3];$test(n,s,x,d){~n{'+body+'}out[0]=s;out[1]=x;out[2]=d;^s}';
  const normal=T.verifyPack(src,{autoFuel:true});
  const baseline=T.verifyPack(src,{noPureGroup:true,noSeries:true,noLocalFuel:true});
  for(const maxSteps of [3,21,50000]){
   const a=await T.createRuntime(normal.bytes,{maxSteps}),b=await T.createRuntime(baseline.bytes,{maxSteps});
   for(let j=0;j<70;j++){
    const n=[-1,0,1,2,3,32,10000,2147483647][j]??(random()&127);
    const args=[n,random(),random(),j===3?0:random()];
    assert.deepEqual(outcome(a,'test',...args),outcome(b,'test',...args),body);
    assert.deepEqual(new Int32Array(a.exports.memory.buffer,0,3),new Int32Array(b.exports.memory.buffer,0,3));
    checks++
   }
  }
 }
 // Indices of wrappers and globals may span multiple LEB128 bytes.
 const large=Array.from({length:224},(_,i)=>'$fn'+i+'(x){^x+'+i+'}').join('');
 for(const fuelMode of ['inline','call']){
  const w=await T.createRuntime(T.verifyPack(large,{autoFuel:true,fuelMode}).bytes);
  assert.equal(w.call('fn223',5).value,228);
  assert.equal(w.call('run').steps,1)
 }
 return checks
}
(async()=>console.log('PASS reduction checks',await numeric(),'series comparisons',await series()))()
 .catch(e=>{console.error(e);process.exitCode=1});
