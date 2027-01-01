'use strict';
const assert=require('node:assert/strict');
const T=require('../compiler.js');
const {request}=require('../trash-cli.cjs');

function fail(src){
 try{T.compile(src)}catch(e){assert(e instanceof T.TrashError,src);return e}
 assert.fail('Accepted '+src);
}

(async()=>{
 // INT_MIN is writable and packs to the same WASM.
 const minLit=T.verifyPack('>-2147483648');
 assert.deepEqual((await T.run(minLit.bytes)).output,['-2147483648']);
 assert.equal((await T.createRuntime(T.verifyPack('$lo(){^-2147483648}').bytes)).call('lo').value,-2147483648);
 fail('>2147483648');
 fail('@x=2147483648');

 // Broader f64 literals that agents commonly emit.
 for(const [src,want] of [
  ['@x:f64=1.;>trunc_i32(x)',1],
  ['@x:f64=.5;>trunc_i32(x+x)',1],
  ['@x:f64=1e1;>trunc_i32(x)',10],
  ['@x:f64=1.e1;>trunc_i32(x)',10],
  ['@x:f64=.5e1;>trunc_i32(x)',5]
 ]){
  const r=T.verifyPack(src);
  assert.equal((await T.run(r.bytes)).output[0],String(want),src);
 }
 fail('@x:f64=1e999');

 // Block comments do not change a program and keep line numbers.
 const commented=T.verifyPack('/* шапка\n   ещё */\n>2+3');
 assert.deepEqual((await T.run(commented.bytes)).output,['5']);
 const closed=fail('>1\n/* open');
 assert.equal(closed.line,2);
 const skewed=fail('/*c*/ >missing');
 assert.equal(skewed.column,8);
 assert.match(fail('/*/').message,/Незакрытый комментарий/);

 // i32 abs/min/max: total, packable, INT_MIN stays INT_MIN for abs.
 const nums=T.verifyPack('$clip(x,lo,hi){^min_i32(hi,max_i32(lo,x))}$mag(x){^abs_i32(x)}');
 const rt=await T.createRuntime(nums.bytes);
 assert.equal(rt.call('clip',15,0,10).value,10);
 assert.equal(rt.call('clip',-3,0,10).value,0);
 assert.equal(rt.call('clip',4,0,10).value,4);
 assert.equal(rt.call('mag',-9).value,9);
 assert.equal(rt.call('mag',-2147483648).value,-2147483648);
 fail('$abs_i32(x){^x}');
 fail('>min_i32(1)');
 fail('>min_i32(1.0,2)');

 // Diagnostics stay in Russian and keep TYPE/NAME details for the AI shell.
 const type=fail('@x:i32=1.5');
 assert.match(type.message,/Несовпадение типов/);
 assert.deepEqual([type.details.code,type.details.want,type.details.got],['TYPE','i32','f64']);
 assert.equal((await T.run(T.verifyPack('>true;>false;>истина;>ложь').bytes)).output.join(','),'1,0,1,0');
 assert.equal((await T.run(T.verifyPack('>0x10;>-0x80000000').bytes)).output.join(','),'16,-2147483648');
 fail('>0x80000000');
 assert.deepEqual((await T.run(T.verifyPack('@x=-9;>x/8;>x%8').bytes)).output,['-1','-1']);
 assert.deepEqual((await T.run(T.verifyPack('@x=-1;?x>=0{>1}:{>x%8}').bytes)).output,['-1']);
 assert.deepEqual((await T.run(T.verifyPack('@x=63;?x<0||x>=64{>0}:{>x/8;>x%8}').bytes)).output,['7','7']);
 {
  const chain=T.verifyPack('$sign(x){if x<0 {return -1} else if x>0 {return 1} else {return 0}}');
  const fn=await T.createRuntime(chain.bytes);
  assert.equal(fn.call('sign',-4).value,-1);
  assert.equal(fn.call('sign',0).value,0);
  assert.equal(fn.call('sign',9).value,1);
 }
 {
  const arr=T.verifyPack('@a[4];@i=0;a[i]+=5;a[i]++;a[1]=3;a[1]*=4;>a[0];>a[1]');
  assert.deepEqual((await T.run(arr.bytes)).output,['6','12']);
 }
 {
  // Fast loops, a bounded fuel counter, and a right-hand side that reuses scratch locals.
  const guarded=T.verifyPack('@a[8];@w[4];$f(x){@s=0;~8{s=s+min_i32(x,3)}^s}$g(){@i=0;~8{a[i]=4;i++}i=0;~8{a[i]+=1;i++}^a[0]+a[7]}$h(){a[1]=7;a[0]+=wwrite(w,0,1,1,5);^a[0]*100+a[1]}$k(){@lo=0;?1{lo=20}:{}a[0]=42;^a[clamp_i32(0,lo,100)]}');
  const fn=await T.createRuntime(guarded.bytes);
  assert.equal(fn.call('f',9).value,24);
  assert.equal(fn.call('g').value,10);
  assert.equal(fn.call('h').value,507);
  try{fn.call('k');assert.fail('clamp index')}catch(e){assert.match(String(e.message),/unreachable|границ|памят/i)}
 }
 {
  // A false && or !(||) path must not keep the true-path bounds.
  const paths=T.verifyPack('@a[8];$f(x){a[0]=42;?x>=0&&x<8{^1}:{^a[x]}}$g(x){?x>=0&&x<8{^1}^x%8}$h(x){a[0]=42;?!(x<0||x>=8){^1}:{^a[x]}}');
  const fn=await T.createRuntime(paths.bytes);
  assert.equal(fn.call('g',-1).value,-1);
  for(const name of ['f','h']){
   try{fn.call(name,-1);assert.fail(name)}catch(e){assert.match(String(e.message),/unreachable/)}
  }
  T.compile('$p(n){^p(n)}$q(x){?p(x){^1}^0}');
  T.compile('$r(n){^s(n)}$s(n){^r(n)}$t(x){?r(x){^1}^0}');
  T.compile('$p(n){^p(n)}$q(x){&p(x){x=0}^x}');
 }
 {
  // Inlined three-argument functions keep parameters in temp+1..temp+3.
  const held=T.verifyPack('$lo(a,b,c){^min_i32(a,b)+c}$hi(a,b,c){^max_i32(a,b)+c}$cl(a,b,c){^clamp_i32(a,0,10)+c}');
  const fn=await T.createRuntime(held.bytes);
  assert.equal(fn.call('lo',4,9,20).value,24);
  assert.equal(fn.call('hi',4,9,20).value,29);
  assert.equal(fn.call('cl',4,0,20).value,24);
 }
 assert.equal((await T.createRuntime(T.verifyPack('$c(x){^clamp_i32(x,0,10)}').bytes)).call('c',15).value,10);
 assert.match(fail('@a[2];>a').message,/индекс/);
 assert.match(fail('$f(){^1}>f').message,/вызывать/);
 assert.match(fail('for i<3 { }').message,/цикла for/);
 assert.equal(fail('>min(1,2)').details.suggest,'min_i32');
 assert.equal(fail('>clamp(1,0,2)').details.suggest,'clamp_i32');
 assert.match(fail('fn a(x:float){return 1}').message,/Неизвестный тип/);
 assert.match(fail('@x:f64=1e999').message,/конечным/);

 // Host-facing runtime traps are translated without losing RuntimeError.
 const div=await T.createRuntime(T.compile('>1/0').bytes);
 try{div.call('run');assert.fail('expected trap')}catch(e){
  assert.equal(T.explainRuntime(e).message,'Деление на ноль');
  assert(e instanceof WebAssembly.RuntimeError);
 }
 const rem=await T.createRuntime(T.compile('>1%0').bytes);
 try{rem.call('run');assert.fail('expected trap')}catch(e){
  assert.equal(T.explainRuntime(e).message,'Остаток от деления на ноль');
 }

 const cli=await request({action:'run',source:'@x:f64=2.5e1;>trunc_i32(x)'});
 assert.deepEqual(cli.output,['25']);
 const ints=await request({action:'run',source:'>max_i32(-3,abs_i32(-8))'});
 assert.deepEqual(ints.output,['8']);

 console.log(JSON.stringify({status:'PASS_IMPROVEMENTS',intMin:true,f64Literals:true,comments:true,i32Scalar:true,diagnostics:true}));
})().catch(e=>{console.error(e);process.exit(1)});
