'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {makeCompiler,run,sha}=require('./bootstrap.cjs'),T=require('../compiler.js');
(async()=>{
 const seed=Buffer.from(fs.readFileSync(path.join(__dirname,'compiler.wasm.b64'),'utf8'),'base64'),compile=await makeCompiler(seed);
 let checks=0;const max=(1n<<4096n)-1n;const cases=[0n,1n,-1n,255n,256n,-256n,max,-max,9007199254740993123456789n,-(1n<<2048n)];
 for(let i=0;i<120;i++){let x=BigInt(i+1)*123456789012345678901234567891n<<BigInt((i*37)%3600);cases.push(i%2?-x:x)}
 for(const x of cases){
  const s='@v:big='+x+'n;$fetch():big{^v};$change(x:big):big{v=x;^v};$add(x:big):big{v+=x;^v};$shadow(v:big):big{^v+1n};';
  const wasm=compile(s),rt=await T.createRuntime(wasm),js=await T.createRuntime(T.compile(s,{skipCompact:true}).bytes),fresh=await T.createRuntime(wasm);
  for(const instance of [rt,js]){
   assert.equal(instance.call('fetch').value,String(x));assert.equal(instance.call('shadow','42').value,'43');assert.equal(instance.call('fetch').value,String(x));
   assert.equal(instance.call('change','17').value,'17');assert.equal(instance.call('add','-24').value,'-7');assert.equal(instance.call('fetch').value,'-7');
  }
  assert.equal(fresh.call('fetch').value,String(x));checks++;
  const mem=new DataView(fresh.exports.memory.buffer);
  if(x===0n)assert.equal(mem.getInt32(0,true),0);
  else{
   const mag=x<0n?-x:x, len=Math.ceil(mag.toString(2).length/8);
   assert.equal(mem.getInt32(0,true),x<0n?-len:len);
   let v=0n;for(let i=len-1;i>=0;i--)v=(v<<8n)|BigInt(mem.getUint8(4+i));
   assert.equal(v,mag);for(let i=len;i<512;i++)assert.equal(mem.getUint8(4+i),0);
  }
 }
 const mixed='@a[3];@b[2]:big;@cnt=12;@v:big=9007199254740993n;@fp:f32=1.5f32;@w:big=-9n;$rhs():big{cnt+=1;v=100n;^2n};$step():big{v+=rhs();^v};$read():big{^v};$readw():big{^w};$norm(){^cnt};$float():f32{^fp};$put(i,x:big):big{b[i]=x;^b[i]};$trap():big{v/=0n;^v};';
 const rt=await T.createRuntime(compile(mixed)),js=await T.createRuntime(T.compile(mixed,{skipCompact:true}).bytes);
 for(const inst of [rt,js]){
  assert.equal(inst.call('step').value,'9007199254740995');assert.equal(inst.call('norm').value,13);assert.equal(inst.call('float').value,1.5);assert.equal(inst.call('readw').value,'-9');
  assert.equal(inst.call('put',1,String(max)).value,String(max));
  assert.throws(()=>inst.call('trap'));assert.equal(inst.call('read').value,'9007199254740995');
 }
 assert.deepEqual((await run(compile('@v:big=3n+4n;>v'))).output,['7']);
 for(const bad of ['@v:big=2n+3n;$f():big{^v}', '@v:big=1n;$f(){v++;^0}', '@v:big=1n;$f(){v=2;^0}','@v:big=1n;@v[2]:big;$f():big{^v}'])assert.throws(()=>compile(bad),undefined,bad);
 console.log('PASS',checks,'exact initializers, canonical static cells, shadowing, per-instance persistence, mixed globals, compound side-effect order and trap:',sha(seed));
})().catch(e=>{console.error(e);process.exitCode=1});
