#!/usr/bin/env node
'use strict';
// This target is intentionally separate from checked x64 and the sandboxed CLI.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync:exec}=require('node:child_process');
const compile=require('./src/native/win64.cjs');

function latest(dir,marker){
 const version=fs.readdirSync(dir).filter(n=>/^\d+(\.\d+)+$/.test(n)&&fs.existsSync(path.join(dir,n,marker)))
  .sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0];
 if(!version)throw Error('Missing Windows toolchain in '+dir);
 return path.join(dir,version);
}
function windows(){
 const pf=process.env['ProgramFiles(x86)'];
 const where=path.join(pf,'Microsoft Visual Studio','Installer','vswhere.exe');
 const root=exec(where,['-utf8','-latest','-products','*','-requires','Microsoft.VisualStudio.Component.VC.Tools.x86.x64','-property','installationPath'],{encoding:'utf8'}).trim();
 if(!root)throw Error('MSVC x64 tools and Windows SDK required');
 const vc=latest(path.join(root,'VC','Tools','MSVC'),'bin/Hostx64/x64/ml64.exe');
 const sdk=path.join(pf,'Windows Kits','10');
 const lib=latest(path.join(sdk,'Lib'),'um/x64/kernel32.lib');
 const bin=path.join(vc,'bin','Hostx64','x64'),sdkbin=path.join(sdk,'bin',path.basename(lib),'x64');
 const env={...process.env};
 for(const k in env)if(['PATH','LINK','_LINK_','ML'].includes(k.toUpperCase()))delete env[k];
 env.PATH=[bin,sdkbin,process.env.PATH].join(';');
 env.LIB=path.join(lib,'um','x64');
 return {bin,sdkbin,env};
}
function link(source,target,{unsafeFFI=false,resource=null}={}){
 if(!unsafeFFI)throw Error('Native system access requires --unsafe-ffi for trusted source');
 if(process.platform!=='win32'||process.arch!=='x64')throw Error('Requires Windows x64');
 if(fs.existsSync(target))throw Error('Output already exists: '+target);
 const {asm,libs,functions}=compile(source);
 const {bin,sdkbin,env}=windows();
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'trash-win64-'));
 try{
  fs.writeFileSync(path.join(cwd,'app.asm'),asm);
  const run=(dir,tool,args)=>exec(path.join(dir,tool),args,{cwd,env,stdio:'inherit'});
  run(bin,'ml64.exe',['/nologo','/c','/Foapp.obj','app.asm']);
  if(resource)run(sdkbin,'rc.exe',['/nologo','/fo','app.res',path.resolve(resource)]);
  run(bin,'link.exe',['/nologo','/MACHINE:X64','/SUBSYSTEM:WINDOWS','/NODEFAULTLIB','/ENTRY:tr_main',
   '/DYNAMICBASE','/HIGHENTROPYVA','/NXCOMPAT','/BREPRO','/OUT:program.exe','app.obj',...libs,...(resource?['app.res']:[])]);
  fs.copyFileSync(path.join(cwd,'program.exe'),target,fs.constants.COPYFILE_EXCL);
  return {functions,libs};
 }finally{fs.rmSync(cwd,{recursive:true,force:true})}
}
module.exports={compile,link};
if(require.main===module){
 const [flag,target,...files]=process.argv.slice(2);
 if(flag!=='--unsafe-ffi'||!target||!files.length){
  console.error('Trusted code only: node win64.cjs --unsafe-ffi output.exe program.trash [more.trash ...]');
  process.exitCode=2;
 }else{
  try{console.log(link(files.map(f=>fs.readFileSync(f,'utf8')).join('\n'),target,{unsafeFFI:true}))}
  catch(e){console.error((e.line?'Line '+e.line+': ':'')+e.message);process.exitCode=1}
 }
}
