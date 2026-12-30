#!/usr/bin/env node
'use strict';
const readline=require('node:readline');
const T=require('./compiler.js');
async function request(q){
 if(!q||typeof q!=='object'||!['check','compile','run','pack','rules'].includes(q.action))throw Error('action: check|compile|run|pack|rules');
 if(q.action==='rules')return {version:'0.2.0',target:'wasm32',syntax:'@x=expr; x=expr; >expr; >"text"; ~expr{...} ?expr{...}:{...}',verbose:'let/пусть, print/печать, repeat/повтори, if/если, else/иначе；变量 令 / 输出 打印 / 重复 / 如果 / 否则 / 设置',number:'i32',loop:'repeat evaluated once; nonpositive skips; runtime gas 50k',operators:'+-*/% == != < > <= >=',api:{request:{action:'check | compile | run | pack',source:'Trash text'},response:{ok:'boolean',bytes:'number',compact:'string',wasmBase64:'compile only',output:'run only',error:'{message,line,column}'}}};
 if(typeof q.source!=='string')throw Error('source must be string');
 const r=T.verifyPack(q.source);
 let out={version:'0.2.0',bytes:r.bytes.length,compact:r.compact,verifiedIdentical:true};
 if(q.action==='compile')out.wasmBase64=Buffer.from(r.bytes).toString('base64');
 if(q.action==='run')Object.assign(out,await T.run(r.bytes));
 if(q.action==='pack')delete out.bytes;
 return out;
}
async function main(){
 const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
 for await(const line of rl){if(!line.trim())continue;try{if(line.length>100000)throw Error('request too long');const q=JSON.parse(line);const v=await request(q);console.log(JSON.stringify({id:q.id??null,ok:true,...v}))}catch(e){console.log(JSON.stringify({ok:false,error:{message:e.message,line:e.line??null,column:e.column??null}}))}}
}
if(require.main===module)main();module.exports={request};
