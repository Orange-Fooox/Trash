'use strict';
const T=require('../compiler'),assert=require('node:assert/strict');
(async()=>{
 const programs=[
 ["@g=5;$f(){^g}>f()",["5"]],
 ["@vals[3]:f64;vals[1]=3.25;vals[1]*=2.0;>trunc_i32(vals[1])",["6"]],
 ["@s:str=\"Ёж\";>s;>len_str(s);>s==\"Ёж\"",["Ёж","4","1"]],
 ["@i=0;~5{i++;?i==2{continue}?i==4{break}>i}",["1","3"]],
 ["struct Point{x:i32,y:f64}$f(){@p:Point=Point(2,1.5);p.x++;^p.x+trunc_i32(p.y)}>f()",["4"]],
 ['$echo(s:str):str{^s}@x:str=echo("狐");>x;>x!="fox"',["狐","1"]],
 ['@i=0;@s=0;&i<6{i++;?i==2{continue}~4{?i>3{break}s++}} >s',["8"]],
 ['@g=5;$plus(){g+=2;^g}$local(g){^g}>plus();>local(1);>g',["7","1","7"]],
 ['@v[4]:f64;$r(i):f64{v[i]=0.25;v[i]+=v[i]*3.0;^v[i]}>trunc_i32(r(3))',["1"]]
 ];
 for(const [src,expected] of programs)for(const autoFuel of [false,true]){
  const b=T.verifyPack(src,{autoFuel}).bytes;
  assert.deepEqual((await T.run(b)).output,expected,src)
 }
 const r=await T.createRuntime(T.compile('@g=5;$f(){g++;^g}').bytes);
 assert.equal(r.call('f').value,6);assert.equal(r.call('f').value,7);
 for(const src of ['break','continue','@a[1]:f64;a[0]=2','@a[1]:f64;a[0]%=1.2','@s:str="a";s+=1','struct X{x:i32,x:i32}'])assert.throws(()=>T.compile(src),T.TrashError);
 await assert.rejects(T.run(T.compile('@a[1]:f64;a[1]=3.0').bytes),WebAssembly.RuntimeError);
 console.log('PASS typed arrays, scalar captures, records, strings, nested loop control')
})().catch(e=>{console.error(e);process.exitCode=1})
