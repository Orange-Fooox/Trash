'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {compileCheckedObject}=require('../../x64.cjs');
const {source,reference}=require('./reference.cjs');
const functions=['lattice','sample','terrain','blocks','reset','insert','contacts','integrate'];
// COFF-as-ELF is a Linux test only. Use genuine COFF for a Windows build.
function build(output,format,oracle) {
  const windows=format==='windows', msAbi=format==='ms_abi';
  if(!['linux','ms_abi','windows'].includes(format)) throw Error('Expected linux, ms_abi or windows');
  if(fs.existsSync(output)) throw Error('Output exists: '+output);
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'trash-objects-'));
  try {
    const objects=[], header=['#include <stdint.h>'];
    let words=0,layout;
    for(const fn of functions) {
      const symbol='trash_'+fn;
      const r=compileCheckedObject(source,fn,format==='linux'?'elf':'coff',symbol);
      layout=r.layout;
      words=Math.max(words,layout.words);
      let object=path.join(tmp,fn+(format==='linux'?'.o':'.obj'));
      fs.writeFileSync(object,r.bytes);
      if(msAbi) {
        const converted=path.join(tmp,fn+'.o');
        execFileSync('objcopy',['-I','pe-x86-64','-O','elf64-x86-64',object,converted]);
        object=converted;
      }
      objects.push(object);
      header.push('extern int32_t '+(msAbi?'__attribute__((ms_abi)) ':'')+symbol+'(int32_t *,uint32_t,uint32_t);');
    }
    header.push('#define STATE_WORDS '+words,'#define DATA_WORD '+layout.data,'#define DATA_CELLS '+layout.cells,
      '#define EXPECTED_HASH '+oracle.hash+'u','#define EXPECTED_CALLS '+oracle.calls+'u',
      '#define EXPECTED_STEPS '+oracle.steps+'ull');
    for(const a of layout.arrays) header.push('#define '+a.name.toUpperCase()+' '+a.offset);
    fs.writeFileSync(path.join(tmp,'trash_world.h'),header.join('\n')+'\n');
    const exe=path.join(tmp,windows?'world.exe':'world');
    const zig=windows && process.env.ZIG;
    const cc=zig||process.env.CC||'cc';
    if(windows && !zig && !process.env.CC && process.platform!=='win32') throw Error('Specify ZIG or a MinGW CC');
    const args=zig?['cc','-target','x86_64-windows-gnu']:[];
    args.push('-std=c11','-O2','-Wall','-Wextra','-I',tmp,path.join(__dirname,'world.c'),...objects);
    if(!windows) args.push('-Wl,-z,noexecstack');
    execFileSync(cc,[...args,'-o',exe],{stdio:'inherit'});
    fs.copyFileSync(exe,output,fs.constants.COPYFILE_EXCL);
    return {format,output,words,bytes:fs.statSync(output).size};
  } finally {fs.rmSync(tmp,{recursive:true,force:true})}
}
module.exports={build};
if(require.main===module) {
  const target=process.argv[2]??(process.platform==='win32'?'windows':'linux');
  const file=process.argv[3]??(target==='windows'?'trash-world.exe':'trash-world');
  reference().then(oracle=>console.log(build(file,target,oracle))).catch(e=>{console.error(e.message);process.exitCode=1});
}
