'use strict';
const assert=require('assert/strict'),fs=require('fs'),path=require('path'),{makeCompiler,run}=require('./bootstrap.cjs');const T=require(process.env.TRASH_STAGE0||'../compiler.js');
const cases=[
 ['let score=0; repeat 10 {score=score+3;} if score==30 { print "OK" } else {print "NO"};print score',['OK','30']],
 ['пусть очки=0; повтори 10 {очки=очки+3;} если очки==30 {печать "OK"} иначе {печать "NO"};печать очки',['OK','30']],
 ['@a=2;@b=5;>a*b+7;>(a+b)*2',['17','14']],
 ['@x=0;~3{~4{x=x+1}} >x',['12']],
 ['@x=1;?x<0{>"bad"}:{?"0" {>1}}',null],
 ['@x=3;?x>5{>"a"}:{?x>=3{>"b"}:{>"c"}}',['b']],
 ['@x=10;~0{x=x+1} ~-5{x=x+1} >x',['10']],
 ['@x=4;@y=2;>x-(y-1);>-(x+y);>x/3;>x%3',['3','-6','1','1']],
 ['@x=2147483647;>x+1',['-2147483648']],
 ['//test\nпечать "Привет 👋"\nпечать "строка\\nдве"',['Привет 👋','строка\nдве']],
 ['@a=1;@b=2;@c=3;>a+(b+c);>(a+b)+c',['6','6']],
 ['@x=4;~x{x=x+1;} >x',['8']],
 ['@x=2;?x!=2{>0}:{>1};?x<=2{>2}',['1','2']],
 ['@x=5;>x==5;>x>7;>x<6',['1','0','1']],
 ['@x=1;set x=5;установи x=9;>x',['9']],
 ['@a=0;~2147483647{a=a+1;} >a',null],
 ['>1/0',null],['@x=1;@x=2',null],['>missing',null],['если 2 { печать 3',null],['@x=1;?1{@y=2}',null],['печать "незакрыто',null],['@x=1; @y=2147483648',null],['@x=2 >x',null],
 ['@x=2;>--x',['2']], ['@x=3;~2{?x>1{x=x-1}} >x',['1']]
];

(async()=>{const c=await makeCompiler(Buffer.from(fs.readFileSync(path.join(__dirname,'compiler.wasm.b64'),'utf8').trim(),'base64'));let n=0;for(const [s,expected] of cases){if(expected===null){await assert.rejects(async()=>run(c(s)),s)}else{const r=await run(c(s));assert.deepEqual(r.output,expected,s);assert.deepEqual(r,await run(T.compile(s).bytes),s)}n++}console.log('baseline fixed cases',n)})().catch(e=>{console.error(e.stack);process.exit(1)})
