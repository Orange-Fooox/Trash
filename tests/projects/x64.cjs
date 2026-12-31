'use strict';
const {compileObject} = require('../../x64.cjs');
const {Project} = require('../../project.cjs');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const world = fs.readFileSync(path.resolve(__dirname,'../benchmarks/scale/simulation/world.trash'),'utf8');
const source = world+'\n$mix(a,b,c,d){@v=bxor(a+b,c-d);?v<0{v=ushr(v,d)}:{v=shl(v,c)}^bor(v,-d)}'+
  '$compare(a,b){^(a>b)+(a>=b)*2+(a==b)*4+(a!=b)*8+(a<=b)*16+(a<b)*32+(!a)*64}';
const p = new Project();
p.build({entry:'w.lattice',modules:{w:{}}},new Map([['w',source]]));
const rt = p.runtime();
for (const src of ['$f(x){^x/3}','$f(){~2{>1}^0}','$f(x:f64):f64{^x}','$f(a,b,c,d,e){^e}',
                   '@a[2];$f(){^a[0]}','$f(x){^f(x)}','$f(a,b,c,d){^a+(b+(c+(d+(a+b))))}'])
  assert.throws(()=>compileObject(src,'f','elf'),/Unsupported x64/);
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'trash-x64-'));
try {
  const exec = (cmd,...args)=>execFileSync(cmd,args,{cwd:temp});
  const generated = [],objects = [];
  for (const [fn,n] of [['lattice',3],['mix',4],['compare',2]]) {
    const params = Array(n).fill('int32_t').join(',');
    for (const format of ['elf','coff']) {
      const symbol = 'trash_'+format+'_'+fn, file = symbol+'.o';
      const object = compileObject(source,fn,format,symbol);
      assert(object.equals(compileObject(source,fn,format,symbol)));
      if (format==='coff') {
        assert.equal(object.readUInt16LE(),0x8664);
        fs.writeFileSync(path.join(temp,symbol+'.obj'),object);
        exec('objcopy','-I','pe-x86-64','-O','elf64-x86-64',symbol+'.obj',file);
      } else fs.writeFileSync(path.join(temp,file),object);
      objects.push(file);
      generated.push('extern int32_t '+(format==='coff'?'__attribute__((ms_abi)) ':'')+symbol+'('+params+');');
    }
  }
  generated.push('#define CHECK(fn,...) if(trash_elf_##fn(__VA_ARGS__)!=want||trash_coff_##fn(__VA_ARGS__)!=want)return 1;',
    'int main(void){int a,b,c,d,want,f;while(scanf("%d%d%d%d%d%d",&f,&a,&b,&c,&d,&want)==6){',
    'switch(f){case 0:CHECK(lattice,a,b,c) break;case 1:CHECK(mix,a,b,c,d) break;case 2:CHECK(compare,a,b) break;}}return 0;}');
  fs.writeFileSync(path.join(temp,'main.c'),'#include <stdint.h>\n#include <stdio.h>\n'+generated.join('\n'));
  exec('cc','-O2','main.c',...objects,'-Wl,-z,noexecstack','-o','check');
  let seed = 41;
  const rand = ()=>seed=(Math.imul(seed,1664525)+1013904223)|0;
  const inputs = [];
  for (let i=0;i<4096;i++) {
    const args = i<5?Array(4).fill([0,1,-1,-2147483648,2147483647][i]):[rand(),rand(),rand(),rand()];
    for (const [k,fn] of ['lattice','mix','compare'].entries()) {
      const value = rt.call('w.'+fn,...args.slice(0,[3,4,2][k])).value;
      inputs.push([k,...args,value].join(' '));
    }
  }
  execFileSync(path.join(temp,'check'),[],{input:inputs.join('\n')+'\n'});
  console.log('PASS',inputs.length*2,'x64 vs WASM comparisons, ELF SysV and COFF code with ms_abi on Linux');
} finally {fs.rmSync(temp,{recursive:true,force:true})}
