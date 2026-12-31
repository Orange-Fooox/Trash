process.chdir(__dirname);
const assert=require('node:assert/strict');const T=require('../compiler.js'),{request}=require('../trash-cli.cjs');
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
(async()=>{
 let pass=0,packed=0,ru=T.verifyPack(cases[1][0]),en=T.verifyPack(cases[0][0]);assert(T.same(ru.bytes,en.bytes));const zh=T.verifyPack('变量 分数=0; 重复 10 {分数=分数+3;} 如果 分数==30 {输出 "OK"} 否则 {输出 "NO"};输出 分数');assert(T.same(zh.bytes,en.bytes));assert.deepEqual((await T.run(zh.bytes)).output,['OK','30']);
 for(const [source,expected] of cases){
  if(expected===null){await assert.rejects(async()=>{const r=T.verifyPack(source);await T.run(r.bytes)});pass++;continue}
  const r=T.verifyPack(source);assert(WebAssembly.validate(r.bytes));assert(T.same(r.bytes,T.compile(r.compact).bytes));const actual=await T.run(r.bytes);assert.deepEqual(actual.output,expected,source);pass++;packed++;
 }
 for(let i=1;i<=200;i++){const src='@a='+i+';@b='+((i*7)%31)+';@x=0;~'+(i%11)+'{x=x+a*b;} >x';const r=T.verifyPack(src);const x=await T.run(r.bytes);assert.equal(x.output[0],String((i%11)*i*((i*7)%31)))}
 const json=await request({action:'compile',source:'>42'});assert(WebAssembly.validate(Buffer.from(json.wasmBase64,'base64')));
 const result=await request({action:'run',source:'>42'});assert.deepEqual(result.output,['42']);
 console.log(JSON.stringify({fixedCases:pass,successfulPacks:packed,randomized:200,trilingualByteIdentical:true,api:'pass',wasmBinary:true}));
})().catch(e=>{console.error(e);process.exit(1)});
