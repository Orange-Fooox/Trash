'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync:exec}=require('node:child_process'),P=require('../src/bigint/portable.cjs'),T=require('../compiler');
const MAX=(1n<<4096n)-1n,dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-big-source-'));
(async()=>{
 let count=0;for(const x of [0n,1n,-1n,MAX,-MAX,9007199254740993123456789n])assert.equal(P.toDecimal(P.fromDecimal(x.toString())),x.toString());
 assert.throws(()=>P.fromDecimal((MAX+1n).toString()),e=>e.code==='BIGINT_LIMIT');assert.throws(()=>P.fromDecimal(1),e=>e.code==='BIGINT_ABI');assert.throws(()=>P.fromDecimal('1e10'));
 const plans=[
 ['$f(a:big,b:big):big{@v:big=a+b;v*=3n;^v-b}',(a,b)=>(a+b)*3n-b],
 ['$f(a:big,b:big):big{^(-a*b+1234567890123456789n)/b}',(a,b)=>(-a*b+1234567890123456789n)/b],
 ['$f(a:big,b:big):big{^a%b}',(a,b)=>a%b],
 ['$f(a:big,b:big){^a<=b}',(a,b)=>+(a<=b)],
 ['$f(a:big,b:big):big{^a}',(a,b)=>a]
 ];
 let seed=13n;
 for(const [idx,[source,oracle]] of plans.entries()){
  const p=P.lower(source,'f'),js=await P.wasm(p),self=await P.wasm(p,'selfhost'),formats=process.platform==='win32'?['coff']:['elf','coff'],backends=[['js',js],['selfhost',self]];
  for(const fmt of formats){let d=path.join(dir,idx+'-'+fmt);fs.mkdirSync(d);backends.push([fmt,P.native(p,d,fmt)])}
  let pairs=[[0n,1n],[1n,-1n],[-1n,1n],[9007199254740993n,77n],[-9007199254740993n,-99n],[MAX,1n],[-MAX,1n],[MAX,MAX],[0n,0n]];
  for(let i=0;i<24;i++){seed=BigInt.asUintN(64,seed*6364136223846793005n+1n);let a=seed<<BigInt(31*i),b=seed%99991n+1n;if(i%2)a=-a;if(i%3)b=-b;pairs.push([a,b])}
  const reference=await T.createRuntime(T.compile(source).bytes);
  for(const [a,b] of pairs){
   let expected,error;try{const v=reference.call('f',a.toString(),b.toString());expected={value:v.value,valueType:v.valueType??'i32'};let want=oracle(a,b);assert.equal(expected.value,typeof want==='bigint'?want.toString():want)}catch(e){if(e.code==='ERR_ASSERTION')throw e;error=e.details?.code;assert(['BIGINT_LIMIT','BIGINT_DIV_ZERO'].includes(error),e.message)}
   for(const [name,backend] of backends){try{let got=await backend.call([a.toString(),b.toString()]);assert(!error,'Expected failure '+name);assert.deepEqual(got,expected)}catch(e){if(e.code==='ERR_ASSERTION')throw e;assert.equal(e.code,error,name+' '+a+' '+b)}count++}
  }
 }
 for(const source of ['@a[2]:big;$f(a:big,b:big):big{^a+b}',' $f(a:big,b:big):big{?a<b{^a}^b}','$f(a:big,b:big):big{^g(a)}$g(a:big):big{^a}','$f(a:big,b:i32):big{^a}'])assert.throws(()=>P.lower(source,'f'),e=>e.code==='BIGINT_PORTABLE_UNSUPPORTED');
 const file=path.join(dir,'sample.trash');fs.writeFileSync(file,plans[0][0]);for(const backend of ['js','selfhost','native'])assert.deepEqual(JSON.parse(exec(process.execPath,[path.join(__dirname,'../src/bigint/portable.cjs'),file,'f',backend,'9007199254740993','11'],{encoding:'utf8'})),{value:'27021597764223001',valueType:'big'});
 console.log(JSON.stringify({status:'PASS_TYPED_BIGINT_PORTABLE_R7',checks:count,actualSelfhostLowering:true,actualNative:true,decimalMarshallingWithoutHostBigInt:true,typedStraightLineOnly:true}));
})().finally(()=>fs.rmSync(dir,{recursive:true,force:true})).catch(e=>{console.error(e);process.exit(1)});
