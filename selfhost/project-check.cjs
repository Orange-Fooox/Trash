'use strict';
// Resident incremental check for independent Trash modules. Declared edges
// invalidate consumers; these are separate WASM units, not a cross-module linker.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks'),{makeCompiler}=require('./bootstrap.cjs');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
class ProjectChecker{
 constructor(root,manifest,compile){
  this.root=fs.realpathSync(root);this.compile=compile;this.modules=new Map();this.reverse=new Map();this.results=new Map();this.bad=new Set();this.ready=false;
  if(!Array.isArray(manifest.modules)||!manifest.modules.length)throw Error('manifest.modules required');
  for(const q of manifest.modules){
   if(typeof q.path!=='string'||!q.path.endsWith('.trash')||path.isAbsolute(q.path)||q.path.split(/[\\/]/).some(x=>!x||x==='..'||x==='.')||this.modules.has(q.path))throw Error('Invalid or duplicate module path: '+q.path);
   this.modules.set(q.path,{path:q.path,deps:q.deps||[]});this.reverse.set(q.path,new Set());
  }
  for(const q of this.modules.values()){if(!Array.isArray(q.deps))throw Error('Invalid dependencies');for(const d of q.deps){if(!this.modules.has(d))throw Error('Unknown dependency '+d);this.reverse.get(d).add(q.path)}}
 }
 static async open(root,manifest,wasmPath=path.join(__dirname,'compiler.wasm.b64')){
  const bytes=Buffer.from(fs.readFileSync(wasmPath,'utf8').trim(),'base64'),c=await makeCompiler(bytes);return new ProjectChecker(root,manifest,c)
 }
 read(p){const f=fs.realpathSync(path.join(this.root,p));if(!f.startsWith(this.root+path.sep))throw Error('Module outside project: '+p);return fs.readFileSync(f,'utf8')}
 one(p){try{
  const src=this.read(p),bytes=this.compile(src);if(!WebAssembly.validate(bytes))throw Error('Invalid generated WASM');
  const v={ok:true,sourceBytes:Buffer.byteLength(src),lines:src.split('\n').length-+(src.endsWith('\n')),wasmBytes:bytes.length,hash:digest(src)};
  this.results.set(p,v);this.bad.delete(p);return v
 }catch(e){const v={ok:false,error:String(e.message)};this.results.set(p,v);this.bad.add(p);return v}}
 initial(){let start=performance.now(),lines=0,bytes=0;for(const p of this.modules.keys()){const v=this.one(p);if(v.ok){lines+=v.lines;bytes+=v.sourceBytes}}this.ready=true;return {ok:this.bad.size===0,modules:this.modules.size,lines,sourceBytes:bytes,errors:[...this.bad].map(p=>({module:p,...this.results.get(p)})),ms:performance.now()-start}}
 changed(paths){if(!this.ready)throw Error('Initial check required');if(!Array.isArray(paths)||!paths.length)throw Error('Supply changed module paths');
  const start=performance.now(),dirty=new Set();let todo=[...paths];
  for(let i=0;i<todo.length;i++){const p=todo[i];if(!this.modules.has(p))throw Error('Unknown changed module '+p+'; reopen after manifest changes');if(dirty.has(p))continue;dirty.add(p);for(const c of this.reverse.get(p))todo.push(c)}
  const results=[];for(const p of dirty)results.push({module:p,...this.one(p)});
  return {ok:this.bad.size===0,checked:results.length,totalModules:this.modules.size,results,errors:[...this.bad].map(p=>({module:p,...this.results.get(p)})),ms:performance.now()-start}
 }
}
module.exports={ProjectChecker};
if(require.main===module)(async()=>{
 const manifestPath=path.resolve(process.argv[2]||'trash-project.json'),manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8')),p=await ProjectChecker.open(path.dirname(manifestPath),manifest);console.log(JSON.stringify({type:'initial',...p.initial()}));
 if(process.argv.includes('--worker')){const rl=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});for await(const l of rl){try{let q=JSON.parse(l);console.log(JSON.stringify({type:'changed',id:q.id,...p.changed(q.paths)}))}catch(e){console.log(JSON.stringify({type:'error',error:e.message}))}}}else if(p.bad.size)process.exitCode=1;
})().catch(e=>{console.error(e.stack);process.exitCode=1});
