'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync:exec}=require('node:child_process'),P=require('../src/bigint/portable.cjs'),T=require('../compiler');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-big-session-'));
(async()=>{
 const src='@a[3]:big;@total:big=9007199254740993n;@runs:i32=0;$f(i:i32,x:big):big{runs+=1;total+=x;?i<0{^total/0n}a[i]+=total;^a[i]}',p=P.lower(src,'f');
 const backend=[['js',await P.wasm(p)],['selfhost',await P.wasm(p,'selfhost')]];
 for(const fmt of process.platform==='win32'?['coff']:['elf','coff']){let d=path.join(dir,fmt);fs.mkdirSync(d);backend.push([fmt,P.native(p,d,fmt)])}
 const source=T.compile(src).bytes;let checks=0;
 for(const [name,b] of backend){
  let s=b.session(),ref=await T.createRuntime(source);let pairs=[[0,'1'],[0,'2'],[1,'-10'],[-1,'3'],[0,'0'],[2,'5'],[3,'7'],[1,'9'],[2,'-9007199254740993']];
  for(const args of pairs){let want,error;try{const r=ref.call('f',...args);want={value:r.value,valueType:r.valueType}}catch(e){error=e.details?.code;assert(['BIGINT_DIV_ZERO','BIGINT_BOUNDS'].includes(error))}
   try{let got=await s.call(args);assert(!error);assert.deepEqual(got,want,name)}catch(e){if(e.code==='ERR_ASSERTION')throw e;assert.equal(e.code,error,name)}checks++;
  }
  let independent=b.session();assert.deepEqual(await independent.call([0,'1']),await b.call([0,'1']));s.reset();assert.deepEqual(await s.call([0,'1']),await b.call([0,'1']));
  await assert.rejects(async()=>s.call([0,5]),e=>e.code==='BIGINT_ABI');assert.deepEqual(await s.call([0,'1']),{value:'18014398509481989',valueType:'big'});
 }
 const wasm=await P.wasm(p),sess=wasm.session();let first=sess.call([0,'1']);await assert.rejects(sess.call([0,'2']),e=>e.code==='BIGINT_PORTABLE_BUSY');await first;
 const file=path.join(dir,'sample.trash');fs.writeFileSync(file,src);const request=[{args:[0,'1']},{args:[0,'1']},{op:'reset'},{args:[0,'1']}].map(JSON.stringify).join('\n')+'\n';
 for(const name of ['js','selfhost','native']){const lines=exec(process.execPath,[path.join(__dirname,'../src/bigint/portable.cjs'),file,'f',name,'--stdio'],{input:request,encoding:'utf8'}).trim().split('\n').map(JSON.parse);assert.equal(lines[0].value,'9007199254740994');assert.equal(lines[1].value,'18014398509481989');assert.equal(lines[2].reset,true);assert.equal(lines[3].value,'9007199254740994')}
 const limit=P.lower('@total:big=0n;$f(n:i32,x:big):big{?n>0{&1{total+=x}}^total}','f'),ld=path.join(dir,'limit');fs.mkdirSync(ld);const limitBackends=[await P.wasm(limit),await P.wasm(limit,'selfhost'),P.native(limit,ld)];let partial;
 for(const b of limitBackends){const s=b.session();await assert.rejects(async()=>s.call([1,'1']),e=>e.code==='BIGINT_LIMIT');let r=await s.call([0,'0']);assert(Number(r.value)>0);if(partial===undefined)partial=r.value;else assert.equal(r.value,partial)}
 console.log(JSON.stringify({status:'PASS_PORTABLE_SESSION_R11',exactCalls:checks,persistentBigAndI32:true,retainedWritesOnError:true,independentSessions:true,reset:true,invalidArgsNoMutation:true,concurrentCallRejected:true,stdio3Backends:true,budgetRetainedWrites:true}));
})().finally(()=>fs.rmSync(dir,{recursive:true,force:true})).catch(e=>{console.error(e);process.exit(1)});
