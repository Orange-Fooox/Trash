#!/usr/bin/env node
'use strict';
// Link a checked i32 or f32 raw-word entry point. The executable contains no JS or WASM.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync:exec}=require('node:child_process');
const {compileCheckedObject}=require('./x64.cjs');

function latest(dir,marker){
 const found=fs.readdirSync(dir).filter(n=>/^\d+(\.\d+)+$/.test(n)&&fs.existsSync(path.join(dir,n,marker)))
   .sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0];
 if(!found)throw Error('Toolchain missing in '+dir);
 return path.join(dir,found)
}
function windows(){
 if(process.env.LIB&&process.env.INCLUDE)return {cc:'cl.exe',env:process.env};
 const pf=process.env['ProgramFiles(x86)'];
 const vswhere=path.join(pf,'Microsoft Visual Studio','Installer','vswhere.exe');
 const root=exec(vswhere,['-latest','-products','*','-requires','Microsoft.VisualStudio.Component.VC.Tools.x86.x64','-property','installationPath'],{encoding:'utf8'}).trim();
 if(!root)throw Error('Install MSVC Build Tools with Windows SDK');
 const vc=latest(path.join(root,'VC','Tools','MSVC'),'bin/Hostx64/x64/cl.exe');
 const sdk=path.join(pf,'Windows Kits','10'),lib=latest(path.join(sdk,'Lib'),'um/x64/kernel32.lib');
 const inc=path.join(sdk,'Include',path.basename(lib)),bin=path.join(vc,'bin','Hostx64','x64');
 const env={...process.env};
 for(const k in env)if(k.toUpperCase()==='PATH')delete env[k];
 env.PATH=bin+';'+process.env.PATH;
 env.INCLUDE=[path.join(vc,'include'),...['ucrt','shared','um'].map(k=>path.join(inc,k))].join(';');
 env.LIB=[path.join(vc,'lib','x64'),path.join(lib,'um','x64'),path.join(lib,'ucrt','x64')].join(';');
 return {cc:path.join(bin,'cl.exe'),env}
}
function link(src,fn,target){
 if(process.arch!=='x64'||!['win32','linux'].includes(process.platform))throw Error('Requires Windows or Linux x64');
 if(fs.existsSync(target))throw Error('Output already exists: '+target);
 const win=process.platform==='win32';
 const {bytes,layout:l}=compileCheckedObject(src,fn,win?'coff':'elf','trash_entry');
 const float=l.abi==='trash-checked-f32-words-v1';
 const argTypes=l.argumentTypes||Array(l.arity).fill('i32');
 const argFlags=argTypes.map(t=>t==='f32'?1:0).join(',')||'0';
 const init=l.arrays.filter(a=>a.initial!==undefined).map(a=>'s['+a.offset+']=(int32_t)('+a.initial+'LL);').join('\n');
 const host='#include <stdio.h>\n#include <stdint.h>\n#include <stdlib.h>\n#include <errno.h>\n#include <string.h>\n'+
 'extern int32_t trash_entry(int32_t*,uint32_t,uint32_t);\n'+
 'int main(int argc,char **argv){static int32_t s['+l.words+'];\n'+
 'if(argc!='+(l.arity+1)+'){fprintf(stderr,"Expected '+l.arity+' '+(float?'typed':'i32')+' arguments\\n");return 64;}\n'+
 (float?'static const int isfloat[]={'+argFlags+'};\n':'')+
 init+'\nfor(int i=1;i<argc;i++){char *end;errno=0;'+
 (float?'if(isfloat[i-1]){float v=strtof(argv[i],&end);if(end==argv[i]||*end)return 64;memcpy(s+i+1,&v,4);continue;}':'')+
 'long long x=strtoll(argv[i],&end,10);'+
 'if(errno||end==argv[i]||*end||x<INT32_MIN||x>INT32_MAX)return 64;s[i+1]=(int32_t)x;}\n'+
 'int status=trash_entry(s,'+l.words+',50000);if(status){const char*reason[]={"ok","invalid state","step limit","array bounds","division by zero","integer overflow","float conversion"};'+
 'fprintf(stderr,"%s\\n",status>=1&&status<=6?reason[status]:"runtime error");return status;}'+
 (l.resultType==='f32'?'float v;memcpy(&v,s,4);printf("%.9g\\n",(double)v);':'printf("%d\\n",s[0]);')+'return 0;}\n';
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-link-'));
 try{
  fs.writeFileSync(path.join(dir,'host.c'),host);
  fs.writeFileSync(path.join(dir,'entry.obj'),bytes);
  const out=win?'program.exe':'program';
  if(win){
    const {cc,env}=windows();
    exec(cc,['/nologo','/MT','/O2','host.c','entry.obj','/Fe:'+out],{cwd:dir,env,stdio:'pipe'})
  }else exec(process.env.CC||'cc',['-O2','host.c','entry.obj','-Wl,-z,noexecstack','-o',out],{cwd:dir});
  fs.copyFileSync(path.join(dir,out),target,fs.constants.COPYFILE_EXCL);
  if(!win)fs.chmodSync(target,0o755);
  return {target,entry:fn,arguments:l.arity,bytes:fs.statSync(target).size}
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
module.exports={link,getWindowsToolchain:windows};
if(require.main===module)try{
 const [source,fn,out]=process.argv.slice(2);
 if(!source||!fn||!out)throw Error('Usage: node native.cjs FILE.trash FUNCTION OUTPUT');
 console.log(JSON.stringify(link(fs.readFileSync(source,'utf8'),fn,out)))
}catch(e){console.error(e.stdout?.toString()||e.message);process.exitCode=1}
