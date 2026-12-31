'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{performance}=require('node:perf_hooks'),{ProjectChecker}=require('./project-check.cjs');
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'trash-check-'));try{
 const total=3600,lines=1000,modules=[];
 const source=(i,changed=0)=>['$calculate(x){',...Array.from({length:lines-3},(_,j)=>'x=x+'+(j===123?i+changed:(j%13)+1)+';'),'^x','}'].join('\n')+'\n';
 for(let i=0;i<total;i++){const p='m'+i+'.trash';modules.push({path:p,deps:i===1?['m0.trash']:i===2?['m1.trash']:[]});fs.writeFileSync(path.join(root,p),source(i))}
 const p=await ProjectChecker.open(root,{modules});let init=p.initial();assert.equal(init.ok,true,JSON.stringify(init.errors.slice(0,3)));assert.equal(init.lines,3600000);console.log('INITIAL',JSON.stringify({lines:init.lines,modules:init.modules,bytes:init.sourceBytes,ms:init.ms}));
 const write=(i,x)=>fs.writeFileSync(path.join(root,'m'+i+'.trash'),x);
 let times=[];for(let i=0;i<60;i++){let m=3+i*59%3596;let edited=source(m,i+1);let start=performance.now();write(m,edited);const r=p.changed(['m'+m+'.trash']);assert(r.ok&&r.checked===1);times.push(performance.now()-start)}
 times.sort((a,b)=>a-b);
 write(0,source(0,9));const trans=p.changed(['m0.trash']);assert(trans.ok);assert.deepEqual(trans.results.map(x=>x.module),['m0.trash','m1.trash','m2.trash']);
 write(1,'$broken(x){ ^missing }');const invalid=p.changed(['m1.trash']);assert(!invalid.ok&&invalid.errors.some(e=>e.module==='m1.trash'));assert.equal(invalid.checked,2);
 write(1,source(1,5));const fixed=p.changed(['m1.trash']);assert(fixed.ok&&fixed.checked===2);
 assert.throws(()=>p.changed(['../bad.trash']));
 console.log('INCREMENTAL',JSON.stringify({samples:times.length,medianMs:times[30],p95Ms:times[56],maxMs:times[59],transitive3Ms:trans.ms,invalidRejected:true,fixed:true,projectLines:3600000}));
 }finally{fs.rmSync(root,{recursive:true,force:true})}})().catch(e=>{console.error(e);process.exit(1)})
