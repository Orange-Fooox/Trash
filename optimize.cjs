#!/usr/bin/env node
'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process'),assert=require('assert/strict');
const [input,output,mode='size']=process.argv.slice(2);
if(!input||!output||!['size','speed'].includes(mode)||path.resolve(input)===path.resolve(output))throw Error('Usage: node optimize.cjs input.wasm new-output.wasm [size|speed]');
if(fs.existsSync(output))throw Error('Output already exists');
const tool=process.env.WASM_OPT||path.join(__dirname,'node_modules','binaryen','bin','wasm-opt');
if(!fs.existsSync(tool))throw Error('Install optional binaryen@134.0.0 or set WASM_OPT to its executable');
const a=fs.readFileSync(input);assert(WebAssembly.validate(a),'Invalid input WASM');
const tmp=output+'.tmp-'+process.pid;const r=cp.spawnSync(process.execPath,[tool,input,mode==='size'?'-Oz':'-O3','-o',tmp],{encoding:'utf8'});if(r.status!==0)throw Error(r.stderr||'wasm-opt failed');
const b=fs.readFileSync(tmp);assert(WebAssembly.validate(b),'Invalid optimized WASM');
const ma=new WebAssembly.Module(a),mb=new WebAssembly.Module(b);
const exp=m=>JSON.stringify(WebAssembly.Module.exports(m).sort((x,y)=>x.name.localeCompare(y.name)));
assert.equal(exp(ma),exp(mb),'Export contract changed');
const old=new Set(WebAssembly.Module.imports(ma).map(x=>JSON.stringify(x)));
assert(WebAssembly.Module.imports(mb).every(x=>old.has(JSON.stringify(x))),'New import');
assert(WebAssembly.Module.exports(mb).some(x=>x.name==='__fuel'&&x.kind==='global')||WebAssembly.Module.imports(mb).some(x=>x.module==='trash'&&x.name==='tick'),'Fuel guard contract removed');
fs.renameSync(tmp,output);
console.log(JSON.stringify({mode,inputBytes:a.length,outputBytes:b.length,exportsIdentical:true,importsSubset:true,gasRetained:true,warning:'ABI validation alone is not semantic proof; run program tests before release'}));
