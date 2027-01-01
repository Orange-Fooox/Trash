'use strict';
// The published reference contains executable language examples, not only prose.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'docs/reference');
const T=require('../compiler'),{Project}=require('../project.cjs'),{makeCompiler,run}=require('../selfhost/bootstrap.cjs');
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
(async()=>{
 const files=fs.readdirSync(dir).filter(n=>n.endsWith('.md')).sort();
 assert.equal(files.length,8);
 let examples=0,successes=0,errors=0,traps=0,manifests=0,links=0;const trilingual=[],natural=[];let selfExample;
 for(const name of files){
  const file=path.join(dir,name),text=read(file);
  for(const [,raw] of text.matchAll(/\]\(([^)]+)\)/g)){
   if(/^[a-z][a-z0-9+.-]*:/i.test(raw)||raw.startsWith('#'))continue;
   const [targetPart,fragment]=raw.split('#'),target=path.resolve(path.dirname(file),decodeURIComponent(targetPart));
   assert(fs.existsSync(target),name+': '+raw);
   if(fragment&&target.endsWith('.md')){
    const headings=[...read(target).matchAll(/^#{1,6} +(.+)$/gm)].map(m=>m[1].trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu,'').replace(/\s+/g,'-'));
    assert(headings.includes(decodeURIComponent(fragment)),name+': invalid anchor '+raw)
   }
   links++;
  }
  const cases=[...text.matchAll(/<!-- (output|error|runtime-error|manifest): (.+?) -->\n~~~(trash|json)\n([\s\S]*?)\n~~~/g)];
  const trashCount=(text.match(/^~~~trash$/gm)||[]).length;
  assert.equal(trashCount,cases.filter(c=>c[3]==='trash').length,name+': unverified Trash example');
  for(const [,mode,expectedRaw,language,source] of cases){
   const expected=JSON.parse(expectedRaw);
   if(mode==='manifest'){
    assert.equal(language,'json');
    assert.deepEqual(JSON.parse(source),JSON.parse(read(path.join(root,expected))),name+' manifest');
    manifests++;continue
   }
   assert.equal(language,'trash');examples++;
   if(mode==='error'){
    assert.throws(()=>T.compile(source),e=>e instanceof T.TrashError&&e.details?.code===expected&&e.line>0&&e.column>0,name+' '+source);
    if(expected==='NAME'){
     try{T.compile(source)}catch(e){assert.equal(e.details.suggest,'input')}
    }
    errors++;continue;
   }
   const result=T.verifyPack(source);
   assert(WebAssembly.validate(result.bytes),name+' '+source);
   assert(T.same(result.bytes,T.compile(result.compact).bytes),name+' '+source);
   if(mode==='runtime-error'){
    await assert.rejects(T.run(result.bytes,{maxSteps:64}),e=>e.details?.code===expected,name+' '+source);
    traps++;continue;
   }
   const out=await T.run(result.bytes);
   assert.deepEqual(out.output,expected,name+' '+source);
   successes++;
   if(name==='syntax.md'&&JSON.stringify(expected)==='["6"]')trilingual.push(result.bytes);
   if(name==='syntax.md'&&JSON.stringify(expected)==='["7"]')natural.push(result.bytes);
   if(name==='backends.md')selfExample=source;
  }
 }
 assert.equal(trilingual.length,3);assert(trilingual.every(b=>T.same(b,trilingual[0])));
 assert.equal(natural.length,3);assert(natural.every(b=>T.same(b,natural[0])));
 assert(selfExample);
 const seed=Buffer.from(read(path.join(root,'selfhost/compiler.wasm.b64')),'base64');
 const bootstrap=await makeCompiler(seed);
 const actual=await run(bootstrap(selfExample));
 assert.deepEqual(actual.output,['6'],'self-host reference example');
 // Verify both real sample manifests and project APIs described in modules.md.
 for(const file of ['tests/projects/demo/project.json','examples/vendor/project.json']){
  const p=new Project();p.load(path.join(root,file));
  assert.equal(p.runtime().call(undefined,8).value,140);
  const cli=spawnSync(process.execPath,['project.cjs',file,'8'],{cwd:root,encoding:'utf8',timeout:30000});
  assert.equal(cli.status,0,cli.stderr);assert.match(cli.stdout,/\b140\b/);
 }
 const typed=new Project();
 typed.build({entry:'app.score',modules:{math:{file:'math.trash'},app:{file:'app.trash',use:{reward:'math.twice'}}}},
  new Map([['math','$twice(x:f32):f32{^x+x}'],['app','$score(x:f32):f32{^reward(x)}']]));
 assert.equal(typed.runtime().call(undefined,1.25).value,2.5);
 // Verify public export primary name, and named JSONL f32 return.
 const alias=T.compile('$score:s(n){^n*5}');
 const exp=WebAssembly.Module.exports(new WebAssembly.Module(alias.bytes));
 assert(exp.some(e=>e.name==='score'));assert(!exp.some(e=>e.name==='s'));
 const wire=spawnSync(process.execPath,['trash-cli.cjs','--max-functions=448','--max-steps=10000'],
  {cwd:root,input:JSON.stringify({action:'rules'})+'\n',encoding:'utf8',timeout:30000});
 assert.equal(wire.status,0,wire.stderr);const rules=JSON.parse(wire.stdout);
 assert.equal(rules.limits.functions,448);assert.equal(rules.limits.maxSteps,10000);
 const {request}=require('../trash-cli.cjs');
 const report=await request({action:'run',source:'$half(x:f32):f32{^x/2.0f32}',calls:[{name:'half',args:[5]}]});
 assert.equal(report.calls[0].value,2.5);
 console.log('PASS reference:',files.length+' pages',examples+' Trash examples ('+successes+' outputs, '+errors+' compile errors, '+traps+' traps)',manifests+' real manifests',links+' local links; trilingual WASM parity, self-host f32, both project CLIs, f32 linking, alias and JSONL');
})().catch(e=>{console.error(e);process.exitCode=1});
