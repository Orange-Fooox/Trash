'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {Project}=require('../../project.cjs');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'trash-emit-'));
try{
 const out=path.join(temp,'artifacts'),index=path.join(out,'trash-build.json');
 fs.cpSync(path.join(__dirname,'demo'),temp,{recursive:true});
 const manifest=path.join(temp,'project.json'),math=path.join(temp,'math.trash');
 const build=()=>Project.emit(manifest,out);
 const file=name=>path.join(out,new Map(JSON.parse(fs.readFileSync(index)).data.entries).get(name).wasm+'.wasm');
 const check=()=>{
  const clean=new Project();clean.load(manifest);
  for(const name of ['math','game'])assert.deepEqual(new Uint8Array(fs.readFileSync(file(name))),clean.bytes(name))
 };
 assert.equal(build().built.length,2);assert.equal(build().reused,2);check();
 const first=fs.readFileSync(index),oldMath=file('math');
 fs.writeFileSync(math,'$bonus(n){^n*7}');
 assert.deepEqual(build().built,['math']);assert.notEqual(file('math'),oldMath);check();
 const prev=fs.readFileSync(index);
 assert.notDeepEqual(first,prev);
 fs.writeFileSync(math,'$bonus(n,m){^n*m}');
 assert.throws(build,/game/);
 assert.deepEqual(fs.readFileSync(index),prev);
 fs.writeFileSync(path.join(temp,'game.trash'),'$score(n){^reward(n,3)}');
 assert.equal(build().built.length,2);check();
 fs.writeFileSync(file('math'),Buffer.alloc(8,0));
 assert.deepEqual(build().built,['math']);check();
 fs.unlinkSync(file('game'));
 assert.deepEqual(build().built,['game']);check();
 fs.writeFileSync(index,'{truncated');
 assert.equal(build().built.length,2);check();
 const tampered=JSON.parse(fs.readFileSync(index));
 tampered.data.entries[0][1].wasm='00'.repeat(32);
 fs.writeFileSync(index,JSON.stringify(tampered));
 assert.equal(build().built.length,2);check();
 console.log('PASS persistent artifacts, unchanged, body edit, invalid ABI rollback, missing/corrupted files and clean rebuild')
}finally{fs.rmSync(temp,{recursive:true,force:true})}
