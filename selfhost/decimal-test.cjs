'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{makeCompiler,run}=require('./bootstrap.cjs');
const bits=x=>{const a=new DataView(new ArrayBuffer(8));a.setFloat64(0,x,true);return a.getBigUint64(0,true)};
(async()=>{const c=await makeCompiler(Buffer.from(fs.readFileSync(path.join(__dirname,'compiler.wasm.b64'),'utf8').trim(),'base64'));const cases=['0.0','-0.0','0.1','0.3','1.0e-310','1.0e-324','2.4e-324','2.5e-324','4.9406564584124654e-324','2.2250738585072011e-308','2.2250738585072012e-308','2.2250738585072014e-308','1.7976931348623157e308','1.7976931348623158e308','1.7976931348623159e308','9007199254740993.0','9007199254740995.0','1.00000000000000011102230246251565404236316680908203125'];
let seed=885;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};for(let i=0;i<1000;i++){let a=String(rand(9)+1)+'.';for(let j=0,n=rand(32)+1;j<n;j++)a+=rand(10);a+='e'+(rand(650)-330);if(rand(2))a='-'+a;cases.push(a)}
let compared=0,rejected=0;for(const s of cases){const expected=Number(s),src='$f():f64{^'+s+'}';if(!Number.isFinite(expected)){assert.throws(()=>c(src),src);rejected++}else{const r=await run(c(src),'f');assert.equal(bits(r.value),bits(expected),s);compared++}}
console.log({literalBitParity:compared,overflowRejected:rejected})})().catch(e=>{console.error(e.stack);process.exit(1)});
