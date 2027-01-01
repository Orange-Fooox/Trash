'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const T=require('../compiler'),{makeCompiler,run}=require('./bootstrap.cjs');
(async()=>{
 const file=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
 const seed=Buffer.from(file('compiler.wasm.b64'),'base64');
 const compile=await makeCompiler(seed);
 const src=file('compiler.trash');
 assert(seed.equals(compile(src)),'Published compiler must reproduce itself');
 const cases=['>2+3','>true;>false','>0x10','>-2147483648','/* x */ >2','@a[2];a[0]=5;a[0]+=2;>a[0]','>clamp_i32(12,0,10)','>abs_i32(-3)','>min_i32(4,5)','>trunc_i32(.5*2.0)','>trunc_i32(1e2)','@a[2];a[1]=2;>sum_i32(a,0,2)','>2 - -1','?0{>1}else if 1{>2}','пусть счёт=1;печать счёт','变量 数=2;输出 数',"@g=5;$f(){^g}>f()","@vals[3]:f64;vals[1]=3.25;vals[1]*=2.0;>trunc_i32(vals[1])","@s:str=\"Ёж\";>s;>len_str(s);>s==\"Ёж\"","@i=0;~5{i++;?i==2{continue}?i==4{break}>i}","$echo(s:str):str{^s}@x:str=echo(\"狐\");>x;>x!=\"fox\"","@g=5;$f(){g+=4;^g}>f();>f()","@a[2];@b[2];a[0]=3;b[0]=8;>dot_i16(a,b,0,2);>dot_i32(a,b,0,0,2)","@a[2];$mut(){a[0]=14;^5}a[0]=7;a[0]+=mut();>a[0]"];
 for(const s of cases){
  const actual=await run(compile(s));
  const expected=await run(T.verifyPack(s).bytes);
  assert.deepEqual(actual,expected,s)
 }
 for(const bad of ['>0x80000000','>2147483648','/*','@a[3]:f64;a[1]=4','break','@x:str="a";>x+x'])assert.throws(()=>compile(bad),bad);
 const app=file('../examples/native/score.trash');
 for(const n of [-3,0,1,7,8,90])assert.deepEqual(await run(compile(app),'score',[n]),await run(T.compile(app).bytes,'score',[n]));
 console.log('PASS self-hosted compiler matches seed and JS on',cases.length,'programs and score')
})().catch(e=>{console.error(e);process.exitCode=1})
