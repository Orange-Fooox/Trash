'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const T=require('../../../compiler.js'), {compileCheckedObject}=require('../../../x64.cjs');
const translate=require('../mirror.cjs');
const {source}=require('../../../examples/native-world/reference.cjs');
const blood=process.env.BLOOD||'blood', rustc=process.env.RUSTC||'rustc', cc=process.env.CC||'cc';
const endpoints=['reset','insert','contacts','integrate','terrain','blocks'];

// Generate offsets and signatures from the actual Trash ABI, including scratch
// capacity. The native host only owns batching, timing and comparisons.
function native(cwd,ast,hits) {
  const output=(file,data)=>fs.writeFileSync(path.join(cwd,file),data);
  const constants={CELLS:ast.cells,...Object.fromEntries(ast.arrays.map(a=>[a.name.toUpperCase(),a.base/4]))};
  output('layout.rs',Object.entries(constants).map(([k,v])=>'const '+k+': usize = '+v+';').join('\n'));
  fs.copyFileSync(path.join(__dirname,'world.rs'),path.join(cwd,'world.rs'));
  execFileSync(rustc,['--edition=2021','--crate-type=staticlib','-C','opt-level=3','-C','panic=abort',
    'world.rs','-o','rust.a'],{cwd});
  const {objects,sizes}=objectsFor(cwd,ast,hits,'elf',false);
  execFileSync(cc,['-O3','-Wall','-Wextra','-std=c11','-I.',path.join(__dirname,'host.c'),...objects,
    'rust.a','blood.a','-lm','-ldl','-pthread','-Wl,-z,noexecstack','-o','native'],{cwd});
  return sizes;
}
function objectsFor(cwd,ast,hits,format,pair) {
  const output=(file,data)=>fs.writeFileSync(path.join(cwd,file),data);
  const dispatch=[],objects=[];
  let words=0,codeBytes=0,baselineBytes=0;
  for(const fn of endpoints){
    const {bytes,layout}=compileCheckedObject(source,fn,format,'trash_'+fn);
    const old=compileCheckedObject(source,fn,format,'plain_'+fn,{optimize:false});
    assert.equal(layout.cells,ast.cells);assert.equal(layout.data,18);
    assert.deepEqual(old.layout.arrays,layout.arrays);
    output('plain_'+fn+'.o',old.bytes);objects.push('plain_'+fn+'.o');
    baselineBytes+=old.bytes.length;words=Math.max(words,old.layout.words);
    words=Math.max(words,layout.words);
    output(fn+'.o',bytes);objects.push(fn+'.o');codeBytes+=bytes.length;
    const args=Array.from({length:layout.arity},(_,i)=>'a'+i);
    const decl=args.map(a=>'int32_t '+a).join(', '),names=args.join(', ');
    dispatch.push(`extern int32_t trash_${fn}(int32_t *,uint32_t,uint32_t);
extern int32_t plain_${fn}(int32_t *,uint32_t,uint32_t);
${pair?'':'extern int32_t rust_'+fn+'(int32_t *, '+decl+');'}
static inline int32_t run_${fn}(enum engine which, ${decl}) {
${pair?'':`    if (which == RUST) return rust_${fn}(data, ${names});
    if (which == BLOOD) return ${fn}(data, CELLS, ${names});`}
    ${args.map((a,i)=>'state['+(layout.args+i)+']='+a+';').join(' ')}
    int status=which==PLAIN ? plain_${fn}(state, WORDS, 50000) : trash_${fn}(state, WORDS, 50000);
    if (status) fail("Trash ${fn}");
    return state[0];
}`);
  }
  output('dispatch.h',`enum { CELLS=${ast.cells}, WORDS=${words} };
static int32_t state[WORDS], *const data=state+18;
static const int expected_hits[4]={${hits.join(',')}};
`+dispatch.join('\n'));
  return {objects,sizes:{optimized:codeBytes,baseline:baselineBytes}};
}
function wasm(bytes,ast,isBlood){
  const e=new WebAssembly.Instance(new WebAssembly.Module(bytes),{trash:{number:assert.fail,text:assert.fail}}).exports;
  e.__wasm_call_ctors?.();
  const n=ast.cells,ptr=isBlood?e.blood_alloc(n*4,16):0;
  if(isBlood)assert(ptr>0);
  const f=Object.fromEntries(endpoints.map(name=>[name,isBlood?e[name].bind(null,ptr,n):e[name]]));
  return {f,memory:new Int32Array(e.memory.buffer,ptr,n)};
}
function build(cwd,hits){
  if(process.arch!=='x64'||process.platform!=='linux')throw Error('Benchmark host requires x64 Linux');
  const {ast,bytes}=T.verifyPack(source,{autoFuel:true});
  for(const [name,data] of Object.entries(translate(source,'simulation','insert'))){
    assert.equal(fs.readFileSync(path.join(__dirname,'../scale/simulation',name),'utf8'),data,'stale '+name);
    fs.writeFileSync(path.join(cwd,name),data);
  }
  const compile=args=>execFileSync(blood,['build','simulation.w_insert','--release','--opt','3',...args],
    {cwd,env:{...process.env,BLOOD_CPU:'generic'}});
  compile(['--emit','staticlib','--emit-header','blood_world.h','-o','blood.a']);
  compile(['--target','wasm32-unknown-unknown','--emit','cdylib','-o','blood.wasm']);
  const bloodBytes=fs.readFileSync(path.join(cwd,'blood.wasm'));
  const trashObjectBytes=native(cwd,ast,hits);
  const version=cmd=>execFileSync(cmd,['--version'],{encoding:'utf8'}).trim().split('\n')[0];
  return {ast,trashWasm:wasm(bytes,ast,false),bloodWasm:wasm(bloodBytes,ast,true),
    buildInfo:{blood:version(blood),rust:version(rustc),cc:version(cc),clang:version(process.env.BLOOD_CC||'clang'),
      wasmLd:version(process.env.BLOOD_WASM_LD||'wasm-ld'),trashObjectBytes,
      wasmBytes:{trash:bytes.length,blood:bloodBytes.length}}};
}
module.exports={build,source,objectsFor};
