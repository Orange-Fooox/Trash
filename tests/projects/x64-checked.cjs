'use strict';
const {compileCheckedObject:compile} = require('../../x64.cjs');
const T = require('../../compiler.js');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {execFileSync:exec} = require('node:child_process');

const source = `
@a[9];@b[3]
$div(x,y){^x/y}
$rem(x,y){^x%y}
$touch:t(x){b[0]=b[0]*10+x;^x}
$mix(x,y,z){^x*100+y*10+z}
$order(x){^mix(t(1),mix(t(2),t(3),x),t(4))}
$logic(x,y){^((x&&t(y))||(y&&1/x))*5}
$put(i,v){a[i]=t(v);^a[i]}
$opsmem(i,v){a[i]+=v;a[i]-=2;a[i]*=3;a[i]/=v;a[i]%=7;a[i]++;a[i]--;^a[i]}
$mut(v){a[0]=7;^v}
$compound(v){a[t(0)]+=mut(v);^a[0]}
$inc(i,n){~n{a[i]+=3;i++}^i}
$helpers(x,y){^clamp_i32(x,-1,y)+min_i32(x,y)+max_i32(y,x)+abs_i32(x)}
$read(i){^a[i]}
$reset(i,n){^clear(a,i,n)}
$prefix(n){^zero(a,n)}
$total(i,n){^sum_i32(a,i,n)}
$walk(n){@i=0;~n{a[i]=i+1;i++}^i}
$spin(n){@i=0;&i<n{b[2]=b[2]+1;i++}^i}
$nested(n,m){@x=0;~n{~m{x+=1;?x>3{^x}}}^x}
$limit(){&1{}^0}
$wide(a1,a2,a3,a4,a5,a6,a7,a8,a9,a10,a11,a12,a13,a14,a15,a16){^a1+a16}
$ops(x,y){^bxor(shl(x,y),ushr(y,x))+shr(x,y)+bor(x,y)-band(x,y)}
$fill(i,n,v){~n{a[i]=v;i++}^i}
$fillidx(i,n){~n{a[i]=i;i++}^i}
$fillb(i,n){~n{b[i]=19;i++}^i}
$fast(x){^bxor(9381*x+27,x/8-x/1024)+band(x,7)-bor(x,32)}
$shift(x){^shr(x,39)+ushr(x,33)-shl(x,32)+(x<23)-(x==0)}
$power(x){^x/1+x/2+x/1073741824+x/3+x%4}
$nest(x){a[1]=x;^sum_i32(a,zero(b,0)-1,t(1)+1)}
`;
const names = T.parse(source).functions.map(f=>f.name);

function rejectUnsupported() {
  const bad=['$f(x){^f(x)}','$f(){^g()}$g(){^f()}','$f(){>1;^0}',
    '$f(x:f64){^trunc_i32(x)}','@a[4];$f(){^copy(a,1,0,2)}',
    Array.from({length:34},(_,i)=>'$f'+i+'(){^'+(i?'f'+(i-1)+'()':'0')+'}').join('')+'$f(){^f33()}'];
  for(const src of bad) assert.throws(()=>compile(src,'f','elf'),/Unsupported checked x64/);
  assert.throws(()=>compile(source,'div','elf','bad name'),/symbol/);
  assert.throws(()=>compile(source,'none','coff'),/Unknown/);
  assert.throws(()=>compile(source,'div','win'),/elf or coff/);
}

async function inputs() {
  const {exports:e}=await T.createRuntime(T.compile(source).bytes);
  const words=new Int32Array(e.memory.buffer,0,12);
  const rows=[];
  function add(fn,args,fuel=50000) {
    words.set([2147483647,8,4,17,0,-2,9,91,-2147483648,0,0,0]);
    e.__fuel.value=fuel;
    let value=0,status=0;
    try {value=e[fn](...args)}
    catch (err) {
      assert(err instanceof WebAssembly.RuntimeError);
      status=e.__fuel.value<0?2:({
        'unreachable':3,'divide by zero':4,'remainder by zero':4,'divide result unrepresentable':5
      })[err.message];
      assert(status,'unexpected WASM trap: '+err.message);
    }
    rows.push(names.indexOf(fn),fuel,...args,...Array(16-args.length).fill(0),
      status,value,Math.max(0,e.__fuel.value),...words);
  }
  let seed=531;
  const next=()=>seed=(Math.imul(1664525,seed)+1013904223)|0;
  const edge=[-2147483648,-999,-32,-1,0,1,2,31,32,2147483647];
  for(let i=0;i<2048;i++){
    const x=i<100?edge[i%10]:next(), y=i<100?edge[Math.floor(i/10)]:next();
    for(const f of ['div','rem','logic','ops']) add(f,[x,y]);
  }
  for (const x of [...edge,-1025,-1024,-1023,-9,-8,-7,1073741824]) {
    for(const f of ['fast','shift','power']) add(f,[x]);
  }
  for(const i of [-2147483648,-1,0,1,4,7,8,9,2147483647])
    for(const n of [-1,0,1,2,3,4,5,7,8,9,10,16667,2147483647])
      for(const fuel of [1,3,5,7,9,14,15,16,17,26,27,28,29,30,50000]){
        add('fill',[i,n,-1987623401],fuel);
        add('fillidx',[i,n],fuel);
        add('fillb',[i,n],fuel);
      }
  for (const i of edge.concat([3,7,8,9,10])) {
    for (const n of [-1,0,1,2,8,9,10,2147483647]) {
      for (const f of ['reset','total','nested']) add(f,[i,n],100);
    }
    for(const f of ['read','order','walk','spin','prefix','nest']) add(f,[i],100);
    add('put',[i,-200]);
  }
  for(let fuel=0;fuel<=48;fuel++) {
    for(const [f,a] of [['limit',[]],['walk',[8]],['spin',[9]],['order',[1]],
                        ['reset',[1,8]],['prefix',[8]],['total',[1,8]],['nested',[3,3]]]) add(f,a,fuel);
  }
  add('wide',Array.from({length:16},(_,i)=>i+1));
  for(const x of edge) for(const y of edge) {
    add('helpers',[x,y]); add('opsmem',[x,y]); add('compound',[y]);
  }
  for (let n=0;n<=10;n++)for(let fuel=0;fuel<=40;fuel++)add('inc',[0,n],fuel);
  return Int32Array.from(rows);
}

