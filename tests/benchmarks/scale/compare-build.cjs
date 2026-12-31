'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const blood=process.env.BLOOD||'blood';
const files=100,rules=100;
const symbols=Array.from({length:rules},(_,i)=>'rule'+i);
function generateBlood(dir){
 for(let i=0;i<files;i++){
  const body=['namespace scale.m'+i];
  for(let j=0;j<rules;j++){
   const attr=i===files-1?'@export("rule'+j+'") ':'';
   const input=i?'scale.m'+(i-1)+'.rule'+j+'(x)':'x+1';
   body.push(attr+'@overflow(wrap) pub fn rule'+j+'(x:i32)->i32 {',
    ' let v='+input,' v+='+((i+1)*100+j),' v*=3',' v=v^'+(j+23),
    ' v-=7',' v+=(v.to_u32()>>5).to_i32()',' v*=5');
   if(j)body.push(' v+'+i,'}');else body.push(' v+'+i+' }')
  }
  assert.equal(body.length,1000);
  fs.writeFileSync(path.join(dir,'m'+i+'.blood'),body.join('\n')+'\n')
 }
 fs.writeFileSync(path.join(dir,'package.blood'),'Package {\n name: "scale"\n version: "0.1.0"\n entry: "scale.m99.rule42"\n ffi: Ffi { symbols: '+JSON.stringify(symbols)+' }\n}\n')
}
function readModules(dir,lang){
 const built=lang==='trash'?new Map(JSON.parse(fs.readFileSync(path.join(dir,'out/trash-build.json'))).data.entries):null;
 const fuel=new WebAssembly.Global({value:'i32',mutable:true},50000);
 let ex,bytes=0;
 for(let i=0;i<(lang==='trash'?files:1);i++){
  const binary=fs.readFileSync(path.join(dir,built?'out/'+built.get('m'+i).wasm+'.wasm':'m0.wasm'));bytes+=binary.length;
  const link={};if(i)for(let j=0;j<rules;j++)link['base'+j]=ex['rule'+j];
  ex=new WebAssembly.Instance(new WebAssembly.Module(binary),{link,trash:{fuel,number:assert.fail,text:assert.fail}}).exports;
  ex.__wasm_call_ctors?.()
 }
 return {bytes,run(j,v){fuel.value=50000;return ex['rule'+j](v)}}
}
function evaluate(j,x,changed){
 let v=x+1|0;
 for(let i=0;i<files;i++){
  v=(Math.imul(v+(i+1)*100+j+Number(changed&&i===34&&j===42),3)^(j+23))-7|0;
  v=Math.imul(v+(v>>>5),5)+i|0
 }
 return v
}
function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'trash-build-'));
 const dir=lang=>path.join(root,lang);
 const report={node:process.version,cpu:os.cpus()[0].model,blood:execFileSync(blood,['--version'],{encoding:'utf8'}).trim(),
  files,functions:files*rules,sourceLines:files*1000,results:[]};
 try{
  for(const lang of ['trash','blood'])fs.mkdirSync(dir(lang));
  require('./project.cjs').generate(dir('trash'));generateBlood(dir('blood'));
  const phases=['initial','unchanged','edit'];
  for(const [idx,phase] of phases.entries()){
   const stats={phase};
   for(const lang of idx%2?['blood','trash']:['trash','blood']){
    const cwd=dir(lang);
    if(phase==='edit'){
     const file=path.join(cwd,'m34.'+lang),s=fs.readFileSync(file,'utf8');
     assert.equal(s.split('v+=3542').length,2);fs.writeFileSync(file,s.replace('v+=3542','v+=3543'))
    }
    const args=lang==='trash'?[path.resolve(__dirname,'../../../project.cjs'),'project.json','--out','out']:['build','scale.m99.rule42','--target',
      'wasm32-unknown-unknown','--emit','cdylib','--release','--opt','3','-o',path.join(cwd,'m0.wasm')];
    const t=performance.now();
    const stdout=execFileSync(lang==='trash'?process.execPath:blood,args,{cwd,stdio:['ignore','pipe','pipe'],maxBuffer:8*1024*1024});
    const ms=performance.now()-t,r=readModules(cwd,lang);
    let checks=0;
    for(let j=0;j<rules;j++)for(const input of [-2147483648,-35,0,37,123456,2147483647]){
     assert.equal(r.run(j,input),evaluate(j,input,phase==='edit'));checks++
    }
    stats[lang]={ms:+ms.toFixed(3),wasmBytes:r.bytes,checks};
    if(lang==='trash'){
     const built=JSON.parse(stdout).built;
     assert.equal(built.length,[100,0,1][idx]);stats[lang].recompiled=built.length
    }
    console.error(phase,lang,stats[lang])
   }
   report.results.push(stats)
  }
  console.log(JSON.stringify(report,null,2))
 }finally{fs.rmSync(root,{recursive:true,force:true})}
}
try{main()}catch(e){console.error(e.stderr?e.stderr.toString().slice(0,1300):e);process.exitCode=1}
