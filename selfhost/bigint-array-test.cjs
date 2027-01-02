'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {makeCompiler,sha}=require('./bootstrap.cjs'),T=require('../compiler.js');
(async()=>{
 const seed=Buffer.from(fs.readFileSync(path.join(__dirname,'compiler.wasm.b64'),'utf8'),'base64'),compile=await makeCompiler(seed);
 const source='@a[8]:big;@b[5]:big;@calls=0;@plain[3];@fl[3]:f32;$save(i,x:big):big{a[i]=x;^a[i]};$fetch(i):big{^a[i]};$saveb(i,x:big):big{b[i]=x;^b[i]};$fetchb(i):big{^b[i]};$add(i,x:big):big{a[i]+=x;^a[i]};$count(){^calls};$index(i){calls+=1;^i};$rhs(i):big{calls+=100;a[i]=100n;^2n};$compound(i):big{a[index(i)]+=rhs(i);^a[i]};$putbad(i):big{a[index(i)]=rhs(0);^a[0]};$trap(i,x:big):big{a[i]+=x/0n;^a[i]};$normal(x){plain[1]=x;^plain[1]};$flo(x:f32):f32{fl[1]=x;^fl[1]};';
 const bytes=compile(source),imp=WebAssembly.Module.imports(new WebAssembly.Module(bytes)).map(x=>x.name);
 for(const k of ['big_literal','big_op','big_print','big_load','big_store','big_check'])assert(imp.includes(k),k);
 const rt=await T.createRuntime(bytes),js=await T.createRuntime(T.compile(source,{skipCompact:true}).bytes),second=await T.createRuntime(bytes);let checks=0;
 function check(fn,args,expected){for(const x of [rt,js])assert.equal(x.call(fn,...args).value,expected,fn);checks++}
 const max=(1n<<4096n)-1n;
 for(let i=0;i<8;i++)check('fetch',[i],'0');
 for(let i=0;i<5;i++)check('fetchb',[i],'0');
 for(let i=0;i<5;i++){check('save',[i,String(max)],String(max));check('saveb',[i,-max],String(-max));}
 for(let i=0;i<5;i++){check('fetch',[i],String(max));check('fetchb',[i],String(-max));}
 for(let i=0;i<128;i++){let x=BigInt(i+1)*123456789012345678901234567890n,idx=i%8;check('save',[idx,String(-x)],String(-x));check('add',[idx,x+1n],'1');check('fetch',[idx],'1');}
 check('save',[2,'37'],'37');check('count',[],0);check('compound',[2],'39');check('count',[],101);
 for(const x of [rt,js])assert.throws(()=>x.call('putbad',8),/индекс массива/);
 check('count',[],102);check('fetch',[2],'39');
 for(const x of [rt,js]){assert.throws(()=>x.call('fetch',-1),/индекс массива/);assert.throws(()=>x.call('trap',2,'1'),/Деление BigInt на ноль/);}
 check('fetch',[2],'39');check('normal',[42],42);check('flo',[1.25],1.25);
 assert.equal(second.call('fetch',2).value,'0');assert.equal(second.call('fetchb',0).value,'0');
 for(const bad of ['@a[38760]:big','@a[4]:big;a[0]=1','@a[4]:big;a[0]++','@a[4]:big;zero(a,4)','@a[4]:big;clear(a,0,4)','@a[4]:big;copy(a,0,0,1)','@a[4]:big;>wread(a,0,0,255)','@a[4]:big;>a[1n]'])assert.throws(()=>compile(bad),undefined,bad);
 console.log('PASS',checks,'selfhost persistent array operations, canonical signed 4096-bit, isolation, bounds-before-RHS, old value snapshot, no partial updates:',sha(seed));
})().catch(e=>{console.error(e);process.exitCode=1});