function check(format,dir,tests) {
  const win=process.platform==='win32';
  const objects=[],prototypes=[],cases=[],sizes=[];
  let words=0;
  for(const [i,f] of names.entries()) {
    const sym='checked_'+f, out=path.join(dir,sym+(win?'.obj':'.o'));
    const {bytes,layout}=compile(source,f,format,sym);
    assert(bytes.equals(compile(source,f,format,sym).bytes));
    assert.equal(layout.cells,12);
    assert.equal(layout.arity,T.parse(source).functions[i].params.length);
    words=Math.max(words,layout.words);sizes.push(layout.words);
    if(format==='coff'&&!win) {
      fs.writeFileSync(out+'bj',bytes);
      exec('objcopy',['-I','pe-x86-64','-O','elf64-x86-64',out+'bj',out]);
    } else fs.writeFileSync(out,bytes);
    objects.push(out);
    prototypes.push('extern int32_t '+(format==='coff'&&!win?'__attribute__((ms_abi)) ':'')+sym+'(int32_t*,uint32_t,uint32_t);');
    cases.push('case '+i+':return '+sym+'(s,n,budget);');
  }
  const host=`#include <stdio.h>
#include <stdint.h>
#include <string.h>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
${prototypes.join('\n')}
static int invoke(int f,int32_t *s,unsigned n,unsigned budget) {
  switch(f){${cases.join('\n')}default:return -1;}
}
static const int32_t initial[12]={2147483647,8,4,17,0,-2,9,91,-2147483647-1,0,0,0};
static const unsigned sizes[]={${sizes.join(',')}};
int main(void){
#ifdef _WIN32
  _setmode(_fileno(stdin),_O_BINARY);
#endif
  int32_t row[33],mem[${words+2}],*s=mem+1,prior[${words+2}];
  int count=0;
  while(fread(row,sizeof(row),1,stdin)==1) {
    int f=row[0]; unsigned n=sizes[f];
    memset(mem,0x5A,sizeof(mem));
    memcpy(s+2,row+2,16*sizeof(int32_t));
    memcpy(s+18,initial,sizeof(initial));
    memcpy(prior,mem,sizeof(mem));
    if(invoke(f,NULL,n,1)!=1 || invoke(f,s,n-1,1)!=1 ||
       invoke(f,s,n,50001)!=1 || invoke(f,s,n,UINT32_MAX)!=1 ||
       memcmp(prior,mem,sizeof(mem))) return 2;
    int status=invoke(f,s,n,row[1]);
    if(status!=row[18] || (!status && s[0]!=row[19]) || (status && s[0]!=prior[1]) ||
       s[1]!=row[20] || memcmp(s+18,row+21,12*sizeof(int32_t)) ||
       memcmp(s+2,row+2,16*sizeof(int32_t)) || mem[0]!=prior[0] || s[n]!=prior[n+1]) {
      fprintf(stderr,"row=%d fn=%d fuel=%d status=%d/%d value=%d/%d remaining=%d/%d\\n",
              count,f,row[1],status,row[18],s[0],row[19],s[1],row[20]);
      return 3;
    }
    count++;
  }
  printf("%d",count);
  return 0;
}`;
  const exe=path.join(dir,'test-'+format+(win?'.exe':'')),main=exe+'.c';
  fs.writeFileSync(main,host);
  if(win) exec('cl',['/nologo','/O2','/MT',main,...objects,'/Fe:'+exe],{cwd:dir});
  else exec('cc',['-O2','-Wall','-Wextra',main,...objects,'-Wl,-z,noexecstack','-o',exe]);
  const n=Number(exec(exe,[],{input:Buffer.from(tests.buffer),timeout:15000}));
  assert.equal(n,tests.length/33);
  console.log('PASS',format,n,'checks, trap status, retained writes, arguments, fuel and guard words');
}
async function main() {
  rejectUnsupported();
  const tests=await inputs(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-x64-checked-'));
  try {for(const format of process.platform==='win32'?['coff']:['elf','coff']) check(format,dir,tests)}
  finally {fs.rmSync(dir,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
