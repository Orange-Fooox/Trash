'use strict';
const fs=require('node:fs'),path=require('node:path'),{makeCompiler}=require('../../selfhost/bootstrap.cjs');
(async()=>{const c=await makeCompiler(Buffer.from(fs.readFileSync(path.join(__dirname,'../../selfhost/compiler.wasm.b64'),'utf8').trim(),'base64'));const wasm=c(fs.readFileSync(path.join(__dirname,'engine.trash'),'utf8'));fs.writeFileSync(path.join(__dirname,'engine.wasm.b64'),Buffer.from(wasm).toString('base64')+'\n');console.log('Trash engine: '+wasm.length+' bytes');})().catch(e=>{console.error(e);process.exitCode=1});
