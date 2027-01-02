#!/usr/bin/env node
'use strict';
const {request}=require('./trash-cli.cjs');
const H=require('./src/limits.cjs');
let policy;try{policy=H.hostPolicy(process.argv.slice(2))}catch(e){H.startupError(e);return}
const rl=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
const defs=[
 ['rules','Get compact TRASH 0.4 grammar and JSON interface'],
 ['check','Validate TRASH source and return machine-readable diagnostics'],
 ['compile','Generate real WebAssembly binary, returned as base64'],
 ['run','Compile and run in sandboxed WebAssembly with bounded steps and output'],
 ['pack','Pack keywords/identifiers/whitespace; verify byte-for-byte equivalence']
];
const tools=defs.map(([a,description])=>({name:'trash_'+a,description,inputSchema:a==='rules'?{type:'object',properties:{},additionalProperties:false}:{type:'object',properties:{source:{type:'string',maxLength:policy.limits.sourceUnits},...(a==='run'?{calls:{type:'array',maxItems:128,items:{type:'object',properties:{name:{type:'string'},args:{type:'array',items:{anyOf:[{type:'number'},{type:'string',pattern:'^-?[0-9]+$',maxLength:1235}]}}},required:['name','args']}}}:{})},required:['source'],additionalProperties:false}}));
function out(x){process.stdout.write(JSON.stringify(x)+'\n')}
async function call(msg){
 let result;
 switch(msg.method){
 case 'initialize':result={protocolVersion:['2024-11-05','2025-03-26','2025-06-18'].includes(msg.params?.protocolVersion)?msg.params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'trash-compiler',version:'0.4.0'}};break;
 case 'ping':result={};break;
 case 'tools/list':result={tools};break;
 case 'tools/call':{
  const name=msg.params?.name;const a=defs.find(([a])=>name==='trash_'+a);
  if(!a)throw Object.assign(new Error('Unknown tool'),{code:-32602});
  try{let r=await request({action:a[0],source:msg.params.arguments?.source,calls:msg.params.arguments?.calls},policy);result={content:[{type:'text',text:JSON.stringify({ok:true,...r})}]} }catch(e){e=require('./compiler.js').explainRuntime(e);result={isError:true,content:[{type:'text',text:JSON.stringify({ok:false,error:{message:e.message,line:e.line??null,column:e.column??null,...e.details}})}]}}break
 }
 default:if(msg.id===undefined)return;throw Object.assign(new Error('Method not found'),{code:-32601});
 }
 if(msg.id!==undefined)out({jsonrpc:'2.0',id:msg.id,result})
}
(async()=>{for await(const line of rl){if(!line.trim())continue;let msg;try{if(line.length>policy.wireUnits)throw Error('Message too long');msg=JSON.parse(line);await call(msg)}catch(e){out({jsonrpc:'2.0',id:msg?.id??null,error:{code:e.code??-32603,message:e.message}})}}})()
