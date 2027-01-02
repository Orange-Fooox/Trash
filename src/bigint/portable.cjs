'use strict';
// Experimental typed source lowering. Arithmetic runs solely in the original
// portable Trash limb kernel; decimal marshalling uses small exact JS Numbers.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync:exec}=require('node:child_process'),T=require('../../compiler.js');
const {makeCompiler}=require('../../selfhost/bootstrap.cjs');
const {compileCheckedObject}=require('../../x64.cjs');
const {getWindowsToolchain}=require('../../native.cjs');
const SLOT=257,BASE=1807,MAXSLOTS=128,MAXOPS=256,MAXCALLS=32768;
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
 const ast=T.parse(source),root=ast.functions.find(x=>x.name===name),funcs=new Map(ast.functions.map(f=>[f.name,f]));
 if(!root||ast.run.body.length||ast.arrays.some(a=>!['i32','big'].includes(a.ty)))fail('Portable BigInt requires typed functions and i32/big arrays');
 let slots=0;const constants=new Map(),plan=[],active=new Set(),arrays=new Map(),initializers=[];
 function alloc(){if(slots>=MAXSLOTS)fail('Portable slot limit','BIGINT_LIMIT');return slots++}
 const initial=Array.from({length:root.params.length},alloc);
 for(const a of ast.arrays){if(!Number.isInteger(a.size)||a.size<1||a.size>=MAXSLOTS||slots+a.size>MAXSLOTS)fail('Portable array slot limit','BIGINT_LIMIT');let base=slots;slots+=a.size;arrays.set(a.name,{base,size:a.size,ty:a.ty});if(a.initial!==undefined)initializers.push([String(a.initial),base])}
 function constant(v){let key=v==='-0'?'0':v;if(!constants.has(key))constants.set(key,alloc());return constants.get(key)}
 function emit(op,a=0,b=0,out=0){if(plan.length>=MAXOPS)fail('Portable operation limit','BIGINT_LIMIT');plan.push({op,a,b,out});return plan.length-1}
 const move=(a,out)=>emit(11,a,0,out);
 function lowerFunction(f,args){
  if(!f||active.has(f.name))fail('Portable BigInt rejects recursive calls');
  if(f.localTypes.some(t=>!['big','i32'].includes(t))||!['big','i32'].includes(f.retType))fail('Portable BigInt requires big or i32 parameters and locals');
  active.add(f.name);
  const local=new Map(),returns=[],out=alloc();
  for(let i=0;i<f.params.length;i++){let dest=alloc();local.set(i,dest);move(args[i],dest)}
  function address(x){let a=arrays.get(x.name);if(!a)fail('Unknown portable array');let i=expr(x.i),out=alloc();emit(40,i,a.base*MAXSLOTS+a.size,out);return out}
  function expr(x){
   if(x.k==='v'){if(!local.has(x.idx))fail('Uninitialized local');return local.get(x.idx)}
   if(x.k==='big'||x.k==='n')return constant(String(x.v));
   if(x.k==='arr'){let at=address(x),out=alloc();emit(41,at,0,out);return out}
   if(x.k==='call'){const bit=['band','bor','bxor','shl','shr','ushr'].indexOf(x.name);if(bit>=0){let a=expr(x.a[0]),b=expr(x.a[1]),out=alloc();emit(31+bit,a,b,out);return out}return lowerFunction(funcs.get(x.name),x.a.map(expr))}
   let op,a,b;
   if(x.k==='un'&&x.op==='-'&&['big','i32'].includes(x.ty)){op=x.ty==='i32'?21:1;a=constant('0');b=expr(x.x)}
   else if(x.k==='un'&&x.op==='!'){op=5;a=expr(x.x);b=constant('0')}
   else if(x.k==='bin'&&(x.op==='&&'||x.op==='||')){
    const result=alloc(),left=expr(x.a);let branch=emit(12,left);
    if(x.op==='&&'){
     const right=expr(x.b);emit(6,right,constant('0'),result);let skip=emit(13);plan[branch].out=plan.length;move(constant('0'),result);plan[skip].out=plan.length;
    }else{
     move(constant('1'),result);let skip=emit(13);plan[branch].out=plan.length;const right=expr(x.b);emit(6,right,constant('0'),result);plan[skip].out=plan.length;
    }
    return result
   }
   else if(x.k==='bin'&&Object.hasOwn(OPS,x.op)&&['big','i32'].includes(x.a.ty)&&x.a.ty===x.b.ty){op=OPS[x.op]+(x.a.ty==='i32'?20:0);a=expr(x.a);b=expr(x.b)}
   else fail('Portable BigInt expression not supported: '+x.k);
   let result=alloc();emit(op,a,b,result);return result
  }
  function body(list,depth=0,loop=null){
   for(const q of list){
    if(q.k==='let'){
     if(depth)fail('Declare portable local variables before control flow');
     let v=expr(q.x),dest=alloc();local.set(q.idx,dest);move(v,dest)
    }else if(q.k==='set'){if(!local.has(q.idx))fail('Uninitialized assignment');move(expr(q.x),local.get(q.idx))}
    else if(q.k==='astore'){let at=address(q),old;if(q.op){old=alloc();emit(41,at,0,old)}let value=expr(q.x);if(q.op){if(!Object.hasOwn(OPS,q.op)||OPS[q.op]>4)fail('Unsupported compound store');let dst=alloc();emit(OPS[q.op]+(q.element==='i32'?20:0),old,value,dst);value=dst}emit(42,at,value,0)}
    else if(q.k==='ret'){move(expr(q.x),out);returns.push(emit(13))}
    else if(q.k==='drop'){expr(q.x)}
    else if(q.k==='if'){
     let cond=expr(q.x),branch=emit(12,cond);body(q.b,depth+1,loop);let skip=emit(13);plan[branch].out=plan.length;body(q.e,depth+1,loop);plan[skip].out=plan.length
    }else if(q.k==='while'||q.k==='loop'){
     let cnt;
     if(q.k==='loop'){
      cnt=alloc();move(expr(q.x),cnt)
     }
     let start=plan.length,cond;
     if(q.k==='loop'){cond=alloc();emit(28,cnt,constant('0'),cond)}else cond=expr(q.x);
     let exit=emit(12,cond),ctx={breaks:[],continues:[]};body(q.b,depth+1,ctx);
     for(const i of ctx.continues)plan[i].out=plan.length;
     if(q.k==='loop'){let next=alloc();emit(21,cnt,constant('1'),next);move(next,cnt)}
     emit(13,0,0,start);plan[exit].out=plan.length;for(const i of ctx.breaks)plan[i].out=plan.length
    }else if(q.k==='break'||q.k==='continue'){if(!loop)fail('Invalid loop transfer');loop[q.k==='break'?'breaks':'continues'].push(emit(13))}
    else fail('Portable BigInt statement not supported: '+q.k)
   }
  }
  body(f.body);
  if(!returns.length)fail('Missing return');
  emit(14); // falling through is a checked trap, never a successful zero
  for(const i of returns)plan[i].out=plan.length;
  active.delete(f.name);return out
 }
 const result=lowerFunction(root,initial);
 const kernel=fs.readFileSync(path.join(__dirname,'../../lib/bigint/limbs.trash'),'utf8');
 const lowered=kernel+'\n@vals['+(Math.max(1,slots)*SLOT)+'];\n'+
 '$prepare(a,b){@i=0;&i<257{bank[i]=vals[a*257+i];bank[257+i]=vals[b*257+i];i=i+1}^0}\n'+
 '$save(s){@i=0;&i<257{vals[s*257+i]=bank[514+i];i=i+1}^0}\n'+
 '$relation(op){@c=compare();?op==5{^c==0}?op==6{^c!=0}?op==7{^c<0}?op==8{^c>0}?op==9{^c<=0}^c>=0}\n'+
 '$slotmove(a,b){@i=0;&i<257{vals[b*257+i]=vals[a*257+i];i=i+1}^0}\n'+
 '$truth(s){^vals[s*257]!=0}\n'+
 '$boolsave(s,v){@i=0;&i<257{vals[s*257+i]=0;i=i+1}?v{vals[s*257]=1;vals[s*257+1]=1}^0}\n'+
 '$readi(p){@v=bor(bank[p+1],shl(bank[p+2],16));?bank[p]<0{^0-v}^v}\n'+
 '$writei(s,v){@i=0;@x=v;@sign=1;@n=0;?v<0{x=0-v;sign=0-1}&i<257{vals[s*257+i]=0;i=i+1}?x==0{^0}vals[s*257+1]=band(x,65535);vals[s*257+2]=ushr(x,16);n=1;?vals[s*257+2]!=0{n=2}vals[s*257]=sign*n;^0}\n'+
 '$readslot(s){@p=s*257;@v=bor(vals[p+1],shl(vals[p+2],16));?vals[p]<0{^0-v}^v}\n'+
 '$checkaddr(idx,encoded){@i=readslot(idx);@base=encoded/128;@n=encoded%128;?i<0||i>=n{^0-1}^base+i}\n'+
 '$arrload(a,d){@p=readslot(a);?p<0||p>='+Math.max(1,slots)+'{^8}^slotmove(p,d)}\n'+
 '$arrstore(a,v){@p=readslot(a);?p<0||p>='+Math.max(1,slots)+'{^8}^slotmove(v,p)}\n'+
 '$scalarop(op,s){@a=readi(0);@b=readi(257);@v=0;?op==20{v=a+b}?op==21{v=a-b}?op==22{v=a*b}?op==23||op==24{?b==0{^6}?a==-2147483648&&b==-1{?op==23{^7}v=0}:{?op==23{v=a/b}:{v=a%b}}}?op==25{v=a==b}?op==26{v=a!=b}?op==27{v=a<b}?op==28{v=a>b}?op==29{v=a<=b}?op==30{v=a>=b}?op==31{v=band(a,b)}?op==32{v=bor(a,b)}?op==33{v=bxor(a,b)}?op==34{v=shl(a,b)}?op==35{v=shr(a,b)}?op==36{v=ushr(a,b)}^writei(s,v)}\n';
 return {source:lowered,slots:Math.max(1,slots),constants:[...constants],initializers,persistBase:root.params.length,persistCount:ast.arrays.reduce((n,a)=>n+a.size,0),arity:root.params.length,paramTypes:root.localTypes.slice(0,root.params.length),result,resultType:root.retType,plan}
}
function initialState(p){const words=new Int32Array(p.persistCount*SLOT);for(const [v,s] of p.initializers)words.set(fromDecimal(v),(s-p.persistBase)*SLOT);return words}
function prepareInput(p,args,state){
 if(!Array.isArray(args)||args.length!==p.arity)fail('Invalid argument count','BIGINT_ABI');
 const words=new Int32Array(p.slots*SLOT);
 for(let i=0;i<args.length;i++){let arg=args[i];if(p.paramTypes[i]==='i32'){if(typeof arg==='number')arg=String(arg);if(typeof arg!=='string'||! /^-?\d+$/.test(arg)||!Number.isInteger(Number(arg))||Number(arg)<-2147483648||Number(arg)>2147483647)fail('Expected signed i32 argument','BIGINT_ABI');arg=String(Number(arg))}words.set(fromDecimal(arg),i*SLOT)}
 for(const [v,s] of [...p.constants,...p.initializers])words.set(fromDecimal(v),s*SLOT);
 if(state!==undefined){if(!(state instanceof Int32Array)||state.length!==p.persistCount*SLOT)fail('Invalid portable session state','BIGINT_HANDLE');words.set(state,p.persistBase*SLOT)}
 return words
}
function status(s){if(s===2)fail('BigInt overflow','BIGINT_LIMIT');if(s===5)fail('BigInt division by zero','BIGINT_DIV_ZERO');if(s===6)fail('i32 division by zero','DIV_ZERO');if(s===7)fail('i32 division overflow','DIV_OVERFLOW');if(s===8)fail('Array index out of bounds','BIGINT_BOUNDS');if(s!==0)fail('Portable kernel status '+s,'BIGINT_HANDLE')}
async function wasm(p,backend='js'){
 let bytes;
 if(backend==='js')bytes=T.compile(p.source).bytes;
 else if(backend==='selfhost'){const seed=Buffer.from(fs.readFileSync(path.join(__dirname,'../../selfhost/compiler.wasm.b64'),'utf8').trim(),'base64');bytes=(await makeCompiler(seed))(p.source)}
 else fail('Unknown portable backend');
 async function run(args,state){
  const input=prepareInput(p,args,state);
  const instance=(await WebAssembly.instantiate(bytes,{trash:{number(){},text(){},tick(){}}})).instance,e=instance.exports,words=new Int32Array(e.memory.buffer);words.set(input,BASE);
  try{
  let budget=MAXCALLS;
  const call=(name,...a)=>{if(--budget<0)fail('Portable call budget','BIGINT_LIMIT');e.__fuel.value=50000;return e[name](...a)};
  for(let ip=0;ip<p.plan.length;){const s=p.plan[ip++];
   if(--budget<0)fail('Portable step budget','BIGINT_LIMIT');
   if(s.op===11){status(call('slotmove',s.a,s.out));continue}
   if(s.op===12){if(!call('truth',s.a))ip=s.out;continue}
   if(s.op===13){ip=s.out;continue}
   if(s.op===14)fail('Portable function fell through','BIGINT_HANDLE');
   if(s.op===40){let at=call('checkaddr',s.a,s.b);if(at<0)status(8);status(call('writei',s.out,at));continue}
   if(s.op===41){status(call('arrload',s.a,s.out));continue}
   if(s.op===42){status(call('arrstore',s.a,s.b));continue}
   status(call('prepare',s.a,s.b));
   if(s.op>=20){status(call('scalarop',s.op,s.out));continue}
   if(s.op>=5){let v=call('relation',s.op);status(call('boolsave',s.out,v));continue}
   let v=s.op<2?call('combine',s.op):s.op===2?call('mulstart'):call('divstart',s.op===4?1:0),iterations=0;
   while(v===1){if(++iterations>1024)fail('Chunk budget','BIGINT_LIMIT');v=call(s.op===2?'mulstep':'divstep')}
   status(v);status(call('save',s.out));
  }
  const exact=toDecimal(words.slice(BASE+p.result*SLOT,BASE+(p.result+1)*SLOT));
  return {value:p.resultType==='i32'?Number(exact):exact,valueType:p.resultType}
  }finally{if(state)state.set(words.subarray(BASE+p.persistBase*SLOT,BASE+(p.persistBase+p.persistCount)*SLOT))}
 }
 return {bytes,call:args=>run(args),session(){let state=initialState(p),busy=false;return {async call(args){if(busy)fail('Portable session is busy','BIGINT_PORTABLE_BUSY');busy=true;try{return await run(args,state)}finally{busy=false}},reset(){if(busy)fail('Portable session is busy','BIGINT_PORTABLE_BUSY');state=initialState(p)}}}}
}
function native(p,dir,format=process.platform==='win32'?'coff':'elf'){
 const win=process.platform==='win32';if(win&&format!=='coff')fail('Windows requires COFF');const names=['prepare','save','relation','combine','mulstart','mulstep','divstart','divstep','slotmove','truth','boolsave','scalarop','checkaddr','writei','arrload','arrstore'],decl=[],objs=[],dispatch=[];let max=0;
 for(const [i,name] of names.entries()){
  const sym='trash_big_'+name,cf=path.join(dir,sym+(win?'.obj':'.o'));let r=compileCheckedObject(p.source,name,format,sym);max=Math.max(max,r.layout.words);
  if(r.layout.cells!==BASE+p.slots*SLOT)fail('Portable memory layout mismatch');
  if(format==='coff'&&!win){fs.writeFileSync(cf+'.coff',r.bytes);exec('objcopy',['-I','pe-x86-64','-O','elf64-x86-64',cf+'.coff',cf])}else fs.writeFileSync(cf,r.bytes);
  objs.push(cf);decl.push('extern int32_t '+(format==='coff'&&!win?'__attribute__((ms_abi)) ':'')+sym+'(int32_t*,uint32_t,uint32_t);');dispatch.push('case '+i+':return '+sym+'(s,'+r.layout.words+',50000);')
 }
 const preset=Array.from(prepareInput(p,Array(p.arity).fill('0')).entries()).filter(([,v])=>v!==0);
 const decimalDriver=String.raw`
static int decimal_in(const char *v,int32_t *a,int i32){
 int neg=0,n=0,j=0;uint32_t carry,x;size_t len;
 if(*v=='-'){neg=1;v++;}len=strlen(v);
 if(!len||len>1234)return 9;
 memset(a,0,257*sizeof(*a));
 for(size_t k=0;k<len;k++){
  if(v[k]<'0'||v[k]>'9')return 9;
  carry=(uint32_t)(v[k]-'0');
  for(j=1;j<=n;j++){x=(uint32_t)a[j]*10+carry;a[j]=(int32_t)(x&65535u);carry=x>>16;}
  if(carry){if(n==256)return 2;a[++n]=(int32_t)carry;}
 }
 if(i32){
  if(n>2)return 9;
  x=(uint32_t)a[1]|((uint32_t)a[2]<<16);
  if(x>(neg?2147483648u:2147483647u))return 9;
 }
 a[0]=neg?-n:n;return 0;
}
static void decimal_out(const int32_t *a){
 int n=a[0]<0?-a[0]:a[0],count=0;uint32_t x[256],chunks[310],carry,v;
 if(a[0]<0)putchar('-');
 if(!n){putchar('0');return;}
 for(int j=0;j<n;j++)x[j]=(uint32_t)a[j+1];
 while(n){
  carry=0;
  for(int j=n-1;j>=0;j--){v=carry*65536u+x[j];x[j]=v/10000u;carry=v%10000u;}
  chunks[count++]=carry;while(n&&x[n-1]==0)n--;
 }
 printf("%u",(unsigned)chunks[--count]);while(count)printf("%04u",(unsigned)chunks[--count]);
}
static int decimal_error(int st){
 const char *code=st==2?"BIGINT_LIMIT":st==5?"BIGINT_DIV_ZERO":st==6?"DIV_ZERO":st==7?"DIV_OVERFLOW":st==8?"BIGINT_BOUNDS":st==9?"BIGINT_ABI":"BIGINT_HANDLE";
 printf("{\"error\":\"%s\",\"code\":\"%s\"}\n",code,code);return 1;
}
`;
 const C=`#include <stdint.h>
#include <stdio.h>
#include <string.h>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
${decl.join('\n')}
static int budget=${MAXCALLS};
static int call(int f,int32_t*s,int a,int b){if(--budget<0)return 2;s[2]=a;s[3]=b;switch(f){${dispatch.join('\n')}default:return 1;}}
static const int plan[][4]={${p.plan.length?p.plan.map(s=>'{'+[s.op,s.a,s.b,s.out].join(',')+'}').join(','):'{0,0,0,0}'}};
${decimalDriver}
static const int32_t preset[][2]={${preset.length?preset.map(([i,v])=>'{'+i+','+v+'}').join(','):'{0,0}'}};
static const int param_i32[]={${p.paramTypes.length?p.paramTypes.map(t=>t==='i32'?1:0).join(','):'0'}};
int main(int argc,char **argv){
int textmode=argc>1;
#ifdef _WIN32
if(!textmode){_setmode(_fileno(stdin),_O_BINARY);_setmode(_fileno(stdout),_O_BINARY);}
#endif
int32_t input[${p.slots*SLOT}],mem[${max+2}],*s=mem+1,out[258]={0};int st=0,op,v,it;
if(textmode){
 if(strcmp(argv[1],"--decimal")||argc!=${p.arity}+2)return decimal_error(9);
 memset(input,0,sizeof(input));
 for(int i=0;i<${preset.length};i++)input[preset[i][0]]=preset[i][1];
 for(int i=0;i<${p.arity};i++){st=decimal_in(argv[i+2],input+i*257,param_i32[i]);if(st)return decimal_error(st);}
}else if(fread(input,sizeof(input),1,stdin)!=1)return 2;
memset(mem,0,sizeof(mem));mem[0]=mem[${max+1}]=0x12345678;memcpy(s+18+${BASE},input,sizeof(input));
for(int ip=0;ip<${p.plan.length};){
 int i=ip++;op=plan[i][0];if(--budget<0){st=2;break;}
 if(op==11){if(call(8,s,plan[i][1],plan[i][3])||s[0]){st=3;break;}continue;}
 if(op==12){if(call(9,s,plan[i][1],0)){st=3;break;}if(!s[0])ip=plan[i][3];continue;}
 if(op==13){ip=plan[i][3];continue;}
 if(op==14){st=3;break;}
 if(op==40){if(call(12,s,plan[i][1],plan[i][2])){st=3;break;}v=s[0];if(v<0){st=8;break;}if(call(13,s,plan[i][3],v)||s[0]){st=3;break;}continue;}
 if(op==41||op==42){if(call(op==41?14:15,s,plan[i][1],op==41?plan[i][3]:plan[i][2])){st=3;break;}if(s[0]){st=s[0];break;}continue;}
 if(call(0,s,plan[i][1],plan[i][2])||s[0]){st=3;break;}
 if(op>=20){if(call(11,s,op,plan[i][3])){st=3;break;}if(s[0]){st=s[0];break;}continue;}
 if(op>=5){if(call(2,s,op,0)){st=3;break;}v=s[0];if(call(10,s,plan[i][3],v)||s[0]){st=3;break;}continue;}
 if(call(op<2?3:op==2?4:6,s,op<2?op:op==4,0)){st=3;break;}v=s[0];it=0;
 while(v==1){if(++it>1024||budget<=0){v=2;break;}if(call(op==2?5:7,s,0,0)){v=3;break;}v=s[0];}
 if(v){st=v;break;}if(call(1,s,plan[i][3],0)||s[0]){st=3;break;}
}
if(budget<0)st=2;
if(mem[0]!=0x12345678||mem[${max+1}]!=0x12345678)return 7;
if(!st)memcpy(out+1,s+18+${BASE}+${p.result*SLOT},257*4);
if(textmode){
 if(st)return decimal_error(st);
 printf("{\\"value\\":${p.resultType==='big'?'\\"':''}");decimal_out(out+1);printf("${p.resultType==='big'?'\\"':''},\\"valueType\\":\\"${p.resultType}\\"}\\n");return 0;
}
out[0]=st;if(fwrite(out,sizeof(out),1,stdout)!=1)return 4;if(${p.persistCount}>0&&fwrite(s+18+${BASE+p.persistBase*SLOT},4,${p.persistCount*SLOT},stdout)!=${p.persistCount*SLOT})return 5;return 0;}`;
 const cf=path.join(dir,'driver.c'),exe=path.join(dir,'portable-big'+(win?'.exe':''));fs.writeFileSync(cf,C);
 if(win){const {cc,env}=getWindowsToolchain();exec(cc,['/nologo','/O2','/MT',cf,...objs,'/Fe:'+exe],{cwd:dir,env})}
 else exec('cc',['-O2',cf,...objs,'-Wl,-z,noexecstack','-o',exe]);
 function run(args,state){
  const input=prepareInput(p,args,state),out=exec(exe,[],{input:Buffer.from(input.buffer),timeout:30000});
  if(out.length!==(258+p.persistCount*SLOT)*4)fail('Invalid native output');
  let words=new Int32Array(out.buffer,out.byteOffset,258+p.persistCount*SLOT);
  if(state)state.set(words.subarray(258));
  status(words[0]);let exact=toDecimal(words.slice(1,258));return {value:p.resultType==='i32'?Number(exact):exact,valueType:p.resultType}
 }
 return {exe,call:args=>run(args),session(){let state=initialState(p);return {call:args=>run(args,state),reset(){state=initialState(p)}}}}

}
module.exports={lower,wasm,native,fromDecimal,toDecimal};
if(require.main===module)(async()=>{
 const [, ,file,fn,backend,...args]=process.argv;if(!file||!fn||!backend)fail('Usage: node src/bigint/portable.cjs source.trash fn js|selfhost|native [decimal arguments | --stdio | --build-exe output]');
 const p=lower(fs.readFileSync(file,'utf8'),fn);let dir;
 try{
  let built;if(backend==='native'){dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-portable-big-'));built=native(p,dir)}else built=await wasm(p,backend);
  if(args.length===2&&args[0]==='--build-exe'){
   if(backend!=='native')fail('--build-exe requires native backend');
   const target=path.resolve(args[1]);fs.copyFileSync(built.exe,target,fs.constants.COPYFILE_EXCL);if(process.platform!=='win32')fs.chmodSync(target,0o755);
   console.log(JSON.stringify({executable:target,entry:fn,arity:p.arity,valueType:p.resultType,argumentMode:'--decimal'}));
  }else if(args.length===1&&args[0]==='--stdio'){
   const session=built.session(),rl=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
   for await(const line of rl){try{const q=JSON.parse(line);if(q&&q.op==='reset'){session.reset();console.log(JSON.stringify({ok:true,reset:true}))}else{if(!q||!Array.isArray(q.args))fail('Expected JSON args array','BIGINT_ABI');console.log(JSON.stringify(await session.call(q.args)))}}catch(e){console.log(JSON.stringify({error:e.message,code:e.code}))}}
  }else console.log(JSON.stringify(await built.call(args)));
 }finally{if(dir)fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(JSON.stringify({error:e.message,code:e.code}));process.exitCode=1});
