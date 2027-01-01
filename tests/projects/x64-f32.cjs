'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync:exec}=require('node:child_process');
const T=require('../../compiler'),{compileCheckedObject:compile}=require('../../x64.cjs');
const {link,getWindowsToolchain}=require('../../native.cjs');
const source=`@iarr[2];@a[32]:f32;@g:f32=2.5f32;
$add(x:f32,y:f32):f32{^x+y}
$sub(x:f32,y:f32):f32{^x-y}
$mul(x:f32,y:f32):f32{^x*y}
$div(x:f32,y:f32):f32{^x/y}
$cmp(x:f32,y:f32){^64*(x==y)+32*(x!=y)+16*(x<y)+8*(x<=y)+4*(x>y)+2*(x>=y)}
$cmpbranch(x:f32,y:f32){?x<y{^2}:{^3}}
$neg(x:f32):f32{^-x}
$abs(x:f32):f32{^abs_f32(x)}
$sqrt(x:f32):f32{^sqrt_f32(x)}
$floor(x:f32):f32{^floor_f32(x)}
$trunc(x:f32){^trunc_i32_f32(x)}
$conv(x):f32{^i32_to_f32(x)}
$ctz(x){^ctz_i32(x)}
$pref(i,n){^prefix_i32(iarr,i,n)}
$select(x:f32,y:f32,k):f32{^select_f32(x,y,k)}
$clamp(x:f32,y:f32,z:f32):f32{^clamp_f32(x,y,z)}
$norm(x:f32,y:f32,z:f32,e:f32):f32{^norm3_f32(x,y,z,e)}
$top():f32{^g}
$put(i,x:f32):f32{a[i]=x;a[i]+=x;^a[i]}
$read(i):f32{^a[i]}
$doCopy(i,j,n){^copy(a,i,j,n)}
$doClear(i,n){^clear(a,i,n)}
$doZero(n){^zero(a,n)}
$mask(i,x:f32,y:f32,z:f32){^mask4_f32(a,i,8,24,x,y,z)}
$nested(x:f32,y:f32,n):f32{@q:f32=x;~n{q+=y;q=mul(q,x)}^q}
$inv(x:f32,y:f32):f32{^add(div(x,y),sub(y,x))}
$const():f32{^-0.0f32}`;
const ast=T.parse(source);
const names=ast.functions;
const bits=x=>{let b=Buffer.alloc(4);b.writeFloatLE(x);return b.readInt32LE()};
const val=x=>{let b=Buffer.alloc(4);b.writeInt32LE(x);return b.readFloatLE()};
const initial=Int32Array.from(Array.from({length:ast.cells},(_,i)=>i<2?3-i:bits((i-12)*.375)));
initial[4]=bits(-0);initial[5]=bits(NaN);initial[34]=bits(2.5);
let seed=0x673241;
const rnd=()=>seed=(Math.imul(seed,1664525)+1013904223)|0;
async function tests(){
 const {exports:e}=await T.createRuntime(T.compile(source).bytes);
 const memory=new Int32Array(e.memory.buffer,0,ast.cells),rows=[];
 function add(name,args,fuel=50000){
  let k=names.findIndex(f=>f.name===name),f=names[k];
  memory.set(initial);e.__fuel.value=fuel;
  let result=0,status=0;
  let raw=args.map((v,i)=>f.localTypes[i]==='f32'?bits(v):v|0);
  try {let v=e[name](...args);result=f.retType==='f32'?bits(v):v}
  catch(err){assert(err instanceof WebAssembly.RuntimeError);
   status=e.__fuel.value<0?2:({'unreachable':3,'divide by zero':4,'divide result unrepresentable':5,'float unrepresentable in integer range':6})[err.message];assert(status,err.message)}
  rows.push(k,fuel,...raw,...Array(16-raw.length).fill(0),status,result,Math.max(0,e.__fuel.value),...memory)
 }
 const edge=[0,-0,1,-1,2**24,-(2**24),2**(-149),-(2**(-149)),2**(-126),-(2**(-126)),NaN,Infinity,-Infinity,Math.fround(3.4028234663852886e38),Math.fround(-3.4028234663852886e38),2147483648,-2147483648,2147483520,-2147483904,.5,-.5,1.2,-1.2];
 for(let j=0;j<1200;j++){
  const a=j<edge.length**2?edge[Math.floor(j/edge.length)]:val(rnd());
  const b=j<edge.length**2?edge[j%edge.length]:val(rnd());
  for(const n of ['add','sub','mul','div','cmp','cmpbranch','inv'])add(n,[a,b]);
  for(const n of ['neg','abs','sqrt','floor','trunc'])add(n,[a]);
  add('conv',[rnd()]);add('ctz',[j%17===0?0:rnd()]);
  add('select',[a,b,j&1]);add('clamp',[a,b,val(rnd())]);add('norm',[a,b,val(rnd()),val(rnd())]);
 }
 for(const i of [-2147483648,-1,0,1,4,5,7,8,24,31,32,2147483647])for(const n of [-1,0,1,2,8,16,32,33,2147483647])for(const fuel of [0,1,2,3,4,5,8,50000]){
  add('pref',[i,n],fuel);add('doClear',[i,n],fuel);add('doZero',[n],fuel);add('doCopy',[i,3,n],fuel);add('doCopy',[3,i,n],fuel);add('put',[i,val(rnd())],fuel);add('read',[i],fuel);
 }
 for(let j=0;j<1200;j++)add('mask',[j%9,val(rnd()),val(rnd()),val(rnd())]);
 for(let n=0;n<12;n++)for(let fuel=0;fuel<=40;fuel++)add('nested',[1.125,-.25,n],fuel);
 for(const v of edge)for(const i of [-1,0,4,5])add('mask',[i,v,v,v]);
 add('top',[]);add('const',[]);
 return Int32Array.from(rows)
}
function check(format,dir,rows){
 const win=process.platform==='win32',objects=[],decl=[],cases=[],sizes=[];let max=0;
 for(const [i,f] of names.entries()){
  const {bytes,layout}=compile(source,f.name,format,'f'+i);
  assert.equal(layout.abi,'trash-checked-f32-words-v1');assert.deepEqual(layout.argumentTypes,f.localTypes.slice(0,f.params.length));assert.equal(layout.resultType,f.retType);
  assert.equal(layout.arrays.find(a=>a.name==='g').initial,bits(2.5));
  let out=path.join(dir,'f'+i+(win?'.obj':'.o'));
  if(format==='coff'&&!win){fs.writeFileSync(out+'.coff',bytes);exec('objcopy',['-I','pe-x86-64','-O','elf64-x86-64',out+'.coff',out]);}
  else fs.writeFileSync(out,bytes);
  objects.push(out);decl.push('extern int32_t '+(format==='coff'&&!win?'__attribute__((ms_abi)) ':'')+'f'+i+'(int32_t*,uint32_t,uint32_t);');
  cases.push('case '+i+':return f'+i+'(s,n,b);');sizes.push(layout.words);max=Math.max(max,layout.words)
 }
 const host=`#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <xmmintrin.h>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
${decl.join('\n')}
static const unsigned sizes[]={${sizes.join(',')}};
static const int retfloat[]={${names.map(f=>+(f.retType==='f32')).join(',')}};
static const int32_t initial[]={${Array.from(initial).join(',')}};
static int invoke(int f,int32_t *s,unsigned n,unsigned b){switch(f){${cases.join('\n')}default:return -1;}}
static int isnanbits(int32_t x){return ((uint32_t)x&0x7fffffff)>0x7f800000;}
static int eq(int32_t a,int32_t b,int fp){return a==b||(fp&&isnanbits(a)&&isnanbits(b));}
int main(void){
#ifdef _WIN32
_setmode(_fileno(stdin),_O_BINARY);
#endif
int32_t row[${21+ast.cells}],mem[${max+2}],*s=mem+1,prior[${max+2}];int count=0;
unsigned orig=_mm_getcsr(),host=(orig|0x9fc0u)&~0x6000u;host|=0x4000u;_mm_setcsr(host);
while(fread(row,sizeof(row),1,stdin)==1){
 int f=row[0];unsigned n=sizes[f];memset(mem,0x5A,sizeof(mem));
 memcpy(s+2,row+2,16*sizeof(int32_t));memcpy(s+18,initial,sizeof(initial));memcpy(prior,mem,sizeof(mem));
 if(invoke(f,NULL,n,1)!=1||invoke(f,s,n-1,1)!=1||invoke(f,s,n,50001)!=1||memcmp(prior,mem,sizeof(mem))||_mm_getcsr()!=host)return 2;
 int st=invoke(f,s,n,row[1]);
 if(_mm_getcsr()!=host||st!=row[18]||(!st&&!eq(s[0],row[19],retfloat[f]))||(st&&s[0]!=prior[1])||s[1]!=row[20]||memcmp(s+2,row+2,16*sizeof(int32_t))||mem[0]!=prior[0]||s[n]!=prior[n+1]){
  fprintf(stderr,"row=%d fn=%d budget=%d status %d/%d value %08x/%08x fuel %d/%d mxcsr=%x/%x\\n",count,f,row[1],st,row[18],s[0],row[19],s[1],row[20],_mm_getcsr(),host);return 3;
 }
 for(unsigned j=0;j<${ast.cells};j++){if(!eq(s[18+j],row[21+j],j>=2)){fprintf(stderr,"row %d fn %d data %d %08x/%08x\\n",count,f,j,s[18+j],row[21+j]);return 4;}}
 count++;
}
_mm_setcsr(orig);printf("%d",count);return 0;
}`;
 let file=path.join(dir,'host.c'),exe=path.join(dir,'run-'+format+(win?'.exe':''));
 fs.writeFileSync(file,host);
 if(win){const {cc,env}=getWindowsToolchain();exec(cc,['/nologo','/O2','/MT',file,...objects,'/Fe:'+exe],{cwd:dir,env});}
 else exec('cc',['-O2','-Wall','-Wextra',file,...objects,'-Wl,-z,noexecstack','-o',exe],{cwd:dir});
 let count=Number(exec(exe,[],{input:Buffer.from(rows.buffer),timeout:20000}));assert.equal(count,rows.length/(21+ast.cells));
 console.log('PASS checked f32',format,count,'cases, exact binary32 (NaNs by category), memory, fuel, guard words and MXCSR restore');
}
function standalone(dir){
 const exe=path.join(dir,'standalone'+(process.platform==='win32'?'.exe':''));
 link('@gain:f32=1.25f32;$f(x:f32,n):f32{^x*gain+i32_to_f32(n)}','f',exe);
 assert.equal(Number(exec(exe,['2.0','3']).toString()),5.5);
 assert.throws(()=>exec(exe,['not_float','3']));
 assert.throws(()=>link('$f(x:f32):f32{^x}','f',exe),/already exists/);
 const t=path.join(dir,'conversion'+(process.platform==='win32'?'.exe':''));
 link('$f(x:f32){^trunc_i32_f32(x)}','f',t);
 assert.equal(Number(exec(t,['-2147483648']).toString()),-2147483648);
 try{exec(t,['inf']);assert.fail('conversion should trap')}catch(e){assert.equal(e.status,6)}
 console.log('PASS standalone f32 executable (typed arguments, initial bits, conversion status, no overwrite)');
}
(async()=>{let rows=await tests(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-native-f32-'));try{
 for(const f of process.platform==='win32'?['coff']:['elf','coff'])check(f,dir,rows)
 standalone(dir)
}finally{fs.rmSync(dir,{recursive:true,force:true})}})().catch(e=>{console.error(e);process.exitCode=1});
