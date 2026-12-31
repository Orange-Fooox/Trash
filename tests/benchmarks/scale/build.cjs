'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),T=require('../../../compiler'),translate=require('../mirror.cjs');
const B=process.env.BLOOD||'blood';
function build(dir,source,entry,write=false,controlOptions=null){
 const cwd=path.join(__dirname,dir),src=fs.readFileSync(path.join(cwd,source),'utf8');
 const t=T.verifyPack(src,{autoFuel:true});
 for(const [name,data] of Object.entries(translate(src,dir,entry))){
  const file=path.join(cwd,name);
  if(write)fs.writeFileSync(file,data);
  else assert.equal(fs.readFileSync(file,'utf8'),data,'stale '+file)
 }
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'trash-scale-')),out=path.join(temp,'test.wasm');
 try{
  execFileSync(B,['build',dir+'.w_'+entry,'--target','wasm32-unknown-unknown','--emit','cdylib','--release','--opt','3','-o',out],{cwd,stdio:['ignore','pipe','inherit']});
  const bytes={trash:t.bytes,blood:fs.readFileSync(out)};
  if(controlOptions)bytes.control=T.compile(src,{autoFuel:true,skipCompact:true,...controlOptions}).bytes;
  function instance(lang){
   const e=new WebAssembly.Instance(new WebAssembly.Module(bytes[lang]),{trash:{number:assert.fail,text:assert.fail}}).exports;
   e.__wasm_call_ctors?.();
   const n=t.ast.cells,ptr=lang==='blood'?e.blood_alloc(n*4,16):0;
   if(lang==='blood')assert(ptr>0);
   const m=Object.fromEntries(t.ast.arrays.map(a=>[a.name,new Int32Array(e.memory.buffer,ptr+a.base,a.size)]));
   const f=Object.fromEntries(t.ast.functions.map(({name})=>[name,lang==='blood'?e[name].bind(null,ptr,n):e[name]]));
   return {m,f}
  }
  return {trash:instance('trash'),blood:instance('blood'),...(controlOptions?{control:instance('control')}:{}),report:{cpu:os.cpus()[0].model,node:process.version,
   version:execFileSync(B,['--version'],{encoding:'utf8'}).trim(),bytes:Object.fromEntries(Object.entries(bytes).map(([k,v])=>[k,v.length]))}}
 }finally{fs.rmSync(temp,{force:true,recursive:true})}
}
function compare(a,b,tag){
 const buf=v=>Buffer.from(v.buffer,v.byteOffset,v.byteLength);
 if(!buf(a).equals(buf(b))){
  const i=b.findIndex((v,i)=>a[i]!==v);assert.fail(tag+' at '+i+': '+a[i]+' expected '+b[i])
 }
}
function stats(samples){
 const keys=Object.keys(samples[0]);
 const medians=Object.fromEntries(keys.map(k=>[k,+samples.map(s=>s[k]).sort((a,b)=>a-b)[samples.length>>1].toFixed(4)]));
 return {medians,ms:samples.map(s=>keys.map(k=>+s[k].toFixed(4))),order:keys}
}
module.exports={build,compare,stats};
