#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),T=require('./compiler');
const {profile}=require('./src/project/profile.cjs');
const {Suite,normalize,run}=require('./src/project/regression.cjs');
const crypto=require('node:crypto');
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
function publish(file,data){
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';
 try{fs.writeFileSync(tmp,data,{flag:'wx'});fs.renameSync(tmp,file)}
 finally{fs.rmSync(tmp,{force:true})}
}
const fail=message=>{throw Error(message)};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const {runtime,target}=require('./src/project/project-runtime.cjs');
function read(file){
 const root=path.dirname(fs.realpathSync(file)),input=JSON.parse(fs.readFileSync(file,'utf8'));
 if(!record(input?.modules))fail('Expected modules');
 const {spec,sources,paths,readonly}=require('./src/project/vendor.cjs').resolveVendor(root,input);
 for(const [name,m] of Object.entries(input.modules)){
  if(typeof m?.file!=='string'||path.isAbsolute(m.file)||!m.file.endsWith('.trash'))fail('Relative .trash file required');
  const src=fs.realpathSync(path.resolve(root,m.file)),rel=path.relative(root,src),st=fs.statSync(src);
  if(!src.endsWith('.trash')||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)||
     !st.isFile()||st.size>160000)fail('Invalid module path or size: '+name);
  if(Object.hasOwn(input,'dependencies')&&(rel.toLowerCase()==='vendor'||rel.toLowerCase().startsWith('vendor'+path.sep)))
   fail('Root module cannot alias a vendor file: '+name);
  paths.set(name,src);sources.set(name,fs.readFileSync(src,'utf8'))
 }
 return {spec,sources,paths,readonly}
}
function definition(item,name){
 const span=item.functions.get(name)?.span;
 if(!span)fail('Unknown function: '+name);
 const offset=([line,column])=>{
  let at=0;
  for(let j=1;j<line;j++)at=item.source.indexOf('\n',at)+1;
  return at+column-1
 };
 return [offset(span.start),offset(span.end)]
}
function compileModule(name,source,links,key,memoryGroup){
 try{
  const {ast,bytes}=T.compile(source,{project:true,links,skipCompact:true,memoryGroup});
  if(ast.functions.some(f=>f.params.some((_,i)=>f.localTypes[i]==='str')||f.retType==='str'))fail('String handles cannot cross module boundaries');
  if(ast.run.body.length)fail('Project modules require explicit functions for executable statements');
  const functions=new Map(ast.functions.map(f=>[f.name,{
   params:f.localTypes.slice(0,f.params.length),result:f.retType,span:f.span
  }]));
  const layout=JSON.stringify(ast.arrays.map(a=>[a.name,a.base,a.size,a.ty]));
  return {key,source,links,functions,bytes,memoryGroup,module:new WebAssembly.Module(bytes),layout,cells:ast.cells}
 }catch(e){e.message=name+': '+e.message;throw e}
}
function sameExports(a,b){
 if(a.size!==b.size)return false;
 for(const [name,f] of a){
  const g=b.get(name);
  if(!g||g.result!==f.result||g.params.length!==f.params.length||g.params.some((t,i)=>t!==f.params[i]))return false
 }
 return true
}
class Project{
 #items=new Map();
 #spec;
 #disk;
 #suite;
 constructor({cases}={}){this.#suite=new Suite(cases)}
 check(test,remember=false){return this.#suite.check(this,test,remember)}
 replay(){return this.#suite.replay(this)}
 // File writes are opt-in and limited to one atomic replacement.
 static apply(file,request,cases){
  if(!['patch','tune'].includes(request?.op))fail('Expected patch or tune');
  const {spec,sources,paths,readonly}=read(file),project=new Project({cases});
  project.build(spec,sources);
  const report=project.request(request);
  if(!report.applied)return {...report,written:false};
  const changed=[...sources.keys()].filter(name=>sources.get(name)!==project.#item(name).source);
  if(!changed.length)return {...report,written:false};
  if(changed.length!==1)fail('Disk apply requires a single changed source file');
  const name=changed[0],dest=paths.get(name);
  if(readonly.has(name))throw Object.assign(Error('Vendor module is read-only on disk: '+name),{code:'PACKAGE_READONLY'});
  if([...paths.values()].filter(f=>f===dest).length!==1)fail('Multiple modules refer to the same file');
  const lock=dest+'.lock',tmp=dest+'.'+crypto.randomUUID()+'.tmp',fd=fs.openSync(lock,'wx');
  try{
   const mode=fs.statSync(dest).mode&0o777;
   fs.writeFileSync(tmp,project.#item(name).source,{flag:'wx',mode});
   fs.chmodSync(tmp,mode);
   const current=read(file);
   if(JSON.stringify(current.spec)!==JSON.stringify(spec)||[...sources].some(([k,s])=>
      current.sources.get(k)!==s||current.paths.get(k)!==paths.get(k)))fail('Project changed, retry');
   project.#suite.assertCurrent();
   fs.renameSync(tmp,dest);
   return {...report,written:true,module:name}
  }finally{fs.closeSync(fd);fs.rmSync(lock,{force:true});fs.rmSync(tmp,{force:true})}
 }
 // Only the export command reads the disk cache.
 static emit(file,out){
  if(typeof out!=='string'||!out)fail('Expected an output directory');
  const {spec,sources}=read(file),project=new Project();
  fs.mkdirSync(out,{recursive:true});
  const index=path.join(out,'trash-build.json');
  const version=digest(fs.readFileSync(__filename))+digest(fs.readFileSync(require.resolve('./compiler')))+
   digest(fs.readFileSync(require.resolve('./src/project/vendor.cjs')));
  const srcKeys=new Map([...sources].map(([name,s])=>[name,digest(s)]));
  const identity=digest(JSON.stringify([version,spec,[...srcKeys]]));
  let previous;
  try{
   const {sum,data}=JSON.parse(fs.readFileSync(index,'utf8'));
   if(data.version===version&&sum===digest(JSON.stringify(data)))previous=data
  }catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError||e instanceof TypeError))throw e}
  const disk=new Map();
  for(const [name,r] of previous?.entries??[]){
   if(srcKeys.get(name)!==r.source||!/^[a-f0-9]{64}$/.test(r.wasm))continue;
   try{
    const binary=fs.readFileSync(path.join(out,r.wasm+'.wasm'));
    if(digest(binary)===r.wasm&&WebAssembly.validate(binary))disk.set(name,{...r,bytes:binary})
   }catch(e){if(e.code!=='ENOENT')throw e}
  }
  if(previous?.identity===identity&&disk.size===sources.size){
   return {modules:disk.size,built:[],reused:disk.size,wasmBytes:[...disk.values()].reduce((n,r)=>n+r.bytes.length,0)}
  }
  project.#disk=disk;
  const result=project.build(spec,sources),entries=[];
  for(const [name,m] of project.#items){
   const wasm=digest(m.bytes);
   if(disk.get(name)?.wasm!==wasm)publish(path.join(out,wasm+'.wasm'),m.bytes);
   const signatures=[...m.functions].map(([fn,s])=>[fn,s.params,s.result]);
   entries.push([name,{source:srcKeys.get(name),imports:digest(m.key),wasm,signatures}])
  }
  const data={version,identity,spec,entries};
  publish(index,JSON.stringify({sum:digest(JSON.stringify(data)),data})+'\n');
  return result
 }
 entryArguments(args){const [module,fn]=target(this.#spec.entry),sig=this.#item(module).functions.get(fn);return args.map((x,i)=>sig.params[i]==='big'?x:Number(x))}
 get size(){return this.#items.size}
 load(file){const {spec,sources}=read(file);return this.build(spec,sources)}
 build(spec,sources){
  if(!record(spec?.modules)||!(sources instanceof Map))fail('Expected modules and a source map');
  const candidate=new Map(),busy=new Set(),changed=[];
  const visit=name=>{
   if(candidate.has(name))return candidate.get(name);
   if(busy.has(name))fail('Dependency cycle: '+[...busy,name].join(' -> '));
   if(!name||name.includes('.')||!Object.hasOwn(spec.modules,name)||!sources.has(name))fail('Unknown module: '+name);
   busy.add(name);
   const m=spec.modules[name],source=sources.get(name);
   if(!record(m)||!record(m.use??{})||typeof source!=='string')fail('Invalid module: '+name);
   const links=Object.entries(m.use??{}).map(([local,qualified])=>{
    const [from,symbol]=target(qualified),sig=visit(from).functions.get(symbol);
    if(!sig)fail('Unknown import in '+name+': '+qualified);
    return {name:local,from,symbol,params:sig.params,result:sig.result}
   });
   const group=m.memory;
   if(group!==undefined&&(typeof group!=='string'||!/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(group)))fail('Invalid memory group');
   const key=JSON.stringify([links,group]);
   let item=this.#items.get(name);
   const hit=this.#disk?.get(name);
   if(!group&&hit&&hit.imports===digest(key)){
    const functions=new Map(hit.signatures.map(([fn,params,result])=>[fn,{params,result}]));
    item={key,source,links,bytes:hit.bytes,functions}
   }
   // Only source and imported signatures affect emitted code. Instances
   // are linked anew, including when a dependency changed only its body.
   if(!item||item.source!==source||item.key!==key){
    item=compileModule(name,source,links,key,group);
    changed.push(name)
   }
   candidate.set(name,item);busy.delete(name);return item
  };
  for(const name of Object.keys(spec.modules))visit(name);
  const [root,fn]=target(spec.entry);
  if(!candidate.get(root)?.functions.has(fn))fail('Unknown entry: '+spec.entry);
  const groups=new Map();
  for(const item of candidate.values())if(item.memoryGroup){
   const g=item.memoryGroup;
   if(groups.has(g)&&groups.get(g)!==item.layout)fail('Conflicting memory layout: '+g);
   groups.set(g,item.layout)
  }
  // Publish only after all imports, signatures, binaries and entry are valid.
  this.#spec=structuredClone(spec);this.#items=candidate;
  return this.#report(changed)
 }
 #report(changed){
  return {modules:this.size,built:changed,reused:this.size-changed.length,
   wasmBytes:[...this.#items.values()].reduce((n,m)=>n+m.bytes.length,0)}
 }
 #item(name){return this.#items.get(name)??fail('Unknown module: '+name)}
 bytes(name){return this.#item(name).bytes.slice()}
 get(qualified){
  const [mod,fn]=target(qualified),item=this.#item(mod);
  return item.source.slice(...definition(item,fn))
 }
 // A failed compilation, failed replay or persistence error never publishes
 // the staging map. Unchanged modules and old runtime snapshots stay shared.
 #stage(edits){
  if(!Array.isArray(edits)||!edits.length||edits.length>64)fail('Expected 1..64 edits');
  const next=new Project(),built=new Set();
  next.#spec=this.#spec;next.#items=this.#items;
  for(const {fn,from,to} of edits){
   for(const name of next.#edit(fn,from,to).built)built.add(name)
  }
  return {next,report:next.#report([...built])}
 }
 #evaluate(edits,probe){
  const {next,report}=this.#stage(edits);
  const replay=this.#suite.replay(next);
  if(!replay.ok)return {report:{applied:false,replay}};
  if(probe!==undefined){
   // Learn only from the old version. Never bless the candidate's output.
   const test=normalize(probe);
   let i=0;
   const reference=run(this,test,({value,output})=>{
    Object.assign(test.calls[i++],{expect:value,output})
   });
   if(!reference.ok)fail('Probe failed on baseline at '+reference.fn+' #'+reference.index);
   const compared=this.#suite.check(next,test);
   if(!compared.ok)return {report:{applied:false,replay,probe:compared}}
  }else if(!replay.total)fail('Patch needs regression tests or a baseline probe');
  return {next,report:{...report,replay,applied:true}}
 }
 patch(edits,probe){
  const {next,report}=this.#evaluate(edits,probe);
  if(next)this.#items=next.#items;
  return report
 }
 edit(qualified,from,to){
  this.#suite.assertCurrent();
  if(this.#suite.size)return this.patch([{fn:qualified,from,to}]);
  return this.#edit(qualified,from,to)
 }
 #edit(qualified,from,to){
  const [mod,fn]=target(qualified),item=this.#item(mod),[begin,end]=definition(item,fn);
  if(typeof from!=='string'||!from||typeof to!=='string')fail('Expected nonempty search text and replacement');
  const scope=item.source.slice(begin,end),pos=scope.indexOf(from);
  if(pos<0||scope.indexOf(from,pos+1)!==-1)fail('Edit must match exactly once inside '+qualified);
  const at=begin+pos;
  if(from===to)return this.#report([]);
  const source=item.source.slice(0,at)+to+item.source.slice(at+from.length);
  const updated=compileModule(mod,source,item.links,item.key,item.memoryGroup);
  if(item.memoryGroup&&item.layout!==updated.layout)fail('Shared layout change requires a full rebuild');
  if(sameExports(item.functions,updated.functions)){
   // No caller needs type checking. Existing runtimes keep the old snapshot.
   this.#items=new Map(this.#items);this.#items.set(mod,updated);
   return this.#report([mod])
  }
  const sources=new Map([...this.#items].map(([k,v])=>[k,v.source]));
  sources.set(mod,source);
  return this.build(this.#spec,sources)
 }
 profile(test){return profile(this,(n,profiler)=>this.#runtime(n,profiler),test)}
 runtime(maxSteps=50000){
  const snapshot=this.#items,rt=this.#runtime(maxSteps);
  rt.fork=job=>require('./src/project/slices.cjs').fork(snapshot,rt,job);
  return rt
 }
 // Live sessions are explicit. Ordinary runtime() snapshots never change.
 #session;
 live(maxSteps=50000){
  let current=this.#items, state={instances:new Map()};
  let active=this.#runtime(maxSteps,null,state);
  const fresh=()=>{if(this.#items!==current)fail('Stale live session, restart it')};
  return {
   call:(...args)=>{fresh();return active.call(...args)},
   patch:(edits,probe)=>{
    fresh();
    const {next,report}=this.#evaluate(edits,probe);
    if(!next)return report;
    this.#compatible(next);
    const pending={instances:new Map(),previous:state.instances};
    const replacement=next.#runtime(maxSteps,null,pending);
    this.#items=current=next.#items;
    state=pending;active=replacement;
    return report
   }
  }
 }
 #runtime(maxSteps,profiler,state){
  if(!this.#spec)fail('Build a project first');
  return runtime(this.#items,this.#spec.entry,maxSteps,profiler,state)
 }
 parallel(jobs,workers){
  if(!this.#spec)fail('Build a project first');
  return require('./src/project/parallel.cjs').parallel(this.#items,this.#spec.entry,jobs,workers)
 }
 #compatible(next){
  for(const [name,item] of this.#items){
   const updated=next.#item(name);
   if(item.layout!==updated.layout||!sameExports(item.functions,updated.functions))
    fail('Incompatible live layout or signatures: '+name)
  }
 }
 tune({test,candidates,auto}){
  if(!this.replay().ok)fail('Fix failing tests before tuning');
  // A faster unrelated trace must never authorize an unmeasured edit.
  const measured=new Set(this.profile(test).functions.map(row=>row.fn));
  const options={candidates,auto,source:auto?this.get(auto):null};
  const {items,report}=require('./src/project/tune.cjs').tune(this.#items,test,this.#suite.list(),options,edits=>{
   const {next}=this.#stage(edits);
   for(const edit of edits)if(!measured.has(edit.fn))fail('Function not exercised: '+edit.fn);
   this.#compatible(next);
   return next.#items
  });
  this.#items=items;
  return report
 }
 request(q){
  if(!record(q))fail('Expected a request object');
  switch(q.op){
   case 'fuzz':return require('./src/project/properties.cjs').fuzz(this,q);
   case 'tune':return this.tune(q);
   case 'parallel':return this.parallel(q.jobs,q.workers);
   case 'live':return (this.#session??=this.live()).call(q.fn,...(q.args??[]));
   case 'reload':return (this.#session??=this.live()).patch(q.edits,q.probe);
   case 'reset':this.#session=undefined;return {reset:true};
   case 'patch':return this.patch(q.edits,q.probe);
   case 'profile':return this.profile(q.test);
   case 'check':return this.check(q.test,q.save===true);
   case 'replay':return this.replay();
   case 'get':return {source:this.get(q.fn)};
   case 'edit':return this.edit(q.fn,q.from,q.to);
   case 'run':{
    const fn=q.fn===undefined?this.#spec.entry:q.fn,args=q.args??[];
    try{return this.runtime().call(fn,...args)}
    catch(e){
     if(e instanceof WebAssembly.RuntimeError||/^(Step limit:|Output limit$)/.test(e.message)){
      const {testId}=this.check({calls:[{fn,args}]});
      e.testId=testId
     }
     throw e
    }
   }
   default:fail('Unknown project operation')
  }
 }
}
module.exports={Project};
if(require.main===module){
 const file=process.argv[2];
 const print=v=>console.log(JSON.stringify(v,(k,x)=>typeof x==='number'&&!Number.isFinite(x)?String(x):x));
 try{
  if(process.argv[3]==='--out'){print(Project.emit(file,process.argv[4]));return}
  const flag=process.argv.indexOf('--cases',4);
  const mode=process.argv[3],cases=flag<0?undefined:process.argv[flag+1];
  if(flag>=0&&(!['--stdio','--apply','--replay'].includes(mode)||!cases))fail('Expected --cases tests.json');
  if(mode==='--apply'){
   const request=JSON.parse(fs.readFileSync(process.argv[4],'utf8'));
   const result=Project.apply(file,request,cases);
   print(result);
   if(request.op==='patch'&&!result.applied)process.exitCode=1;
   return
  }
  const project=new Project({cases});
  const report=project.load(file);
  if(mode==='--replay'){
   const result=project.replay();
   if(!result.total)fail('No tests to replay');
   print(result);
   if(!result.ok)process.exitCode=1;
   return
  }
  if(mode==='--stdio'){
   print(report);
   const lines=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
   (async()=>{
    const counter=process.argv.includes('--tokens',4)?require('./src/ai/tokenizer-client.cjs'):null;
    try{
     for await(const line of lines){
      let reply;
      try{reply=await project.request(JSON.parse(line))}
      catch(e){reply={error:e.message,line:e.line,column:e.column,...e.details,testId:e.testId}}
      if(counter){
       try{
        const {counts:[input,output]}=await counter.count([line,JSON.stringify(reply)]);
        reply.tokens={encoding:'o200k_base',input,output,total:input+output}
       }catch(e){reply.tokens={error:e.message}}
      }
      print(reply)
     }
    }finally{counter?.close()}
   })().catch(e=>{print({error:e.message});process.exitCode=1})
  }else print({...report,...project.runtime().call(undefined,...project.entryArguments(process.argv.slice(3)))})
 }catch(e){print({error:e.message,line:e.line,column:e.column,...(e.code?.startsWith('PACKAGE_')?{code:e.code}:{})});process.exitCode=1}
}
