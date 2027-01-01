'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {makeCompiler}=require('./bootstrap.cjs'),T=require('../compiler');
const b=new DataView(new ArrayBuffer(4));
const bits=x=>{b.setFloat32(0,x,true);return b.getUint32(0,true)};
const value=x=>{b.setUint32(0,x,true);return b.getFloat32(0,true)};
const sam=(a,b)=>Object.is(a,b)||Number.isNaN(a)&&Number.isNaN(b);
const same=(a,b)=>a===b||((a&0x7fffffff)>0x7f800000&&(b&0x7fffffff)>0x7f800000);
const source=`@i[16];@a[32]:f32;@d[4]:f64;
$add(x:f32,y:f32):f32{^x+y}
$sub(x:f32,y:f32):f32{^x-y}
$mul(x:f32,y:f32):f32{^x*y}
$div(x:f32,y:f32):f32{^x/y}
$compare(x:f32,y:f32){^64*(x==y)+32*(x!=y)+16*(x<y)+8*(x<=y)+4*(x>y)+2*(x>=y)}
$neg(x:f32):f32{^-x}
$abs(x:f32):f32{^abs_f32(x)}
$sqrt(x:f32):f32{^sqrt_f32(x)}
$floor(x:f32):f32{^floor_f32(x)}
$trunc(x:f32){^trunc_i32_f32(x)}
$conv(x):f32{^i32_to_f32(x)}
$ctz(x){^ctz_i32(x)}
$wide(x:f32):f64{^to_f64(x)}
$narrow(x:f64):f32{^to_f32(x)}
$select(x:f32,y:f32,k):f32{^select_f32(x,y,k)}
$isel(x,y,k){^select_i32(x,y,k)}
$clamp(x:f32,y:f32,z:f32):f32{^clamp_f32(x,y,z)}
$norm(x:f32,y:f32,z:f32,e:f32):f32{^norm3_f32(x,y,z,e)}
$put(i,x:f32):f32{a[i]=x;a[i]+=x;^a[i]}
$read(i):f32{^a[i]}
$doCopy(i,j,n){^copy(a,i,j,n)}
$doClear(i,n){^clear(a,i,n)}
$doZero(n){^zero(a,n)}
$mask(i,x:f32,y:f32,z:f32){^mask4_f32(a,i,8,24,x,y,z)}
$pref(start,n){^prefix_i32(i,start,n)}
$nested(x:f32,y:f32,n):f32{@q:f32=x;~n{q+=y;q=mul(q,x)}^q}
$inv(x:f32,y:f32):f32{^add(div(x,y),sub(y,x))}
$const():f32{^-0.0f32}
$widearr(i,x:f64):f64{d[i]=x;d[i]*=1.25;^d[i]}`;
let seed=0x62357;
const rnd=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
async function main(){
 const c=await makeCompiler(Buffer.from(fs.readFileSync(path.join(__dirname,'compiler.wasm.b64'),'utf8'),'base64'));
 const ast=T.parse(source);
 const r=await T.createRuntime(c(source)),ref=await T.createRuntime(T.compile(source).bytes);
 const A=new Uint32Array(r.exports.memory.buffer,0,ast.cells),B=new Uint32Array(ref.exports.memory.buffer,0,ast.cells);
 let tests=0,mem=0,lit=0,rejected=0;
 function invoke(r,name,args,fuel){r.exports.__fuel.value=fuel;try{return {v:r.exports[name](...args),fuel:Math.max(0,r.exports.__fuel.value)}}catch(e){assert(e instanceof WebAssembly.RuntimeError);return {trap:e.message,fuel:Math.max(0,r.exports.__fuel.value)}}}
 function compare(name,args,fuel=50000,checkMem=false){
  if(checkMem){for(let j=0;j<A.length;j++)A[j]=rnd();B.set(A)}
  const a=invoke(r,name,args,fuel),b=invoke(ref,name,args,fuel);
  assert.equal(a.trap,b.trap,name+' '+args+' '+fuel);
  if(!a.trap)assert(sam(a.v,b.v),name+' '+args+' '+a.v+' / '+b.v);
  if(checkMem){
   for(let j=0;j<A.length;j++){
    if(j>=16&&j<48)assert(same(A[j],B[j]),name+' mem '+j+' '+args);
    else assert.equal(A[j],B[j],name+' mem '+j);
   }
   assert.equal(a.fuel,b.fuel,name+' fuel '+args+' '+fuel);
   mem++;
  }
  tests++;
 }
 const edge=[0,-0,1,-1,2**24,-(2**24),value(1),value(0x80000001),NaN,Infinity,-Infinity,value(0x7f7fffff),-1.2,1.2,2147483648,-2147483648,2147483520,.5,-.5];
 for(let k=0;k<1500;k++){
  const a=k<edge.length**2?edge[Math.floor(k/edge.length)]:value(rnd()),b=k<edge.length**2?edge[k%edge.length]:value(rnd());
  for(const n of ['add','sub','mul','div','compare','inv'])compare(n,[a,b]);
  for(const n of ['neg','abs','sqrt','floor','trunc','wide'])compare(n,[a]);
  compare('narrow',[a*.17]);compare('conv',[rnd()|0]);compare('ctz',[rnd()|0]);compare('select',[a,b,k%2]);compare('isel',[rnd()|0,rnd()|0,k%2]);compare('clamp',[a,b,value(rnd())]);compare('norm',[a,b,value(rnd()),value(rnd())]);
 }
 for(const i of [-1,0,3,4,5,8,12,31,32,2147483647])for(const n of [-1,0,1,2,4,8,16,32,33])for(const fuel of [0,1,2,3,4,8,50000]){
  compare('doCopy',[i,3,n],fuel,true);compare('doCopy',[3,i,n],fuel,true);compare('doClear',[i,n],fuel,true);compare('doZero',[n],fuel,true);compare('put',[i,value(rnd())],fuel,true);compare('read',[i],fuel,true);
  compare('pref',[i,n],fuel,true);
 }
 for(let k=0;k<1000;k++)compare('mask',[k%9,value(rnd()),value(rnd()),value(rnd())],50000,true);
 for(let n=0;n<16;n++)for(let f=0;f<36;f++)compare('nested',[1.125,-.25,n],f);
 compare('const',[]);compare('widearr',[1,Math.PI],50000,true);
 // Captured f32 state uses WASM globals in selfhost. Its storage need not be
 // identical to the stage0 linear-memory layout; functions must agree.
 let globals=0;
 for(const initial of ['-0.0f32','0.0f32','-1.5f32','7.006492321624086e-46f32','3.4028234663852886e38f32']){
  const src='@g:f32='+initial+';$get():f32{^g}$setg(x:f32):f32{g=x;^g}$mut(x:f32):f32{g+=x;g*=1.25f32;^g}';
  const a=await T.createRuntime(c(src)),b=await T.createRuntime(T.compile(src).bytes);
  const check=(name,...args)=>{assert(sam(a.call(name,...args).value,b.call(name,...args).value),src+' '+name);globals++};
  check('get');
  for(const v of [-0,0,NaN,Infinity,-Infinity,Math.fround(2**(-149)),1.25,16777216]){check('setg',v);check('get');check('mut',v);check('get')}
 }
 assert.throws(()=>c('@g:f32=3.4028235677973366e38f32;$f():f32{^g}'));

 const decimal=['0.0','-0.0','1.1754943508222875e-38','1.401298464324817e-45','7.006492321624085e-46','7.006492321624086e-46','3.4028234663852886e38','3.4028235677973366e38','16777217.0','1.000000059604644775390625'];
 for(let i=0;i<1000;i++)decimal.push((rnd()%2?'-':'')+(rnd()%9+1)+'.'+rnd()+rnd()+'e'+(rnd()%110-65));
 for(const s of decimal){const src='$f():f32{^'+s+'f32}';const expected=Math.fround(Number(s));
  if(!Number.isFinite(expected)){assert.throws(()=>c(src),src);rejected++}
  else {const x=await T.createRuntime(c(src));assert.equal(bits(x.call('f').value),bits(expected),src);lit++}
 }
 for(const bad of ['$f(x:f32):f32{^x+1.0}','$f(x:f32):f32{^x%1.0f32}','$f(x:f32){^trunc_i32(x)}','@a[3]:f32;$f(){^sum_i32(a,0,3)}','@a[24]:f32;$f(i,x:f32){^mask4_f32(a,i,8,23,x,x,x)}','@a[32]:f32;$f(i,x:f32){^mask4_f32(a,i,8,24,x+1.0f32,x,x)}','@a[3]:f32;$f(){^wread(a,0,0,1)}']){assert.throws(()=>c(bad),bad);rejected++;}
 console.log('PASS selfhost f32 parity',JSON.stringify({tests,memoryFuel:mem,literalBits:lit,globals,rejected}));
}
main().catch(e=>{console.error(e);process.exitCode=1});
