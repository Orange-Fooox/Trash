'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {makeCompiler,run,sha}=require('./bootstrap.cjs'),T=require('../compiler.js');
(async()=>{
 const seed=Buffer.from(fs.readFileSync(path.join(__dirname,'compiler.wasm.b64'),'utf8'),'base64'),compile=await makeCompiler(seed);
 const source='$id(x:big):big{^x};$sum:сумма(x:big,y:big):big{^id(x)+id(y)};$neg(x:big):big{^0n-x};$compare(x:big,y:big){^x>=y};$ordinary(x){^x+1};$mixed(x:big,y:f32,z:f64):f64{>x;>y;^z};$число(x:big):big{^x*2n};$empty():big{^0n}';
 const wasm=compile(source),module=new WebAssembly.Module(wasm),meta=JSON.parse(Buffer.from(WebAssembly.Module.customSections(module,'trash.bigint.v1')[0]).toString());
 assert.deepEqual(meta,[
 {name:'id',params:['big'],returns:'big'},{name:'sum',params:['big','big'],returns:'big'},{name:'neg',params:['big'],returns:'big'},{name:'compare',params:['big','big'],returns:'i32'},{name:'mixed',params:['big','f32','f64'],returns:'f64'},{name:'число',params:['big'],returns:'big'},{name:'empty',params:[],returns:'big'}]);
 const rt=await T.createRuntime(wasm),js=await T.createRuntime(T.compile(source,{skipCompact:true}).bytes);
 let checks=0;
 function check(name,args,expected,output=[]){
  for(const instance of [rt,js]){
   const res=instance.call(name,...args);assert.equal(res.value,expected,name);assert.deepEqual(res.output,output);
   if(typeof expected==='string')assert.equal(res.valueType,'big');
  }checks++;
 }
 const max=(1n<<4096n)-1n;
 for(const x of [0n,1n,-1n,max,-max,9007199254740993123456789n,-(1n<<819n)]){check('id',[x.toString()],x.toString());check('id',[x],x.toString());check('neg',[x],(-x).toString());check('compare',[x,'1'],+(x>=1n));}
 for(let i=1;i<=180;i++){
  const a=BigInt(i)*12345678901234567890123456789n<<(BigInt(i)%71n),b=BigInt(-i)*44444444444444444444n;
  check('sum',[String(a),b],String(a+b));check('число',[a],String(a*2n));check('mixed',[String(a),1.25,2.125],2.125,[String(a),'1.25']);
 }
 check('empty',[],'0');check('ordinary',[6],7);
 assert.equal(rt.exports.id('99000000000000000000000000'),'99000000000000000000000000');
 for(const args of [[9007199254740992],['1e2'],['1.5'],[{}],[],['2','3'],[max+1n]]){
  assert.throws(()=>rt.call('id',...args));assert.throws(()=>rt.exports.id(...args));
 }
 // No literal in this module: imports + ABI still must exist.
 const ident=compile('$id(x:big):big{^x}');assert.deepEqual((await run(ident,'id',[String(max)])).value,String(max));
 assert.deepEqual((await run(compile('$sum:сумма(x:big,y:big):big{^x+y};>сумма(3n,4n)'))).output,['7']);
 for(const bad of ['$f(x:big):big{^1}','$f(x:big){^x}','$f(x:big,y:str):big{^x}','$f(x:big):big{^x};>f(7)','$f(x:big):big{^x};>f()'])assert.throws(()=>compile(bad),undefined,bad);
 assert.equal(WebAssembly.Module.customSections(new WebAssembly.Module(compile('>3n')),'trash.bigint.v1').length,0);
 assert.equal(WebAssembly.Module.customSections(new WebAssembly.Module(compile('$f(x){^x}')),'trash.bigint.v1').length,0);
 console.log('PASS',checks,'exact direct selfhost ABI calls, Unicode/alias, mixed float/i32, no raw handles or Number coercion:',sha(seed));
})().catch(e=>{console.error(e);process.exitCode=1});
