'use strict';
const fs=require('node:fs'),path=require('node:path'),{makeCompiler,run}=require('./bootstrap.cjs');
(async()=>{
 const args=process.argv.slice(2);
 const runFlag=args.includes('--run');
 const pos=args.indexOf('-o');
 const src=args.find((x,i)=>!x.startsWith('-')&&(pos<0||i!==pos+1));
 if(!src)throw Error('Usage: node selfhost/cli.cjs source.trash [-o output.wasm] [--run]');
 const target=pos>=0?args[pos+1]:src.replace(/\.trash$/i,'')+'.wasm';
 if(!target)throw Error('Missing output path');
 const bytes=Buffer.from(fs.readFileSync(path.join(__dirname,'compiler.wasm.b64'),'utf8').trim(),'base64');
 const c=await makeCompiler(bytes),code=c(fs.readFileSync(src,'utf8'));
 fs.writeFileSync(target,code,{flag:'wx'});
 console.log('WASM',code.length,'bytes:',target);
 if(runFlag){const r=await run(code);for(const x of r.output)console.log(x)}
})().catch(e=>{console.error(e.message);process.exitCode=1});
