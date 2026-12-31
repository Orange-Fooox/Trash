'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {parse}=require('../../../compiler.js');
const {reference}=require('../../../examples/native-world/reference.cjs');
const {source,objectsFor}=require('./build.cjs');

async function pair(target,file) {
  if(!['windows','linux'].includes(target)||!file)throw Error('Usage: node pair.cjs windows|linux OUTPUT');
  const windows=target==='windows',zig=windows&&process.env.ZIG;
  if(windows&&!zig&&!process.env.CC&&process.platform!=='win32')throw Error('Specify ZIG or a MinGW CC');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-pair-'));
  try {
    const ast=parse(source),oracle=await reference(true);
    const {objects}=objectsFor(dir,ast,oracle.hits,windows?'coff':'elf',true);
    const hashes=oracle.records.filter((_,i)=>i%2).map(b=>{
      let h=2166136261;
      for(let i=0;i<b.length;i+=4)h=Math.imul(h^b.readInt32LE(i),16777619)>>>0;
      return h+'u';
    });
    const header=ast.arrays.map(a=>'#define IDX_'+a.name+' '+a.base/4);
    header.push('static const uint32_t hashes[5]={'+hashes.join(',')+'};');
    fs.writeFileSync(path.join(dir,'checks.h'),header.join('\n')+'\n');
    const out=windows?'pair.exe':'pair';
    const options=zig?['cc','-target','x86_64-windows-gnu']:[];
    if(!windows)options.push('-Wl,-z,noexecstack');
    execFileSync(zig||process.env.CC||'cc',[...options,'-std=c11','-O3','-Wall','-Wextra','-I.',
      path.join(__dirname,'pair.c'),...objects,'-o',out],{cwd:dir,stdio:'inherit'});
    fs.copyFileSync(path.join(dir,out),file,fs.constants.COPYFILE_EXCL);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
pair(...process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
