'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const root=__dirname;
function sha(bytes){return crypto.createHash('sha256').update(bytes).digest('hex')}
async function makeCompiler(bytes) {
  let ins;const ret=await WebAssembly.instantiate(bytes,{trash:{number(){throw Error('Compiler emitted diagnostic output')},text(){throw Error('Compiler emitted unexpected text')}}});ins=ret.instance??ret;
  assert.equal(typeof ins.exports.build,'function');assert(ins.exports.memory instanceof WebAssembly.Memory);
  ins.exports.__fuel.value=1000;
  const capacity=typeof ins.exports.source_capacity==='function'?ins.exports.source_capacity():40000;
  if(![40000,80000].includes(capacity)||(capacity+1000000)*4>ins.exports.memory.buffer.byteLength)throw Error('Invalid bootstrap capacity');
  return function compile(s){const b=Buffer.from(s,'utf8');if(!b.length||b.length>capacity)throw Error('Source exceeds bootstrap limit: '+capacity+' bytes');
    const mem=new Int32Array(ins.exports.memory.buffer);mem.set(b,0);
    ins.exports.__fuel.value=2_000_000_000;const n=ins.exports.build(b.length);if(n<0){const byte=Math.max(0,ins.exports.errpos());const prefix=b.subarray(0,byte).toString('utf8'),lines=prefix.split('\n');const e=new Error('Trash error '+(-n)+' at '+lines.length+':'+(lines.at(-1).length+1)+' (byte '+byte+')');e.line=lines.length;e.column=lines.at(-1).length+1;throw e;}
    if(n<8||n>1_000_000)throw Error('Invalid output length '+n);
    const out=Uint8Array.from(mem.subarray(capacity,capacity+n));assert(WebAssembly.validate(out),'Bootstrap emitted invalid WASM');
    return out;
  };
}
async function run(bytes,fn='run',args=[],fuel=50000){if(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).some(i=>i.module==='trash'&&i.name.startsWith('big_'))){const rt=await require('../compiler.js').createRuntime(bytes,{maxSteps:fuel});const {value,output}=rt.call(fn,...args);return {value,output}}let inst,output=[];const ret=await WebAssembly.instantiate(bytes,{trash:{number(x){output.push(String(x))},number_f64(x){output.push(Object.is(x,-0)?'-0':String(x))},text(p,n){output.push(new TextDecoder().decode(new Uint8Array(inst.exports.memory.buffer,p,n)))}}});inst=ret.instance??ret;inst.exports.__fuel.value=fuel;const value=inst.exports[fn](...args);return {value,output}}
module.exports={makeCompiler,run,sha};
if(require.main===module)(async()=>{const source=fs.readFileSync(path.join(root,'compiler.trash'),'utf8').replace(/\r\n/g,'\n'),stage0=require(process.env.TRASH_STAGE0 || '../compiler.js'),seed=stage0.compile(source,{skipCompact:true,limits:{sourceUnits:80000,lexerTokens:64000,functions:448}}).bytes;
const c0=await makeCompiler(seed),t=performance.now(),s1=c0(source);console.log('stage1 bytes',s1.length,'ms',performance.now()-t,'sha',sha(s1));
const c1=await makeCompiler(s1),s2=c1(source);console.log('stage2 bytes',s2.length,'sha',sha(s2));assert.deepEqual(s1,s2);
const c2=await makeCompiler(s2),s3=c2(source);assert.deepEqual(s2,s3);
console.log('SELF-HOST FIXED POINT PASS',sha(s3));
fs.writeFileSync(path.join(root,'compiler.wasm'),s2);fs.writeFileSync(path.join(root,'compiler.wasm.b64'),Buffer.from(s2).toString('base64')+'\n');
const samples=[['$f(a){^a*3+4};>f(17)','run',[],['55']],['@x=0;~10{x=x+1}>x','run',[],['10']],['@a[8];$f(x){a[3]=x;^a[3]};>f(9)','run',[],['9']],['$f(x){?x>3{^x*2}:{^0-x}};>f(5);>f(1)','run',[],['10','-1']],['$g(a){^f(a)+1};$f(x){^x*x};>g(4)','run',[],['17']],['@x=0;&x<7{x=x+1}>x','run',[],['7']],['>0&&1/0;>1||1/0','run',[],['0','1']]];
for(const [s,f,a,o] of samples){let p=c2(s),r=await run(p,f,a),q=await run(stage0.compile(s,{skipCompact:true}).bytes,f,a);assert.deepEqual(r,q);assert.deepEqual(r.output,o);console.log('PASS',s)}
for(const s of ['@x=;','@x=1;>y','@a[1];>a[1]','$f(x){^x};>f()']){if(s.includes('a[1];>')){await assert.rejects(()=>run(c2(s)));}else assert.throws(()=>c2(s));console.log('REJECT',s)}
const trio=['let score=0; repeat 10 {score=score+3;} if score==30 { print "OK" } else {print "NO"};print score','пусть очки=0; повтори 10 {очки=очки+3;} если очки==30 {печать "OK"} иначе {печать "NO"};печать очки','变量 分数=0; 重复 10 {分数=分数+3;} 如果 分数==30 {输出 "OK"} 否则 {输出 "NO"};输出 分数'];
for(const s of trio){assert.deepEqual((await run(c2(s))).output,['OK','30']);}
assert.deepEqual(c2(trio[0]),c2(trio[1]));assert.deepEqual(c2(trio[0]),c2(trio[2]));console.log('PASS 3 languages: exact WASM bytes');
const extras=['> "Привет 👋"; > "строка\\nдве"; > "\\uD83D\\uDE00"','create variable x with value 2;increase x by 4;print x','создай переменную х со значением 10;увеличь х на 5;выведи х','创建变量 分 值为 3;增加 分 4;输出 分','$hello:h(a){^a*2};>h(9)','@x=2;x++;x--;x*=4;x+=8;x/=2;x%=5;>x','@x=2;>--x','@x=0;~3{~4{x=x+1}} >x'];
for(const s of extras){assert.deepEqual(await run(c2(s)),await run(stage0.compile(s,{skipCompact:true}).bytes),s);console.log('PASS compatibility',s);}
for(const s of ['@x=1;?1{@y=2}', '> "bad\\q"','> "unterminated','@x=2147483648','@x=1;@x=2'])assert.throws(()=>c2(s),s);
for(let i=1;i<=200;i++){const s='@a='+i+';@b='+((i*7)%31)+';@x=0;~'+(i%11)+'{x=x+a*b;} >x';assert.deepEqual(await run(c2(s)),await run(stage0.compile(s,{skipCompact:true}).bytes),s)}
await assert.rejects(()=>run(c2('@x=0;&1{x=x+1}'),'run',[],1000));
assert.equal((await run(c2('$f(a){^a*3+4};>f(19)'))).output[0],'61');
let e;try{c2('@x=1;\n@broken=;')}catch(x){e=x}assert.equal(e.line,2);
console.log('PASS 200 randomized; changed input, line diagnostics, checked bounds, invalid syntax, loop fuel');
console.log('ALL PASS')})().catch(e=>{console.error(e.stack);process.exitCode=1});
