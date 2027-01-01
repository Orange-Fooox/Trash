'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Project}=require('../../project.cjs'),T=require('../../compiler');
const p=new Project(),demo=path.join(__dirname,'demo/project.json');
assert.equal(p.load(demo).built.length,2);
assert.equal(p.load(demo).reused,2);
const old=p.runtime(),score=p.bytes('game');
assert.equal(old.call(undefined,8).value,140);
assert.deepEqual(p.edit('math.bonus','n*5','n*6').built,['math']);
assert.deepEqual(p.bytes('game'),score);
assert.equal(old.call(undefined,8).value,140);
assert.equal(p.runtime().call(undefined,8).value,148);
assert.equal(p.get('math.bonus'),'$bonus(n){^n*6}');
assert.throws(()=>p.edit('math.bonus','n*6','missing(1)'),/math/);
assert.throws(()=>p.edit('math.bonus','(n)','(n,m)'),/game/);
assert.throws(()=>p.edit('math.bonus','n','m'),/exactly/);
assert.equal(p.runtime().call(undefined,8).value,148);
assert.throws(()=>p.runtime().call(undefined,2.2),/arguments/);
assert.throws(()=>p.runtime(3).call(undefined,1),/Step limit/);
assert.equal(p.runtime(4).call(undefined,1).steps,4);
const spec={entry:'a.go',modules:{a:{use:{scale:'b.rate',callc:'c.cnt'}},b:{use:{next:'c.cnt'}},c:{}}};
const sources=new Map([['a','$go(x:f64):f64{>callc();^scale(x)+0.5}'],
 ['b','$rate(x:f64):f64{>"мир";^x*f64(next())}'],['c','@a[1];$cnt(){a[0]=a[0]+1;^a[0]}']]);
assert.equal(p.build(spec,sources).modules,3);
const r=p.runtime();
assert.deepEqual(r.call('a.go',2).output,['1','мир']);
assert.equal(r.call('a.go',2).value,8.5);
assert.equal(p.runtime().call('a.go',2).value,4.5);
assert.deepEqual(p.edit('c.cnt','a[0]+1','a[0]+2').built,['c']);
assert.equal(p.runtime().call('a.go',2).value,8.5);
const rebuild=new Project();sources.set('c',p.get('c.cnt').replace('$cnt','@a[1];$cnt'));
rebuild.build(spec,sources);
for(const mod of ['a','b','c'])assert.deepEqual(p.bytes(mod),rebuild.bytes(mod));
assert.throws(()=>p.edit('b.rate','x:f64','x'),/Несовпадение типов/);
assert.throws(()=>p.edit('a.go','scale(x)','scale(1)'),/Несовпадение типов/);
assert.throws(()=>p.edit('b.rate','rate','other'),/Unknown import/);
const cycle=structuredClone(spec);cycle.modules.c.use={back:'a.go'};
assert.throws(()=>p.build(cycle,sources),/cycle/);
for(const bad of ['rate','dot_i32','return','x + y','run','memory','__fuel','shl']){
 assert.throws(()=>T.compile('$rate(){^1}',{project:true,links:[{name:bad,params:[],result:'i32'}]}),/импорт/)
}
const many=Array.from({length:130},(_,i)=>({name:'a'+i,params:['i32'],result:'i32'}));
assert(WebAssembly.validate(T.verifyPack('$f(n){^a129(n)}',{project:true,links:many}).bytes));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-proj-test-'));
try{
 fs.mkdirSync(path.join(dir,'src'));fs.writeFileSync(path.join(dir,'other.trash'),'$g(){^0}');
 fs.symlinkSync(path.join(dir,'other.trash'),path.join(dir,'src','escape.trash'));
 for(const name of ['../other.trash','escape.trash']){
  const file=path.join(dir,'src/test.json');
  fs.writeFileSync(file,JSON.stringify({entry:'a.g',modules:{a:{file:name}}}));
  assert.throws(()=>p.load(file),/Invalid module/)
 }
}finally{fs.rmSync(dir,{recursive:true,force:true})}
assert.equal(p.runtime().call('a.go',2).value,8.5);
console.log('PASS project links, f64, shared budget, import validation, snapshots, scoped edits, invalidation, clean rebuild and path checks');
