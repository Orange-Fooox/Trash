'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{execFileSync:exec}=require('node:child_process'),{compileCheckedObject:compile}=require('../x64.cjs');
const {getWindowsToolchain}=require('../native.cjs');
const source=fs.readFileSync(path.join(__dirname,'../lib/bigint/limbs.trash'),'utf8'),MAX=(1n<<4096n)-1n;
function limbs(x){let v=x<0n?-x:x,l=[];while(v){l.push(Number(v&65535n));v>>=16n}return [x<0n?-l.length:l.length,...l,...Array(256-l.length).fill(0)]}
let rows=[],n=0;
function add(a,b){const cmp=a<b?-1:a>b?1:0;let row=[...limbs(a),...limbs(b),cmp];for(const v of [a+b,a-b,a*b]){let overflow=v>MAX||v<-MAX;row.push(overflow?2:0,...limbs(overflow?99n:v))}for(const v of b===0n?[null,null]:[a/b,a%b])row.push(v===null?5:0,...limbs(v===null?99n:v));rows.push(...row);n++}
for(let a of [0n,1n,-1n,65535n,65536n,-65536n,MAX,-MAX])for(let b of [0n,1n,-1n,65535n,65536n,-65536n,MAX,-MAX])add(a,b);
let seed=971n;const rand=()=>seed=BigInt.asUintN(64,seed*6364136223846793005n+1n);
for(let i=0;i<80;i++){let a=rand()<<(BigInt(i%63)*64n)|rand(),b=rand()<<(BigInt((i*3)%32)*64n)|rand();if(i%2)a=-a;if(i%3)b=-b;add(a,b)}
add((1n<<2048n)-1n,(1n<<2048n)-1n);add(1n<<2048n,1n<<2048n);
const input=Buffer.from(Int32Array.from(rows).buffer),dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-limb-native-')),win=process.platform==='win32';
try{for(const format of win?['coff']:['elf','coff']){
 let names=['compare','combine','mulstart','mulstep','divstart','divstep'],objs=[],decl=[],calls=[],words=0;
 for(const f of names){let sym='limb_'+f,obj=path.join(dir,sym+(win?'.obj':'.o'));let r=compile(source,f,format,sym);words=Math.max(words,r.layout.words);assert.equal(r.layout.cells,1807);if(format==='coff'&&!win){fs.writeFileSync(obj+'bj',r.bytes);exec('objcopy',['-I','pe-x86-64','-O','elf64-x86-64',obj+'bj',obj])}else fs.writeFileSync(obj,r.bytes);objs.push(obj);decl.push('extern int32_t '+(format==='coff'&&!win?'__attribute__((ms_abi)) ':'')+sym+'(int32_t*,uint32_t,uint32_t);');calls.push('case '+(calls.length)+':return '+sym+'(s,'+r.layout.words+',50000);')}
 const code=`#include <stdio.h>
#include <stdint.h>
#include <string.h>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
${decl.join('\n')}
static int call(int f,int32_t*s){switch(f){${calls.join('\n')}default:return -1;}}
static void initout(int32_t*s){memset(s+18+514,0,257*4);s[18+514]=1;s[18+515]=99;}
int main(void){
#ifdef _WIN32
_setmode(_fileno(stdin),_O_BINARY);
#endif
int32_t r[1805],mem[${words+2}],*s=mem+1;int n=0;
while(fread(r,sizeof(r),1,stdin)==1){
 memset(mem,0,sizeof(mem));mem[0]=0x12345678;mem[${words+1}]=0x12345678;memcpy(s+18,r,514*4);
 if(call(0,s)||s[0]!=r[514])return 2;
 for(int k=0;k<2;k++){initout(s);s[2]=k;if(call(1,s)||s[0]!=r[515+258*k]||memcmp(s+18+514,r+516+258*k,257*4)){fprintf(stderr,"add/sub row %d op %d\\n",n,k);return 3;}}
 initout(s);if(call(2,s))return 4;int it=0;while(s[0]==1){if(++it>256||call(3,s))return 5;}
 if(s[0]!=r[1031]||memcmp(s+18+514,r+1032,257*4)){fprintf(stderr,"mul row %d\\n",n);return 6;}
 for(int k=0;k<2;k++){initout(s);s[2]=k;if(call(4,s))return 8;int it=0;while(s[0]==1){if(++it>1024||call(5,s))return 9;}if(s[0]!=r[1289+258*k]||memcmp(s+18+514,r+1290+258*k,257*4)){fprintf(stderr,"div/rem row %d op %d\\n",n,k);return 10;}}
 if(mem[0]!=0x12345678||mem[${words+1}]!=0x12345678)return 7;n++;
}printf("%d",n);return 0;}`;
 const exe=path.join(dir,'driver-'+format+(win?'.exe':'')),cf=exe+'.c';fs.writeFileSync(cf,code);
 if(win){const {cc,env}=getWindowsToolchain();exec(cc,['/nologo','/O2','/MT',cf,...objs,'/Fe:'+exe],{cwd:dir,env});}else exec('cc',['-O2',cf,...objs,'-Wl,-z,noexecstack','-o',exe]);
 assert.equal(Number(exec(exe,[],{input,timeout:30000})),n);console.log(JSON.stringify({format,actualNativeCases:n,exactOperations:n*6,guardWords:true}));
 }}finally{fs.rmSync(dir,{recursive:true,force:true})}
