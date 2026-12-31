const T=require('../../../compiler'),O=require('./compiler-0.3.0.js'),assert=require('assert/strict'),fs=require('fs');
(async()=>{
const programs=[
'>42','@x=0;~21{x=x+1}>x','@b[4];b[0]=14;b[3]=7;>b[0]+b[3]','@b[4];$f(i,v){b[i]=v;^b[i]}>f(2,19)','@a[8];$sum(n){@i=0;@s=0;&i<n{a[i]=i*2;s=s+a[i];i=i+1}^s}>sum(8)','$f(n){?n<=0{^1}^n*f(n-1)}>f(6)','>"привет"','@x=0;?1{x=x+5}:{x=x-1}>x','@a[8];@b[4];b[3]=5;a[b[3]]=7;>a[b[3]]'
];
let n=0;
for(const s of programs){const old=O.verifyPack(s),nu=T.verifyPack(s);let a=await O.run(old.bytes),b=await T.run(nu.bytes);assert.deepEqual(a,b,s);assert(!WebAssembly.Module.imports(new WebAssembly.Module(nu.bytes)).some(x=>x.name==='tick'));n++}
for(const source of ['@b[4];>b[4]','@b[4];>b[-1]','@b[4];b[9]=5','@b[4];$get(i){^b[i]}>get(4)','@a[3];@b[3];a[3]=8']){
 const a=O.verifyPack(source),b=T.verifyPack(source);await assert.rejects(()=>O.run(a.bytes));await assert.rejects(()=>T.run(b.bytes));n++;
}
for(const lim of [1,2,3,4,5,7,10,20,100]){
 const source='@x=0;~20{x=x+1}>x';
 const a=O.verifyPack(source),b=T.verifyPack(source);
 const exec=async (c,m)=>{try{return await c.run(m.bytes,{maxSteps:lim})}catch(e){return e.message}};
 assert.deepEqual(await exec(O,a),await exec(T,b));n++;
}
for(let opt of [{fuelMode:'call'},{fuelMode:'inline'}]){let r=await T.createRuntime(T.verifyPack('$f(){&1{}^0}',opt).bytes,{maxSteps:100});assert.throws(()=>r.call('f'),/Лимит шагов: 100/);n++}
for(let name of ['chess-noimport.wasm','chess-noimport-oz.wasm','chess-noimport-o3.wasm']){
 const bytes=fs.readFileSync(require('path').join(__dirname,name));assert(WebAssembly.validate(bytes));const m=new WebAssembly.Module(bytes);assert(!WebAssembly.Module.imports(m).some(x=>x.name==='tick'));assert(WebAssembly.Module.exports(m).some(x=>x.name==='__fuel'));const r=await T.createRuntime(bytes,{maxSteps:10});assert.throws(()=>r.call('reset'),/Лимит шагов/);n++
}
console.log('Meter parity, array isolation, bounds, legacy runtime and optimized limit:',n,'checks PASS')
})().catch(e=>{console.error(e);process.exit(1)})
