'use strict';
const T=require('../compiler'),assert=require('node:assert/strict');
(async()=>{
 const s='$twice<T:number>(x:T):T{^x+x}>twice<i32>(8);>trunc_i32(twice<f64>(3.5))';
 assert.deepEqual((await T.run(T.verifyPack(s).bytes)).output,['16','7']);
 assert.throws(()=>T.compile('$inc<T:integer>(x:T):T{^x+1}>inc<f64>(1.0)'),/ограничение/);
 const r='@derive(eq) struct XY{x:i32,y:f64}$f(n){@a:XY=XY(n,0.5);@b:XY=XY(1,0.5);^eq(a,b)}>f(1);>f(3)';
 assert.deepEqual((await T.run(T.verifyPack(r).bytes)).output,['1','0']);
 const code='@a[3];$read(i){^a[i]/i}$use(i) needs(read) fails(bounds,division,fuel){^read(i)}';
 assert.deepEqual(T.parse(code).functions[1].effects,{needs:['read'],fails:['bounds','division','fuel']});
 for(const bad of [code.replace('needs(read)','needs()'),code.replace('division,',''),'$f() needs(){>1;^1}'])assert.throws(()=>T.compile(bad),e=>e.details?.code==='EFFECT');
 console.log('PASS numeric specialization, derived equality, transitive effects')
})().catch(e=>{console.error(e);process.exitCode=1})
