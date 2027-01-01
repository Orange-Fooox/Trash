'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),T=require('../compiler'),{makeCompiler,run}=require('../selfhost/bootstrap.cjs');
(async()=>{
const self=await makeCompiler(Buffer.from(fs.readFileSync(path.join(__dirname,'../selfhost/compiler.wasm.b64'),'utf8'),'base64'));
const cases=[
 ['>1.5;>42f32;>42f64;>2147483648f64;>-0f64;>1e300',['1.5','42','42','2147483648','-0','1e+300']],
 ['>1e-300;>4.9406564584124654e-324;>.5f64;>1.f32',['1e-300','5e-324','0.5','1']],
 ['>1.0/0.0;>0.0/0.0;>-1.0/0.0',['Infinity','NaN','-Infinity']],
 ['$f(a:f64):f64{>a;^a+2f64};>f(7f64)',['7','9']],
 ['@a[2]:f32;a[0]=4f32;>a[0];>"ok"',['4','ok']],
 ['@i=0;~3{>2.5;i++};>i',['2.5','2.5','2.5','3']],
 ['>2147483647;>-2147483648;>0x2A',['2147483647','-2147483648','42']],
 ['print 2.5;печать 3.5;输出 4.5',['2.5','3.5','4.5']],
 ['>9007199254740991f64;>9007199254740993f64',['9007199254740991','9007199254740992']]
];
for(const [src,expected] of cases){const compiled=T.verifyPack(src);assert.deepEqual((await T.run(compiled.bytes)).output,expected,src);assert.deepEqual((await run(self(src))).output,expected,src);assert.deepEqual((await T.run(T.compile(src,{autoFuel:true}).bytes)).output,expected,src);}
for(const s of ['>2147483648','>1e999','>1e90f32','>42f32x','>42f64x','>1.25f64x','@x:i32=1.5','>1.0+1']){assert.throws(()=>T.compile(s),s);assert.throws(()=>self(s),s)}
for(const s of ['>1','$f():f64{^42f64}','$f():f32{^42f32}'])for(const b of [T.compile(s).bytes,self(s)])assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(b)).map(x=>x.name),['number','text']);
const {Project}=require('../project.cjs'),p=new Project();p.build({entry:'b.main',modules:{a:{file:'a.trash'},b:{file:'b.trash',use:{emit:'a.emit'}}}},new Map([['a','$emit(x:f64):f64{>x;^x}'],['b','$main():f64{>emit(123f64);^2f64}']]));assert.deepEqual(p.runtime().call().output,['123','123']);
const {request}=require('../trash-cli.cjs');assert.deepEqual((await request({action:'run',source:'>1.5;>42f32;>2147483648f64'})).output,['1.5','42','2147483648']);
// A compiler instance may compile a float-output program followed by a legacy integer-only one.
assert.deepEqual((await run(self('>17'))).output,['17']);
console.log('PASS numeric spellings, decimal output, linked modules, old import ABI, limits and self-host parity');
})().catch(e=>{console.error(e);process.exit(1)});
