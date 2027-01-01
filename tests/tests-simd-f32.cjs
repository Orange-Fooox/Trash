'use strict';const assert=require('node:assert/strict'),T=require('../compiler');const F=Math.fround;
(async()=>{
const s='@a[28]:f32;@p[16];$mask(i,x:f32,y:f32,z:f32){^mask4_f32(a,i,8,24,x,y,z)}$pref(i,n){^prefix_i32(p,i,n)}$lim(x:f32,lo:f32,hi:f32):f32{^clamp_f32(x,lo,hi)}$norm(x:f32,y:f32,z:f32,e:f32):f32{^norm3_f32(x,y,z,e)}$sel(x:f32,y:f32,c):f32{^select_f32(x,y,c)}$ct(n){^ctz_i32(n)}';
let r=T.verifyPack(s),rt=await T.createRuntime(r.bytes),ea=rt.exports.memory.buffer,A=new Float32Array(ea,r.ast.arrays[0].base,28),P=new Int32Array(ea,r.ast.arrays[1].base,16),call=(n,...a)=>rt.call(n,...a).value;
let rng=1234;const random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return F((rng/4294967296)*12-6)};
for(let k=0;k<1000;k++){for(let j=0;j<24;j++)A[j]=random();if(k%20===0)A[k%24]=NaN;const i=k%5,x=random(),y=random(),z=random();let mask=0;for(let lane=0;lane<4;lane++){let a=F(A[i+lane]-x),b=F(A[8+i+lane]-y),c=F(A[16+i+lane]-z),d=F(F(F(a*a)+F(b*b))+F(c*c));if(!(d>=16||d<F(.000001)))mask|=1<<lane;assert.equal(Number.isNaN(d)?true:Object.is(d,d),true)}assert.equal(call('mask',i,x,y,z),mask);for(let lane=0;lane<4;lane++){let a=F(A[i+lane]-x),b=F(A[8+i+lane]-y),c=F(A[16+i+lane]-z),d=F(F(F(a*a)+F(b*b))+F(c*c));assert.ok(Object.is(A[24+lane],d)||Number.isNaN(A[24+lane])&&Number.isNaN(d));}}
for(let i of [-1,5,2147483647])assert.throws(()=>call('mask',i,0,0,0));
for(let k=0;k<200;k++){for(let j=0;j<16;j++)P[j]=(rng=(Math.imul(rng,1664525)+1013904223)>>>0)|0;let old=Array.from(P),i=k%8,n=k%9,sum=0;for(let j=i;j<i+n;j++){sum=(sum+old[j])|0;old[j]=sum}assert.equal(call('pref',i,n),sum);assert.deepEqual(Array.from(P),old)}
const before=Array.from(P);for(const v of [[-1,1],[15,2],[0,-1]]){assert.throws(()=>call('pref',...v));assert.deepEqual(Array.from(P),before)}
for(const x of [-0,0,-2,2,NaN,Infinity,-Infinity])for(const lo of [-0,0,1])for(const hi of [-1,0,1])assert.ok(Object.is(call('lim',x,lo,hi),x<lo?lo:x>hi?hi:x));
for(let k=0;k<1000;k++){const x=random(),y=random(),z=random(),e=F(.000001),v=F(Math.sqrt(F(F(F(F(x*x)+F(y*y))+F(z*z))+e)));assert.equal(call('norm',x,y,z,e),v)}
assert.ok(Object.is(call('sel',-0,0,1),-0));assert.equal(call('ct',0),32);assert.equal(call('ct',8),3);
const limited=await T.createRuntime(T.compile('@p[64];$f(){^prefix_i32(p,0,64)}').bytes,{maxSteps:12});const view=new Int32Array(limited.exports.memory.buffer,0,64);view.fill(3);assert.throws(()=>limited.call('f'));assert.ok(view.every(x=>x===3));
console.log('PASS SIMD four distances, exact masks, prefix range and overflow, signed zero, NaN, fuel');})().catch(e=>{console.error(e);process.exitCode=1});
