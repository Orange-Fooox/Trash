'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {link,compile}=require('../win64.cjs');
const T=require('../compiler.js');
const sample=fs.readFileSync(path.join(__dirname,'../examples/native/win64.trash'),'utf8');
const prefix='#target win64-word\n';
const {asm,libs}=compile(sample);
assert.deepEqual(libs,['kernel32.lib']);
assert.deepEqual(compile(sample+'\n/*\n#win user32 Invalid 0 v\n*/\n').libs,libs);
assert.match(asm,/lea rax,tr_onLocale/);
assert.match(asm,/call QWORD PTR \[__imp_EnumSystemLocalesW\]/);
assert.match(asm,/\.endprolog/);
assert.throws(()=>link(sample,'test.exe'),/--unsafe-ffi/);
assert.throws(()=>compile('$main(){^1}'),/#target/);
assert.throws(()=>T.parse(sample)); // no ambient imports on the default target
for(const bad of [
 '#win user32 X 2 s f2\n$main(){^0}', '#win ..\\mylib X 0 v\n$main(){^0}',
 '$main(){^address(1)}','$main(){^callback("missing")}','$main(){^Wstr(0)}',
 '$main(){@n:i32=1;^n}', '$main(n){^n}', '$main(){^1.0}',
 '#win kernel32 Sleep 1 v\n$main(){^Sleep()}'
])assert.throws(()=>compile(prefix+bad),bad);
const check=prefix+String.raw`#win kernel32 ExitProcess 1 v
#win kernel32 CompareStringOrdinal 5 s
@cells[5]
$sum(a,b,c,d,e,f,g,h){^a+b+c+d+e+f+g+h}
$inc(x){^x+1}
$main(){
 @p=address(cells[0])
 write64(p,shl(7,40))
 write32(p+8,-1)
 write16(p+16,65535)
 write8(p+24,255)
 ?read64(p)!=shl(7,40) || read32(p+8)!=shl(1,32)-1 || read16(p+16)!=65535 || read8(p+24)!=255{ExitProcess(2)}
 ?sum(1,inc(1),3,4,inc(4),6,7,8)!=36{ExitProcess(3)}
 ?CompareStringOrdinal("Барс",-1,"барс",-1,1)!=2{ExitProcess(4)}
 @i=0
 ~6{
  i++
  ?i==2{continue}
  ?i==5{break}
  cells[4]+=i
 }
 ?cells[4]!=8 || -17/3!=-5 || -17%3!=-2 || (0 && read8(0)){ExitProcess(5)}
 ExitProcess(0)
 ^0
}`;
assert.match(compile(check).asm,/jae trashFault/);
if(process.platform==='win32'&&process.arch==='x64'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-test-win64-'));
 try{
  for(const [name,source] of Object.entries({sample,check})){
   const target=path.join(dir,name+'.exe');
   link(source,target,{unsafeFFI:true});
   assert.throws(()=>link(source,target,{unsafeFFI:true}),/already exists/);
   const p=spawnSync(target,[],{timeout:10000,windowsHide:true});
   assert.equal(p.status,0,name+': '+(p.error||p.status));
  }
  console.log('PASS Win64 native calls, UTF-16, callbacks, word memory, stack and diagnostics');
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}else console.log('PASS Win64 emit and diagnostics only (execution needs Windows x64)');
