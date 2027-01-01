'use strict';
const assert=require('node:assert/strict'),T=require('../compiler'),crypto=require('node:crypto');
(async()=>{
 const src='@i[3];@a[8]:f32;@d[2]:f64;@g:f32=2.5f32;$add(x:f32,y:f32):f32{^x+y}$put(i,x:f32):f32{a[i]=x;a[i]+=1.0f32;^a[i]}$get(i):f32{^a[i]}$wipe(){^zero(a,8)}$copyrange(){^copy(a,1,0,2)}$range(){^clear(a,1,2)}$gget():f32{^g}$dget(x:f64):f64{d[1]=x;^d[1]}$sq(x:f32):f32{^sqrt_f32(x)}$conv(x:f64):f64{^to_f64(to_f32(x))}$n(x:f32){^trunc_i32_f32(x)}$wrap<T:number>(x:T):T{^x+x}$spec(x:f32):f32{^wrap<f32>(x)}';
 let r=T.verifyPack(src),rt=await T.createRuntime(r.bytes),call=(n,...a)=>rt.call(n,...a).value;
 assert.equal(r.ast.arrays.find(x=>x.name==='d').base,44);
 assert.equal(call('add',16777216,1),16777216);assert.equal(call('put',2,1.25),2.25);assert.equal(call('get',2),2.25);
 assert.equal(call('put',0,3),4);assert.equal(call('put',1,4),5);call('copyrange');assert.equal(call('get',1),4);assert.equal(call('get',2),5);call('range');assert.equal(call('get',1),0);assert.equal(call('get',2),0);
 assert.equal(call('gget'),2.5);assert.equal(call('sq',9),3);assert.equal(call('conv',Math.PI),Math.fround(Math.PI));assert.equal(call('n',3.99),3);assert.equal(call('spec',1.25),2.5);assert.equal(call('dget',Math.PI),Math.PI);
 for(const n of [-1,8,2147483647])assert.throws(()=>call('put',n,1));assert.equal(call('get',0),4);call('wipe');assert.equal(call('get',0),0);
 for(const v of ['@a[3]:f32;$f(){^sum_i32(a,0,3)}','@a[3]:f32;$f(){^wread(a,0,0,1)}','$f(x:f32):f32{^x+1.0}','$f(x:f32):f32{^x%1.0f32}','$f():f32{^1.0e90f32}'])assert.throws(()=>T.compile(v),v);
 for(const [old,sha] of [['@a[3];$f(i){a[i]=4;^a[i]}','0fbf4d9d399dc778c4197bb9e667bf80aa3c3f91eb7ef218d37b663d141b3d91'],['$f(x:f64):f64{^x*1.1}','9ce2d95d85006c8a2cdbf365cb9745843dd72cbc2c9dfd47ed155f1dd1722630'],['$f(x){^x*2}','4b27bd59929570c18e52899dbb0a2a9cef812ece8d39d26f13f2a0f399ba5b94']])assert.equal(crypto.createHash('sha256').update(T.compile(old).bytes).digest('hex'),sha);
 const mask=await T.createRuntime(T.compile('@a[8]:f32;$f(i,x:f32):f32{a[band(i,7)]=x;^a[clamp_i32(i,0,7)]}$g(i):f32{^a[i]}').bytes);
 for(let i=-1000;i<1000;i++){mask.call('f',i,i+.25);assert.equal(mask.call('g',i&7).value,i+.25)}
 assert.throws(()=>mask.call('g',8));
 console.log('PASS f32 precision, arrays, overlap copy, zero, clear, conversion, generic, traps, preserved old WASM');
})().catch(e=>{console.error(e);process.exitCode=1});
