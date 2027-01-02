'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {makeCompiler,run,sha}=require('./bootstrap.cjs');
const T=require('../compiler.js');
(async()=>{
 const seed=Buffer.from(fs.readFileSync(path.join(__dirname,'compiler.wasm.b64'),'utf8'),'base64'),compile=await makeCompiler(seed);
 let checks=0;
 async function check(src,expected){
  const wasm=compile(src),imports=WebAssembly.Module.imports(new WebAssembly.Module(wasm)).map(x=>x.name);
  assert(imports.includes('big_literal')&&imports.includes('big_op')&&imports.includes('big_print'));
  assert.deepEqual((await run(wasm)).output,expected,src);
  assert.deepEqual((await T.run(T.compile(src,{skipCompact:true}).bytes)).output,expected,src);
  checks++;
 }
 const max=(1n<<4096n)-1n;
 await check('>'+max+'n;>-'+max+'n;>'+max+'n/'+max+'n',[String(max),String(-max),'1']);
 await check('>'+('0'.repeat(1233))+'1n',['1']);
 for(const v of [0n,1n,2n, -5n, 123456789012345678901234567890n, -(1n<<2048n)]){
  for(const w of [1n,-1n,3n,1n<<502n]){
   const a='('+v+'n)', b='('+w+'n)';
   await check('>'+a+'+'+b+';>'+a+'-'+b+';>'+a+'*'+b+';>'+a+'/'+b+';>'+a+'%'+b+';>'+a+'=='+b+';>'+a+'!='+b+';>'+a+'<'+b+';>'+a+'>'+b+';>'+a+'<='+b+';>'+a+'>='+b,[v+w,v-w,v*w,v/w,v%w,+(v===w),+(v!==w),+(v<w),+(v>w),+(v<=w),+(v>=w)].map(String));
  }
 }
 for(let i=1;i<=128;i++){
  const a=(BigInt(i)*1234567891234567891234567891n)<<(BigInt(i%61)), b=BigInt(i*2+1);
  await check('@a:big='+a+'n;@b:big='+b+'n;a+=b;a*=b;a-=b;a/=b;a%=b;>a;>-(b+3n*4n);>1.5;>0.25f32;>23',[(a+b-1n)%b+'' ,String(-(b+12n)),'1.5','0.25','23']);
 }
 await check('$f(x){@a:big=3n;a*=4n;>a;^x};>f(7)',['12','7']);
 await check('@a:big=3n;?a==3n{>a};~3{a+=1n};>a;>0&&1n/0n==2n;>1||1n/0n==2n',['3','6','0','1']);
 for(const bad of ['>'+String(max+1n)+'n','>'+('0'.repeat(1234))+'1n','>1n+2','>1n+2.5','@x:big=1n;x++','@a[4]:big','$f(x:big){^1}','$f():big{^1n}','@a:big=3n;$f(){>a;^0}','@x:big=1n;>x&&1']){
  assert.throws(()=>compile(bad),undefined,bad);
 }
 for(const s of ['>1n/0n','>1n%0n','>'+max+'n+1n'])await assert.rejects(()=>run(compile(s)));
 // Non-BigInt exports never expose arena handles.
 assert(!WebAssembly.Module.imports(new WebAssembly.Module(compile('>3;>1.0'))).some(x=>x.name.startsWith('big_')));
 console.log('PASS',checks,'direct selfhost programs; all BigInt operations, 4096-bit boundaries, mixed independent f32/f64 and i32, control, local scope, ABI guards:',sha(seed));
})().catch(e=>{console.error(e);process.exitCode=1});
