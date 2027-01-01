'use strict';
// Local packages only: no network, installer, scripts or JS code execution.
const fs=require('node:fs'),path=require('node:path');
const fail=(code,message)=>{const e=Error(message);e.code=code;throw e};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const name=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const moduleName=x=>typeof x==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const version=x=>typeof x==='string'&&x.length<=64&&/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(x);
const part=x=>typeof x==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(x)&&!x.endsWith('.')&&
 !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x);
const invalidPath=label=>fail('PACKAGE_PATH','Invalid package path: '+label);
function realChild(root,parts,label,wantDir){
 let current=root;
 for(let i=0;i<parts.length;i++){
  const piece=parts[i];
  if(!part(piece)||piece==='.'||piece==='..')invalidPath(label);
  current=path.join(current,piece);
  let s;
  try{s=fs.lstatSync(current)}catch(e){
   if(e.code==='ENOENT'||e.code==='ENOTDIR')fail('PACKAGE_MISSING','Local package file is missing: '+label);
   throw e
  }
  if(s.isSymbolicLink()||((i+1<parts.length||wantDir)?!s.isDirectory():!s.isFile()))invalidPath(label)
 }
 const real=fs.realpathSync(current),rel=path.relative(root,real);
 if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))invalidPath(label);
 return real
}
function readBounded(file,max,label){
 // lstat above rejects symbolic links. O_NOFOLLOW additionally guards the final open
 // on operating systems providing it. This is not a sandbox for concurrent untrusted
 // writers; callers must use a trusted project directory.
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
 try{
  const st=fs.fstatSync(fd);
  if(!st.isFile()||st.size>max)fail('PACKAGE_LIMIT','Package file exceeds size limit: '+label);
  const bytes=Buffer.alloc(max+1);let total=0;
  while(total<bytes.length){const n=fs.readSync(fd,bytes,total,bytes.length-total,null);if(!n)break;total+=n}
  if(total>max)fail('PACKAGE_LIMIT','Package file exceeds size limit: '+label);
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,total))
 }catch(e){
  if(e instanceof TypeError)fail('PACKAGE_FORMAT','Package file is not valid UTF-8: '+label);
  throw e
 }finally{fs.closeSync(fd)}
}
function resolveVendor(root,spec){
 const sources=new Map(),paths=new Map(),readonly=new Set();
 if(!Object.hasOwn(spec,'dependencies'))return {spec,sources,paths,readonly};
 if(!record(spec.dependencies)||Object.keys(spec.dependencies).length>32)
  fail('PACKAGE_FORMAT','Expected up to 32 local dependencies');
 const modules=Object.assign(Object.create(null),spec.modules);
 // Avoid collisions with generated qualified names and ambiguous root imports.
 for(const m of Object.keys(modules))if(m.includes('/'))
  fail('PACKAGE_FORMAT','Root module names cannot contain / with dependencies: '+m);
 let count=0;
 for(const [alias,dep] of Object.entries(spec.dependencies)){
  if(!name(alias)||!record(dep)||Object.keys(dep).some(k=>!['name','version'].includes(k))||
     !name(dep.name)||!version(dep.version))
   fail('PACKAGE_FORMAT','Dependency '+alias+' requires name and exact version X.Y.Z');
  const label=dep.name+'@'+dep.version;
  const packageRoot=realChild(root,['vendor',dep.name,dep.version],label,true);
  const metadata=realChild(packageRoot,['trash.json'],label+'/trash.json',false);
  let pkg;
  try{pkg=JSON.parse(readBounded(metadata,65536,label+'/trash.json'))}
  catch(e){if(e instanceof SyntaxError)fail('PACKAGE_FORMAT','Invalid JSON manifest: '+label);throw e}
  if(!record(pkg)||pkg.name!==dep.name||pkg.version!==dep.version)
   fail('PACKAGE_VERSION','Package manifest identity/version mismatch: '+label);
  if(!record(pkg.modules)||!Object.keys(pkg.modules).length||
     Object.keys(pkg).some(k=>!['name','version','modules'].includes(k)))
   fail('PACKAGE_FORMAT','Expected only name, version, modules in '+label+' (nested dependencies are not supported)');
  for(const [mod,metadata] of Object.entries(pkg.modules)){
   const qualified=alias+'/'+mod;
   if(++count>256)fail('PACKAGE_LIMIT','At most 256 vendor modules per project');
   if(!moduleName(mod)||!record(metadata)||Object.keys(metadata).some(k=>!['file','use','memory'].includes(k))||
      typeof metadata.file!=='string'||!metadata.file.endsWith('.trash')||!record(metadata.use??{}))
    fail('PACKAGE_FORMAT','Invalid vendor module: '+qualified);
   const src=realChild(packageRoot,metadata.file.split('/'),qualified,false);
   if(!src.endsWith('.trash'))invalidPath(qualified);
   const use=Object.create(null);
   for(const [local,target] of Object.entries(metadata.use??{})){
    const parts=typeof target==='string'?target.split('.'):[];
    if(parts.length!==2||!moduleName(parts[0])||!parts[1]||!Object.hasOwn(pkg.modules,parts[0]))
     fail('PACKAGE_IMPORT','Vendor module '+qualified+' may import only its own package modules: '+String(target));
    use[local]=alias+'/'+target
   }
   if(Object.hasOwn(modules,qualified))fail('PACKAGE_FORMAT','Duplicate module: '+qualified);
   let memory=metadata.memory;
   if(memory!==undefined){
    if(typeof memory!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,47}$/.test(memory))
     fail('PACKAGE_FORMAT','Invalid vendor memory group: '+qualified);
    // Stable package/alias isolation; do not accidentally share memory with project.
    const tag=require('node:crypto').createHash('sha256').update(alias+'\0'+memory).digest('hex').slice(0,32);
    memory='_vendor_'+tag;
   }
   modules[qualified]={file:path.relative(root,src).split(path.sep).join('/'),use,...(memory===undefined?{}:{memory})};
   sources.set(qualified,readBounded(src,160000,qualified));
   paths.set(qualified,src);readonly.add(qualified)
  }
 }
 // Reserve generated memory names for the package linker.
 for(const [mod,m] of Object.entries(spec.modules))
  if(typeof m?.memory==='string'&&m.memory.startsWith('_vendor_'))
   fail('PACKAGE_FORMAT','Reserved vendor memory prefix in root module: '+mod);
 return {spec:{...spec,modules},sources,paths,readonly}
}
module.exports={resolveVendor};
