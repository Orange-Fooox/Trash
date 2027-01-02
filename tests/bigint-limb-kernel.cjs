'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),T=require('../compiler'),{makeCompiler}=require('../selfhost/bootstrap.cjs');
const src=fs.readFileSync(path.join(__dirname,'../lib/bigint/limbs.trash'),'utf8'),MAX=(1n<<4096n)-1n;
function write(words,s,x){const at=s*257;words.fill(0,at,at+257);let v=x<0n?-x:x,i=0;while(v){words[at+1+i++]=Number(v&65535n);v>>=16n}words[at]=x<0n?-i:i}
function read(words,s){const at=s*257,n=words[at];assert(Math.abs(n)<=256);let v=0n;for(let i=Math.abs(n);i>0;i--)v=(v<<16n)|BigInt(words[at+i]);for(let i=Math.abs(n)+1;i<=256;i++)assert.equal(words[at+i],0);return n<0?-v:v}
(async()=>{
 const seed=Buffer.from(fs.readFileSync(path.join(__dirname,'../selfhost/compiler.wasm.b64'),'utf8').trim(),'base64'),self=await makeCompiler(seed),codes=[['js',T.compile(src).bytes],['selfhost',self(src)]];
 let scenarios=0;
 for(const [backend,bytes] of codes){
  const imports={trash:{number(){},text(){},tick(){}}};const inst=(await WebAssembly.instantiate(bytes,imports)).instance,e=inst.exports,words=new Int32Array(e.memory.buffer);let seed=971n;const rand=()=>seed=BigInt.asUintN(64,seed*6364136223846793005n+1n);
  function call(n,...args){if(e.__fuel)e.__fuel.value=50000;return e[n](...args)}
  function verify(a,b){write(words,0,a);write(words,1,b);let cmp=a<b?-1:a>b?1:0;assert.equal(call('compare'),cmp);
   for(let sub of [0,1]){write(words,2,99n);const v=sub?a-b:a+b,overflow=v>MAX||v<-MAX;assert.equal(call('combine',sub),overflow?2:0);assert.equal(read(words,2),overflow?99n:v);scenarios++}
   write(words,2,99n);let product=a*b,overflow=product>MAX||product<-MAX;let s=call('mulstart'),n=0;while(s===1){assert(n++<=256);s=call('mulstep')}assert.equal(s,overflow?2:0);assert.equal(read(words,2),overflow?99n:product);scenarios++;
   for(let rem of [0,1]){write(words,2,99n);let s=call('divstart',rem),n=0;while(s===1){assert(n++<=1024);s=call('divstep')}assert.equal(s,b===0n?5:0);assert.equal(read(words,2),b===0n?99n:rem?a%b:a/b);scenarios++}

  }
  for(const a of [0n,1n,-1n,65535n,65536n,-65536n,MAX,-MAX])for(const b of [0n,1n,-1n,65535n,65536n,-65536n,MAX,-MAX])verify(a,b);
  for(let i=0;i<80;i++){let a=rand()<<(BigInt(i%63)*64n)|rand(),b=rand()<<(BigInt((i*3)%32)*64n)|rand();if(i%2)a=-a;if(i%3)b=-b;verify(a,b)}
  verify((1n<<2048n)-1n,(1n<<2048n)-1n);verify(1n<<2048n,1n<<2048n);
  write(words,0,123n);write(words,1,345n);assert.equal(call('mulstart'),1);write(words,0,999n);assert.equal(call('combine',0),4);assert.equal(call('mulstep'),0);assert.equal(read(words,2),123n*345n);
  write(words,0,1234567890123456789n);write(words,1,-17n);assert.equal(call('divstart',1),1);write(words,0,0n);write(words,1,1n);let next;do{next=call('divstep')}while(next===1);assert.equal(next,0);assert.equal(read(words,2),1234567890123456789n%(-17n));
  write(words,0,1n);words[2]=1;assert.equal(call('combine',0),3);assert.equal(call('compare'),2);assert.equal(call('mulstart'),3);write(words,0,1n);
  console.log(backend,bytes.length,'PASS');
 }
 console.log(JSON.stringify({status:'PASS_BIGINT_PORTABLE_LIMBS',exactOperations:scenarios,js:true,selfhost:true,actualTrashKernel:true,chunkedMultiply:true,chunkedDivRem:true,scope:'i32 kernel; the BigInt language type still uses JS/WASM host'}));
})().catch(e=>{console.error(e);process.exit(1)});
