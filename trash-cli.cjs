#!/usr/bin/env node
'use strict';
const readline=require('node:readline'),T=require('./compiler.js');
const release=require('./package.json').version;
const RULES={version:'0.4.0',release,target:'wasm32',syntax:'@x=expr; @a[n]; a[i]=expr; >expr; >"text"; ~expr{...} &expr{...} ?expr{...}:{...} $f(x,y){^expr} f(expr,expr)',languages:'let/пусть/变量, print/печать/输出, array/массив/数组, repeat/повтори/重复, while/пока/当, if/если/如果, else/иначе/否则, fn/функция/函数, return/верни/返回',number:'i32 default; explicit f32/f64 annotations; f32 literal 1.0f32, decimal literals including 1.  .5 1e3, casts f64(i32), trunc_i32(f64), floor_f64, abs_f64, round_f32, i32_to_f32, to_f32, to_f64, trunc_i32_f32, sqrt_f32, clamp_f32, norm3_f32, abs_i32, min_i32, max_i32; i32 literal -2147483648',loop:'repeat evaluated once; while conditional; 50k steps/call',operators:'+-*/% == != < > <= >= && || !',reductions:'sum_i32(a,start,n), dot_i32(a,b,start,n), checked i32',state:'fixed arrays, bounds checked; persistent inside same WASM instance',api:{request:{action:'check | compile | run | pack | rules',source:'Trash text',calls:'optional [{name,args:[number,...] typed by function signature}] for run'},response:{ok:'boolean',bytes:'number',compact:'string',wasmBase64:'compile only',output:'run only',error:'{message,line,column}'}}};
async function request(q){
 if(!q||typeof q!=='object'||!['check','compile','run','pack','rules'].includes(q.action))throw Error('action: check|compile|run|pack|rules');
 if(q.action==='rules')return RULES;if(typeof q.source!=='string')throw Error('source must be string');
 const r=T.verifyPack(q.source);let out={version:'0.4.0',release,bytes:r.bytes.length,compact:r.compact,verifiedIdentical:true,exports:r.ast.functions.map(f=>({name:f.name,arity:f.params.length,params:f.localTypes.slice(0,f.params.length),returns:f.retType,effects:f.effects}))};
 if(q.action==='compile')out.wasmBase64=Buffer.from(r.bytes).toString('base64');
 if(q.action==='run'){
  if(q.calls===undefined)Object.assign(out,await T.run(r.bytes));
  else {if(!Array.isArray(q.calls)||q.calls.length>128)throw Error('calls array: max 128');let runtime=await T.createRuntime(r.bytes),total=0,chars=0;out.calls=[];const signature=new Map(r.ast.functions.map(f=>[f.name,f.localTypes.slice(0,f.params.length)]));signature.set('run',[]);
   for(const c of q.calls){if(!c||!signature.has(c.name)||!Array.isArray(c.args)||c.args.length!==signature.get(c.name).length||!c.args.every((x,i)=>typeof x==='number'&&Number.isFinite(x)&&(['f64','f32'].includes(signature.get(c.name)[i])||Number.isInteger(x)&&x>=-2147483648&&x<=2147483647)))throw Error('Invalid call: '+c?.name);const v=runtime.call(c.name,...c.args);total+=v.steps;chars+=v.output.join('').length;if(total>250000||chars>65536)throw Error('request total limit');if(typeof v.value==='number'&&!Number.isFinite(v.value)){v.nonFinite=String(v.value);v.value=null}if(Object.is(v.value,-0))v.negativeZero=true;out.calls.push({name:c.name,...v})}out.steps=total}
 }
 if(q.action==='pack')delete out.bytes;return out
}
async function main(){const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});for await(const line of rl){if(!line.trim())continue;let q;try{if(line.length>100000)throw Error('request too long');q=JSON.parse(line);const v=await request(q);console.log(JSON.stringify({id:q.id??null,ok:true,...v}))}catch(e){e=T.explainRuntime(e);console.log(JSON.stringify({id:q?.id??null,ok:false,error:{message:e.message,line:e.line??null,column:e.column??null,...e.details}}))}}}
if(require.main===module)main();module.exports={request};
