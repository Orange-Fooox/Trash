#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),T=require('./compiler');
const {profile}=require('./profile.cjs');
const {Suite,normalize,run}=require('./regression.cjs');
const crypto=require('node:crypto');
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
function publish(file,data){
 const tmp=file+'.'+crypto.randomUUID()+'.tmp';
 try{fs.writeFileSync(tmp,data,{flag:'wx'});fs.renameSync(tmp,file)}
 finally{fs.rmSync(tmp,{force:true})}
}
const fail=message=>{throw Error(message)};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function target(s){
 const a=typeof s==='string'?s.split('.'):[];
 if(a.length!==2||!a[0]||!a[1])fail('Expected module.function');
 return a
}
function read(file){
 const root=path.dirname(fs.realpathSync(file)),spec=JSON.parse(fs.readFileSync(file,'utf8'));
 if(!record(spec?.modules))fail('Expected modules');
 const sources=new Map();
 for(const [name,m] of Object.entries(spec.modules)){
  if(typeof m?.file!=='string'||path.isAbsolute(m.file)||!m.file.endsWith('.trash'))fail('Relative .trash file required');
  const src=fs.realpathSync(path.resolve(root,m.file)),rel=path.relative(root,src),st=fs.statSync(src);
  if(!src.endsWith('.trash')||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)||
     !st.isFile()||st.size>160000)fail('Invalid module path or size: '+name);
  sources.set(name,fs.readFileSync(src,'utf8'))
 }
 return {spec,sources}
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
function compileModule(name,source,links,key){
 try{
  const {ast,bytes}=T.compile(source,{project:true,links,skipCompact:true});
  if(ast.run.body.length)fail('Project modules require explicit functions for executable statements');
  const functions=new Map(ast.functions.map(f=>[f.name,{
   params:f.localTypes.slice(0,f.params.length),result:f.retType,span:f.span
  }]));
  const layout=JSON.stringify(ast.arrays.map(a=>[a.name,a.base,a.size]));
  return {key,source,links,functions,bytes,module:new WebAssembly.Module(bytes),layout,cells:ast.cells}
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
 // Only the export command reads the disk cache. A runtime always runs
 // code freshly compiled from the sources in its own Project.
 static emit(file,out){
  if(typeof out!=='string'||!out)fail('Expected an output directory');
  const {spec,sources}=read(file),project=new Project();
  fs.mkdirSync(out,{recursive:true});
  const index=path.join(out,'trash-build.json');
  const version=digest(fs.readFileSync(__filename))+digest(fs.readFileSync(require.resolve('./compiler')));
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
   const key=JSON.stringify(links);
   let item=this.#items.get(name);
   const hit=this.#disk?.get(name);
   if(hit&&hit.imports===digest(key)){
    const functions=new Map(hit.signatures.map(([fn,params,result])=>[fn,{params,result}]));
    item={key,source,links,bytes:hit.bytes,functions}
   }
   // Only source and imported signatures affect emitted code. Instances
   // are linked anew, including when a dependency changed only its body.
   if(!item||item.source!==source||item.key!==key){
    item=compileModule(name,source,links,key);
    changed.push(name)
   }
   candidate.set(name,item);busy.delete(name);return item
  };
  for(const name of Object.keys(spec.modules))visit(name);
  const [root,fn]=target(spec.entry);
  if(!candidate.get(root)?.functions.has(fn))fail('Unknown entry: '+spec.entry);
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
  const updated=compileModule(mod,source,item.links,item.key);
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
 runtime(maxSteps=50000){return this.#runtime(maxSteps)}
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
    for(const [name,item] of current){
     const updated=next.#item(name);
     if(item.layout!==updated.layout||!sameExports(item.functions,updated.functions))
      fail('Incompatible live layout or signatures: '+name)
    }
    const pending={instances:new Map(),previous:state.instances};
    const replacement=next.#runtime(maxSteps,null,pending);
    this.#items=current=next.#items;
    state=pending;active=replacement;
    return report
   }
  }
 }
 #runtime(maxSteps,profiler,state){
  if(!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>50000)fail('Expected 1..50000 steps');
  if(!this.#spec)fail('Build a project first');
  const items=this.#items,entry=this.#spec.entry,instances=state?.instances??new Map();
  const fuel=new WebAssembly.Global({value:'i32',mutable:true},0);
  let output=[],length=0;
  function push(value){
   const s=String(value);length+=s.length;
   if(output.length>=3000||length>65536)fail('Output limit');
   output.push(s)
  }
  function link(name){
   if(instances.has(name))return instances.get(name);
   const item=items.get(name),imports=Object.create(null);
   for(const dep of item.links)imports[dep.name]=link(dep.from)[dep.symbol];
   const text=(p,n)=>{
    if(p<0||n<0||n>65536||p+n>ex.memory.buffer.byteLength)fail('Invalid string');
    push(Buffer.from(ex.memory.buffer,p,n).toString('utf8'))
   };
   let mod=item.module;
   const trash={fuel,number:push,text};
   if(profiler){
    mod=new WebAssembly.Module(T.compile(item.source,{project:true,links:item.links,skipCompact:true,profile:true}).bytes);
    trash.trace=profiler.bind(name,item.functions,fuel)
   }
   const ex=new WebAssembly.Instance(mod,{link:imports,trash}).exports;
   instances.set(name,ex);return ex
  }
  // Copy only declared arrays. Static strings are owned by the new module.
  if(state?.previous){
   for(const [name,old] of state.previous){
    const length=items.get(name).cells*4;
    const ex=link(name);
    new Uint8Array(ex.memory.buffer,0,length).set(new Uint8Array(old.memory.buffer,0,length))
   }
   delete state.previous
  }
  return {call(qualified=entry,...args){
   const [module,fn]=target(qualified),sig=items.get(module)?.functions.get(fn);
   if(!sig)fail('Unknown export: '+qualified);
   if(args.length!==sig.params.length||args.some((x,i)=>!Number.isFinite(x)||
    (sig.params[i]==='i32'&&(!Number.isInteger(x)||x<-2147483648||x>2147483647))))fail('Invalid arguments');
   const ex=link(module);
   output=[];length=0;fuel.value=maxSteps;
   let value;
   try{value=ex[fn](...args)}catch(e){if(fuel.value<0)fail('Step limit: '+maxSteps);throw e}
   return {value,output,steps:maxSteps-fuel.value}
  }}
 }
 request(q){
  if(!record(q))fail('Expected a request object');
  switch(q.op){
   case 'live':return (this.#session??=this.live()).call(q.fn,...(q.args??[]));
   case 'reload':return (this.#session??=this.live()).patch(q.edits,q.probe);
   case 'reset':this.#session=undefined;return {reset:true};
   case 'patch':return this.patch(q.edits,q.probe);
   case 'profile':return this.profile(q.test);
   case 'check':return this.check(q.test,q.save===true);
   case 'replay':return this.replay();
   case 'get':return {source:this.get(q.fn)};
   case 'edit':return this.edit(q.fn,q.from,q.to);
   case 'run':return this.runtime().call(q.fn,...(q.args??[]));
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
  if(flag>=0&&(process.argv[3]!=='--stdio'||!process.argv[flag+1]))fail('Expected --stdio --cases tests.json');
  const project=new Project({cases:flag<0?undefined:process.argv[flag+1]});
  const report=project.load(file);
  if(process.argv[3]==='--stdio'){
   print(report);
   const lines=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
   lines.on('line',line=>{
    try{print(project.request(JSON.parse(line)))}
    catch(e){print({error:e.message,line:e.line,column:e.column})}
   })
  }else print({...report,...project.runtime().call(undefined,...process.argv.slice(3).map(Number))})
 }catch(e){print({error:e.message,line:e.line,column:e.column});process.exitCode=1}
}
