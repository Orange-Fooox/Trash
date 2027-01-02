'use strict';
// Experimental typed source lowering. Arithmetic runs solely in the original
// portable Trash limb kernel; decimal marshalling uses small exact JS Numbers.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync:exec}=require('node:child_process'),T=require('../../compiler.js');
const {makeCompiler}=require('../../selfhost/bootstrap.cjs');
const {compileCheckedObject}=require('../../x64.cjs');
const {getWindowsToolchain}=require('../../native.cjs');
const SLOT=257,BASE=1807,MAXSLOTS=128,MAXOPS=64;
function fail(message,code='BIGINT_PORTABLE_UNSUPPORTED'){throw Object.assign(Error(message),{code})}
function fromDecimal(value){
 if(typeof value!=='string'||value.length>1235||! /^-?\d+$/.test(value)||value.replace(/^-/,'').length>1234)fail('Expected exact decimal string','BIGINT_ABI');
 const a=new Int32Array(SLOT);let n=0;
 for(const d of value.replace(/^-/,'').replace(/^0+/,'')){
  let carry=d.charCodeAt(0)-48;
  for(let i=1;i<=n;i++){const x=a[i]*10+carry;a[i]=x&65535;carry=x>>>16}
  if(carry){if(n===256)fail('BigInt magnitude exceeds 4096 bits','BIGINT_LIMIT');a[++n]=carry}
 }
 a[0]=value[0]==='-'?-n:n;return a
}
function toDecimal(a){
 let n=Math.abs(a[0]);if(n>256)fail('Invalid limb length','BIGINT_HANDLE');if(!n)return '0';
 const x=Array.from(a.slice(1,n+1)),chunks=[];
 while(n){let carry=0;for(let i=n-1;i>=0;i--){let v=carry*65536+x[i];x[i]=Math.floor(v/10000);carry=v%10000}
  chunks.push(carry);while(n&&x[n-1]===0)n--;
 }
 return (a[0]<0?'-':'')+String(chunks.pop())+chunks.reverse().map(x=>String(x).padStart(4,'0')).join('')
}
const OPS={'+':0,'-':1,'*':2,'/':3,'%':4,'==':5,'!=':6,'<':7,'>':8,'<=':9,'>=':10};
function lower(source,name){
 const ast=T.parse(source),f=ast.functions.find(x=>x.name===name);
 if(!f||ast.run.body.length||ast.arrays.length||f.localTypes.some(t=>t!=='big')||!['big','i32'].includes(f.retType))fail('Portable BigInt requires straight-line typed big scalar function');
 let slots=0;const constants=new Map(),locals=new Map(),plan=[];
 function alloc(){if(slots>=MAXSLOTS)fail('Portable slot limit','BIGINT_LIMIT');return slots++}
 for(let i=0;i<f.params.length;i++)locals.set(i,alloc());
 function constant(v){let key=v==='-0'?'0':v;if(!constants.has(key))constants.set(key,alloc());return constants.get(key)}
 function expr(x,final=false){
  if(x.k==='v'){if(!locals.has(x.idx))fail('Uninitialized local');return locals.get(x.idx)}
  if(x.k==='big')return constant(x.v);
  let op,a,b;
  if(x.k==='un'&&x.op==='-'&&x.ty==='big'){op=1;a=constant('0');b=expr(x.x)}
  else if(x.k==='bin'&&Object.hasOwn(OPS,x.op)&&x.a.ty==='big'&&x.b.ty==='big'){
   op=OPS[x.op];if(op>=5&&(!final||f.retType!=='i32'))fail('Comparison is only supported as final i32 return');a=expr(x.a);b=expr(x.b)
  }else fail('Portable BigInt expression not supported: '+x.k);
  if(plan.length>=MAXOPS)fail('Portable operation limit','BIGINT_LIMIT');
  const out=op>=5?-1:alloc();plan.push({op,a,b,out});return out
 }
 let result;
 for(let i=0;i<f.body.length;i++){const q=f.body[i];if(q.k==='let'||q.k==='set'){if(q.x.ty!=='big')fail('Expected big scalar');locals.set(q.idx,expr(q.x))}
  else if(q.k==='ret'&&i===f.body.length-1){result=expr(q.x,true);if((f.retType==='i32')!== (result===-1))fail('Unexpected return type')}
  else fail('Portable BigInt supports straight-line locals and one final return')
 }
 if(result===undefined)fail('Missing return');
 // Kernel memory is shared by all checked objects. Extra slots are immutable
 // once produced; scratch remains in the kernel's separate bank.
 const kernel=fs.readFileSync(path.join(__dirname,'../../lib/bigint/limbs.trash'),'utf8');
 const lowered=kernel+'\n@vals['+(Math.max(1,slots)*SLOT)+'];\n'+
 '$prepare(a,b){@i=0;&i<257{bank[i]=vals[a*257+i];bank[257+i]=vals[b*257+i];i=i+1}^0}\n'+
 '$save(s){@i=0;&i<257{vals[s*257+i]=bank[514+i];i=i+1}^0}\n'+
 '$relation(op){@c=compare();?op==5{^c==0}?op==6{^c!=0}?op==7{^c<0}?op==8{^c>0}?op==9{^c<=0}^c>=0}\n';
 return {source:lowered,slots:Math.max(1,slots),constants:[...constants],arity:f.params.length,result,resultType:f.retType,plan}
}
function prepareInput(p,args){
 if(!Array.isArray(args)||args.length!==p.arity)fail('Invalid argument count','BIGINT_ABI');
 const words=new Int32Array(p.slots*SLOT);
 for(let i=0;i<args.length;i++)words.set(fromDecimal(args[i]),i*SLOT);
 for(const [v,s] of p.constants)words.set(fromDecimal(v),s*SLOT);
 return words
}
function status(s){if(s===2)fail('BigInt overflow','BIGINT_LIMIT');if(s===5)fail('BigInt division by zero','BIGINT_DIV_ZERO');if(s!==0)fail('Portable kernel status '+s,'BIGINT_HANDLE')}
async function wasm(p,backend='js'){
 let bytes;
 if(backend==='js')bytes=T.compile(p.source).bytes;
 else if(backend==='selfhost'){const seed=Buffer.from(fs.readFileSync(path.join(__dirname,'../../selfhost/compiler.wasm.b64'),'utf8').trim(),'base64');bytes=(await makeCompiler(seed))(p.source)}
 else fail('Unknown portable backend');
 return {bytes,async call(args){
  const instance=(await WebAssembly.instantiate(bytes,{trash:{number(){},text(){},tick(){}}})).instance,e=instance.exports,words=new Int32Array(e.memory.buffer);words.set(prepareInput(p,args),BASE);
  const call=(name,...a)=>{e.__fuel.value=50000;return e[name](...a)};
  for(const s of p.plan){status(call('prepare',s.a,s.b));if(s.op>=5)return {value:call('relation',s.op),valueType:'i32'};
   let v=s.op<2?call('combine',s.op):s.op===2?call('mulstart'):call('divstart',s.op===4?1:0),iterations=0;
   while(v===1){if(++iterations>1024)fail('Chunk budget','BIGINT_LIMIT');v=call(s.op===2?'mulstep':'divstep')}
   status(v);status(call('save',s.out));
  }
  return {value:toDecimal(words.slice(BASE+p.result*SLOT,BASE+(p.result+1)*SLOT)),valueType:'big'}
 }}
}
function native(p,dir,format=process.platform==='win32'?'coff':'elf'){
 const win=process.platform==='win32';if(win&&format!=='coff')fail('Windows requires COFF');const names=['prepare','save','relation','combine','mulstart','mulstep','divstart','divstep'],decl=[],objs=[],dispatch=[];let max=0;
 for(const [i,name] of names.entries()){
  const sym='trash_big_'+name,cf=path.join(dir,sym+(win?'.obj':'.o'));let r=compileCheckedObject(p.source,name,format,sym);max=Math.max(max,r.layout.words);
  if(r.layout.cells!==BASE+p.slots*SLOT)fail('Portable memory layout mismatch');
  if(format==='coff'&&!win){fs.writeFileSync(cf+'.coff',r.bytes);exec('objcopy',['-I','pe-x86-64','-O','elf64-x86-64',cf+'.coff',cf])}else fs.writeFileSync(cf,r.bytes);
  objs.push(cf);decl.push('extern int32_t '+(format==='coff'&&!win?'__attribute__((ms_abi)) ':'')+sym+'(int32_t*,uint32_t,uint32_t);');dispatch.push('case '+i+':return '+sym+'(s,'+r.layout.words+',50000);')
 }
 const C=`#include <stdint.h>
#include <stdio.h>
#include <string.h>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
${decl.join('\n')}
static int call(int f,int32_t*s,int a,int b){s[2]=a;s[3]=b;switch(f){${dispatch.join('\n')}default:return 1;}}
static const int plan[][4]={${p.plan.length?p.plan.map(s=>'{'+[s.op,s.a,s.b,s.out].join(',')+'}').join(','):'{0,0,0,0}'}};
int main(void){
#ifdef _WIN32
_setmode(_fileno(stdin),_O_BINARY);_setmode(_fileno(stdout),_O_BINARY);
#endif
int32_t input[${p.slots*SLOT}],mem[${max+2}],*s=mem+1,out[258]={0};int st=0,op,v,it;
if(fread(input,sizeof(input),1,stdin)!=1)return 2;memset(mem,0,sizeof(mem));mem[0]=mem[${max+1}]=0x12345678;memcpy(s+18+${BASE},input,sizeof(input));
for(int i=0;i<${p.plan.length};i++){
 op=plan[i][0];if(call(0,s,plan[i][1],plan[i][2])||s[0]){st=3;break;}
 if(op>=5){if(call(2,s,op,0)){st=3;break;}out[1]=s[0];break;}
 if(call(op<2?3:op==2?4:6,s,op<2?op:op==4,0)){st=3;break;}v=s[0];it=0;
 while(v==1){if(++it>1024||call(op==2?5:7,s,0,0)){v=2;break;}v=s[0];}
 if(v){st=v;break;}if(call(1,s,plan[i][3],0)||s[0]){st=3;break;}
}
if(mem[0]!=0x12345678||mem[${max+1}]!=0x12345678)st=3;
if(!st&&${p.result}>=0)memcpy(out+1,s+18+${BASE}+${Math.max(0,p.result)*SLOT},257*4);
out[0]=st;return fwrite(out,sizeof(out),1,stdout)==1?0:4;}`;
 const cf=path.join(dir,'driver.c'),exe=path.join(dir,'portable-big'+(win?'.exe':''));fs.writeFileSync(cf,C);
 if(win){const {cc,env}=getWindowsToolchain();exec(cc,['/nologo','/O2','/MT',cf,...objs,'/Fe:'+exe],{cwd:dir,env})}
 else exec('cc',['-O2',cf,...objs,'-Wl,-z,noexecstack','-o',exe]);
 return {exe,call(args){const input=prepareInput(p,args),out=exec(exe,[],{input:Buffer.from(input.buffer),timeout:30000});if(out.length!==258*4)fail('Invalid native output');const words=new Int32Array(out.buffer,out.byteOffset,258);status(words[0]);return p.result<0?{value:words[1],valueType:'i32'}:{value:toDecimal(words.slice(1)),valueType:'big'}}}
}
module.exports={lower,wasm,native,fromDecimal,toDecimal};
if(require.main===module)(async()=>{const [, ,file,fn,backend,...args]=process.argv;if(!file||!fn||!backend)fail('Usage: node src/bigint/portable.cjs source.trash fn js|selfhost|native [decimal arguments]');const p=lower(fs.readFileSync(file,'utf8'),fn);
 if(backend==='native'){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-portable-big-'));try{console.log(JSON.stringify(native(p,dir).call(args)))}finally{fs.rmSync(dir,{recursive:true,force:true})}}
 else console.log(JSON.stringify(await (await wasm(p,backend)).call(args)))
})().catch(e=>{console.error(JSON.stringify({error:e.message,code:e.code}));process.exitCode=1});
