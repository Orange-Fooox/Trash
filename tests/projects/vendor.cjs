'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {Project}=require('../../project.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-vendor-'));
try{
 fs.cpSync(path.resolve(__dirname,'../../examples/vendor'),dir,{recursive:true});
 const file=path.join(dir,'project.json'),pkg=path.join(dir,'vendor/math-kit/1.0.0'),meta=path.join(pkg,'trash.json');
 const src=path.join(pkg,'scale.trash'),out=path.join(dir,'build');
 const project=new Project(),run=()=>project.runtime().call(undefined,8).value;
 assert.equal(project.load(file).modules,3);assert.equal(run(),140);
 assert.equal(project.load(file).reused,3);
 assert.equal(Project.emit(file,out).built.length,3);assert.equal(Project.emit(file,out).reused,3);
 const original=fs.readFileSync(src,'utf8');
 const probe={calls:[{fn:'app.score',args:[8]}]};
 const app=path.join(dir,'app.trash');
 const body=fs.readFileSync(app,'utf8');
 assert.equal(Project.apply(file,{op:'patch',edits:[{fn:'app.score',from:'reward(n)+100',to:'100+reward(n)'}],probe}).written,true);
 assert.match(fs.readFileSync(app,'utf8'),/100\+reward/);fs.writeFileSync(app,body);
 assert.throws(()=>Project.apply(file,{op:'patch',edits:[{fn:'math/scale.timesFive',from:'n*5',to:'5*n'}],probe}),/Vendor module is read-only/);
 assert.equal(fs.readFileSync(src,'utf8'),original);
 fs.writeFileSync(src,'$timesFive(n){^n*6}\n');
 assert.deepEqual(project.load(file).built,['math/scale']);assert.equal(run(),148);
 assert.deepEqual(Project.emit(file,out).built,['math/scale']);
 const m=JSON.parse(fs.readFileSync(file,'utf8')),p=JSON.parse(fs.readFileSync(meta,'utf8'));
 function rejectManifest(x,pattern){fs.writeFileSync(file,JSON.stringify(x));assert.throws(()=>project.load(file),pattern);assert.equal(run(),148);fs.writeFileSync(file,JSON.stringify(m))}
 function rejectPackage(x,pattern){fs.writeFileSync(meta,JSON.stringify(x));assert.throws(()=>project.load(file),pattern);assert.equal(run(),148);fs.writeFileSync(meta,JSON.stringify(p))}
 for(const v of ['^1.0.0','latest','../1.0.0','01.0.0','1.0.0-beta']) {
  const x=structuredClone(m);x.dependencies.math.version=v;rejectManifest(x,/exact version/)
 }
 const missing=structuredClone(m);missing.dependencies.math.version='9.0.0';rejectManifest(missing,/missing/);
 fs.writeFileSync(file,JSON.stringify(missing));
 const cli=require('node:child_process').spawnSync(process.execPath,[path.resolve(__dirname,'../../project.cjs'),file,'8'],{encoding:'utf8',timeout:10000});
 assert.equal(cli.status,1);assert.equal(JSON.parse(cli.stdout).code,'PACKAGE_MISSING');
 fs.writeFileSync(file,JSON.stringify(m));
 const external=structuredClone(m);external.dependencies.math.name='../escape';rejectManifest(external,/name and exact/);
 const collision=structuredClone(m);collision.modules['math/scale']={file:'app.trash'};rejectManifest(collision,/cannot contain/);
 const alias=structuredClone(m);alias.modules.leak={file:'vendor/math-kit/1.0.0/scale.trash'};rejectManifest(alias,/cannot alias/);
 const wrong=structuredClone(p);wrong.version='1.0.1';rejectPackage(wrong,/identity\/version mismatch/);
 const nested=structuredClone(p);nested.dependencies={foo:{name:'foo',version:'1.0.0'}};rejectPackage(nested,/nested dependencies/);
 const outside=structuredClone(p);outside.modules.scale.file='../../../app.trash';rejectPackage(outside,/Invalid package path/);
 const pkgImport=structuredClone(p);pkgImport.modules.points.use={mul:'app.score'};rejectPackage(pkgImport,/only its own package/);
 const cycle=structuredClone(p);cycle.modules.scale.use={rec:'points.bonus'};rejectPackage(cycle,/Dependency cycle/);
 // Two versions of the same library under distinct aliases are isolated.
 const second=path.join(dir,'vendor/math-kit/2.0.0');fs.cpSync(pkg,second,{recursive:true});
 const next=structuredClone(p);next.version='2.0.0';fs.writeFileSync(path.join(second,'trash.json'),JSON.stringify(next));
 fs.writeFileSync(path.join(second,'scale.trash'),'$timesFive(n){^n*7}');
 const two=structuredClone(m);two.dependencies.next={name:'math-kit',version:'2.0.0'};
 two.modules.app.use.second='next/points.bonus';
 fs.writeFileSync(file,JSON.stringify(two));fs.writeFileSync(path.join(dir,'app.trash'),'$score(n){^reward(n)+second(n)}');
 assert.equal(project.load(file).modules,5);assert.equal(run(),104);
 fs.writeFileSync(file,JSON.stringify(m));fs.writeFileSync(path.join(dir,'app.trash'),'$score(n){^reward(n)+100}');
 assert.equal(project.load(file).modules,3);assert.equal(run(),148);
 // Symlinked vendor sources are rejected even when the target is in the project.
 fs.unlinkSync(src);
 try{
  fs.symlinkSync(path.join(dir,'app.trash'),src);
  assert.throws(()=>project.load(file),/Invalid package path/);
  fs.unlinkSync(src)
 }catch(e){if(!['EPERM','EACCES','ENOSYS'].includes(e.code))throw e;console.log('SKIP symlink creation unavailable')}
 fs.writeFileSync(src,Buffer.alloc(160001,65));
 assert.throws(()=>project.load(file),/size limit/);assert.equal(run(),148);
 fs.writeFileSync(src,Buffer.from([0xff]));
 assert.throws(()=>project.load(file),/UTF-8/);assert.equal(run(),148);
 fs.writeFileSync(src,original);assert.equal(project.load(file).modules,3);assert.equal(run(),140);
 // Shared memory names are scoped to a vendor alias, including the same package at two aliases.
 const pooled=structuredClone(p);pooled.modules.scale.memory='same';pooled.modules.points.memory='same';
 fs.writeFileSync(meta,JSON.stringify(pooled));
 fs.writeFileSync(src,'@a[3];$timesFive(n){a[0]=n;^n}');
 fs.writeFileSync(path.join(pkg,'points.trash'),'@a[3];$bonus(n){mul(n);^a[0]}');
 const both=structuredClone(m);both.dependencies.other=structuredClone(both.dependencies.math);both.modules.app.memory='same';
 fs.writeFileSync(file,JSON.stringify(both));fs.writeFileSync(app,'@a[3];$score(n){^reward(n)}');
 project.load(file);const rt=project.runtime();assert.equal(rt.call(undefined,3).value,3);
 assert.equal(rt.slice('math/points.a',0,1)[0],3);assert.equal(rt.slice('other/points.a',0,1)[0],0);
 assert.equal(rt.slice('app.a',0,1)[0],0);
 console.log('PASS local packages, exact versions, isolation, disk cache, readonly vendor, invalid paths, formats, cycles and rollback')
}finally{fs.rmSync(dir,{recursive:true,force:true})}
