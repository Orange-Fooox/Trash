'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),input=process.argv[2];
assert(input,'Usage: node tests/sea-release.cjs EXECUTABLE');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'trash-sea-qa-'));
try{
 const exe=path.join(temp,'renamed-trash');fs.copyFileSync(path.resolve(input),exe);fs.chmodSync(exe,0o755);
 const sample=name=>fs.readFileSync(path.join(root,'examples/quickstart',name+'.trash'),'utf8').trimEnd();
 const requests=[{id:1,action:'run',source:sample('hello')},{id:2,action:'run',source:sample('fizzbuzz')},{id:3,action:'run',source:sample('repair')},{id:4,action:'run',source:sample('repaired')},{id:5,action:'compile',source:'>42'},{id:6,action:'rules'}];
 const limits=[{id:7,action:'check',source:'$a(){^1}$b(){^2}'},{id:8,action:'check',source:'$a(){^1}$b(){^2}$c(){^3}'},{id:9,action:'run',source:'&1{}'}];
 const send=(requests)=>requests.map(JSON.stringify).join('\n')+'\n';
 const launch=(command,args,input,env={})=>{
  const r=cp.spawnSync(command,args,{cwd:temp,input,encoding:'utf8',env:{PATH:'/nonexistent',...env},timeout:30000});
  assert.ifError(r.error);return {status:r.status,signal:r.signal,stdout:r.stdout,stderr:r.stderr};
 };
 const compare=(args,data,env={})=>{
  const native=launch(exe,args,data,env),reference=launch(process.execPath,[path.join(root,'trash-cli.cjs'),...args],data,env);
  assert.deepEqual(native,reference);return native;
 };
 const normal=compare([],send(requests));assert.equal(normal.status,0);assert.equal(normal.stderr,'');
 assert.equal(JSON.parse(normal.stdout.split('\n')[0]).output[0],'Привет, Trash!');
 const bound=compare(['--max-functions=2','--max-steps=9'],send(limits));assert.equal(bound.status,0);
 const parsed=bound.stdout.trim().split('\n').map(JSON.parse);assert(parsed[0].warnings.some(w=>w.code==='LIMIT_FUNCTIONS_NEAR'));assert.equal(parsed[1].error.code,'LIMIT_FUNCTIONS');assert.equal(parsed[2].error.code,'FUEL');
 for(const [args,env] of [[['--max-functions=0'],{}],[['--max-functions=2','--max-functions=3'],{}],[[],{TRASH_MAX_STEPS:'no'}]]){const bad=compare(args,send(requests),env);assert.equal(bad.status,2);assert.equal(bad.stdout,'');assert.equal(JSON.parse(bad.stderr).error.code,'LIMIT_CONFIG')}
 const malformed=compare([],'not-json\n{}\n');assert.equal(malformed.status,0);assert.equal(malformed.stdout.trim().split('\n').length,2);
 assert.deepEqual(fs.readdirSync(temp),['renamed-trash']);
 console.log(JSON.stringify({ok:true,jsonlRequests:9,invalidStartupCases:3,malformedRequests:2,emptyPATH:true,relocatedExecutable:true,platform:process.platform,arch:process.arch}));
}finally{fs.rmSync(temp,{recursive:true,force:true})}
