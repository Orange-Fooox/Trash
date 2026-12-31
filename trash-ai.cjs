#!/usr/bin/env node
'use strict';
const T=require('./compiler');
const readline=require('node:readline'),G=require('./graph.cjs'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),TOK=require('./tokenizer-client.cjs');
// Session-local, bounded immutable compiled programs; numeric content fingerprints are stable on reload.
const RULES='i32 default. @x=1;@a[8];a[i]=x;x=expr;x++;x+=e;>expr;>"text";$f(x){^expr} f(2);~n{…} &e{…} ?e{…}:{…}. ;/newline. :f64 types, e.g. $f(x:f64):f64{^x/2.0}. f64(x),trunc_i32,floor_f64,abs_f64,round_f32. + - * / % == != < > <= >= && || !. band/bor/bxor/shl/shr/ushr. Arrays fixed global, bounds checked. 50k steps/call.';
let root=null,lastCount=null;function setRoot(p){root=fs.realpathSync(p);if(!fs.statSync(root).isDirectory())throw Error('Root must be directory')}
function readSource(p){if(!root)fail('Project root not configured');if(typeof p!=='string'||path.isAbsolute(p)||!p.endsWith('.trash'))fail('Relative .trash file required');const f=fs.realpathSync(path.resolve(root,p)),rel=path.relative(root,f);if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))fail('Outside project root');const st=fs.statSync(f);if(!st.isFile()||st.size>160000)fail('Invalid file');const s=fs.readFileSync(f,'utf8');if(s.length>40000)fail('Source too large');return s}
const tool={name:'trash',description:'Compile/run Trash. '+RULES+' Send s=source OR i=prior ID OR p=relative .trash file under configured root; e=[[old,new] or [function,old,new]] edits a saved source; c=[[function,...args]] calls (default run). m=map (dependency map), get (g=targets + deps), context (q=search symbols, automatic deps), full|check|pack|wasm|stats. d=0..4 depth; b=context token limit, default 1200. stats=last local input count. Omit m for run.',inputSchema:{type:'object',properties:{s:{type:'string'},p:{type:'string'},q:{type:'string'},g:{type:'array',items:{type:'string'}},d:{type:'integer'},b:{type:'integer'},i:{type:'integer',minimum:1},e:{type:'array',items:{type:'array',items:{type:'string'}}},c:{type:'array',items:{type:'array',items:{}}},m:{enum:['check','pack','wasm','map','get','context','full','stats']}},additionalProperties:false}};
const fail=s=>{throw Error(s)};
const cache=new Map(), modules=new WeakMap();
const idFor=s=>parseInt(crypto.createHash('sha256').update(s).digest('hex').slice(0,13),16)+1;
function remember(s,r){const id=idFor(s),prior=cache.get(id);if(prior&&prior.source!==s)fail('Source fingerprint collision');cache.delete(id);cache.set(id,{source:s,r});while(cache.size>32)cache.delete(cache.keys().next().value);return id}
function value(v){if(v===undefined)return null;if(Object.is(v,-0))return '-0';if(!Number.isFinite(v))return String(v);return v}
async function request(q){
 if(!q||typeof q!=='object'||Array.isArray(q)||Object.keys(q).some(k=>!['s','p','i','e','c','m','g','d','q','b'].includes(k)))fail('Invalid fields');
 if(q.m==='stats'){if(Object.keys(q).length!==1)fail('stats takes no other fields');return lastCount??{backend:null,inputTokens:null,encoding:'o200k_base'}}
 // Mandatory local entry gate. Only count the actual serialized tool arguments;
 // do not claim this is complete model input. No source data is sent out.
 const measured=await TOK.count([JSON.stringify(q)]);
 lastCount={backend:measured.backend,inputTokens:measured.counts[0],encoding:'o200k_base'};
 
 if([typeof q.s==='string',typeof q.p==='string',Number.isSafeInteger(q.i)&&q.i>0].filter(Boolean).length!==1)fail('Provide s, p or i');
 if(q.s!==undefined&&typeof q.s!=='string'||q.i!==undefined&&(!Number.isSafeInteger(q.i)||q.i<1))fail('Invalid source or ID');
 if(q.m!==undefined&&!['check','pack','wasm','map','get','context','full','stats'].includes(q.m))fail('Invalid mode');
 if(q.m&&q.c!==undefined)fail('Calls only with run');
 let old=Number.isSafeInteger(q.i)?cache.get(q.i):null;
 if(q.i!==undefined&&!old)fail('Unknown/expired ID');
 if(q.p!==undefined&&typeof q.p!=='string')fail('Invalid path');if(q.b!==undefined&&(!['get','context'].includes(q.m)||!Number.isSafeInteger(q.b)||q.b<32||q.b>100000))fail('b: valid context token budget 32..100000');if(q.g!==undefined&&q.m!=='get'||q.q!==undefined&&q.m!=='context'||q.d!==undefined&&!['get','context'].includes(q.m))fail('Unexpected selection argument');let s=old?old.source:q.p!==undefined?readSource(q.p):q.s;if(!old){const prior=cache.get(idFor(s));if(prior&&prior.source!==s)fail('Source fingerprint collision');if(prior)old=prior}
 if(q.e!==undefined){
  if(q.i===undefined||!old||!Array.isArray(q.e)||q.e.length<1||q.e.length>64)fail('Edits require prior ID; 1..64');
  for(const pair of q.e){if(!Array.isArray(pair)||![2,3].includes(pair.length)||!pair.every(x=>typeof x==='string')||!pair[pair.length-2])fail('Invalid edit');
   const [from,to]=pair.slice(-2);let base=0,section=s;
   if(pair.length===3){const f=T.parse(s).functions.find(x=>x.name===pair[0]);if(!f)fail('Unknown edit function: '+pair[0]);const starts=[0];for(let i=0;i<s.length;i++)if(s[i]==='\n')starts.push(i+1);const at=([l,c])=>starts[l-1]+c-1;base=at(f.span.start);section=s.slice(base,at(f.span.end))}
   const first=section.indexOf(from);if(first<0||section.indexOf(from,first+1)>=0)fail('Edit must match exactly once in selected scope');const pos=base+first;s=s.slice(0,pos)+to+s.slice(pos+from.length);if(s.length>40000)fail('Source too large')}
 }
 // Only pack needs byte-for-byte recompression verification. Normal execution compiles original source once.
 const r=q.m==='pack'?T.verifyPack(s):old&&s===old.source?old.r:T.compile(s,{skipCompact:true});
 let i;
 if(['map','get','context'].includes(q.m)){const g=G.graph(r.ast),pick=d=>q.m==='map'?G.map(g):q.m==='get'?G.pick(g,s,q.g,d):G.context(g,s,q.q,d);let answer=pick(q.d??1);i=remember(s,r);
 if(['context','get'].includes(q.m)){const budget=q.b??1200;let pool=[];for(let d=(q.d??1);d>=0;d--)pool.push({i,...pick(d)});let result=await TOK.count(pool.map(x=>JSON.stringify(x)));const at=result.counts.findIndex(x=>x<=budget);if(at<0)fail('Budget too small for requested function; use map or increase b');return pool[at]}
 return {i,...answer}}
 if(q.m==='full'){i=remember(s,r);return {i,s}}
 if(q.m==='check'){i=remember(s,r);return {i}}
 if(q.m==='pack'){const candidates=new Set([r.compact]);for(const arrays of [true,false])for(const functions of [true,false])for(const threshold of [3,8,15])for(let seed=0;seed<24;seed++)candidates.add(T.compact(r.ast,{arrays,functions,threshold,seed}));
  const texts=[...candidates];let best=texts[0],score=Infinity;for(let at=0;at<texts.length;at+=128){const batch=texts.slice(at,at+128),result=await TOK.count(batch);for(let j=0;j<batch.length;j++)if(result.counts[j]<score){score=result.counts[j];best=batch[j]}}
  if(!T.same(r.bytes,T.compile(best,{skipCompact:true}).bytes))fail('Token optimization changed WASM');i=remember(s,r);return {i,s:best}}
 if(q.m==='wasm'){i=remember(s,r);return {i,b:Buffer.from(r.bytes).toString('base64')}}
 let calls=q.c??[['run']];if(!Array.isArray(calls)||calls.length<1||calls.length>128)fail('Calls: 1..128');
 const sig=new Map(r.ast.functions.map(f=>[f.name,f.localTypes.slice(0,f.params.length)]));sig.set('run',[]);
 // Validate entire batch before running; new WASM instance per request, no cross-request mutable program state.
 for(const c of calls){if(!Array.isArray(c)||!sig.has(c[0])||c.length!==sig.get(c[0]).length+1||!c.slice(1).every((x,j)=>typeof x==='number'&&Number.isFinite(x)&&(sig.get(c[0])[j]==='f64'||Number.isInteger(x)&&x>=-2147483648&&x<=2147483647)))fail('Invalid call: '+c?.[0])}
 let module=modules.get(r);if(!module){module=await WebAssembly.compile(r.bytes);modules.set(r,module)}
 let runtime=await T.createRuntime(module),total=0,n=0,out=[];
 for(const c of calls){const v=runtime.call(c[0],...c.slice(1));total+=v.steps;n+=v.output.join('').length;if(total>250000||n>65536)fail('Request limit');out.push([value(v.value),v.output,v.steps])}
 i=remember(s,r);return {i,r:out}
}
function error(e){return {e:e.message,l:e.line??null,c:e.column??null}}
async function main(){
 const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
 for await(const line of rl){if(!line.trim())continue;let q;try{if(line.length>100000)fail('Request too long');q=JSON.parse(line);if(q.method){let result;switch(q.method){
 case'initialize':result={protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'trash-ai',version:'0.5.0'}};break;
 case'ping':result={};break;
 case'tools/list':result={tools:[tool]};break;
 case'tools/call':{if(q.params?.name!=='trash')fail('Unknown tool');try{result={content:[{type:'text',text:JSON.stringify(await request(q.params.arguments))}]}}catch(e){result={isError:true,content:[{type:'text',text:JSON.stringify(error(e))}]}}break}
 default:if(q.id===undefined)continue;fail('Unknown method')}
 if(q.id!==undefined)console.log(JSON.stringify({jsonrpc:'2.0',id:q.id,result}));
 }else console.log(JSON.stringify(await request(q)))}catch(e){console.log(JSON.stringify(q?.method?{jsonrpc:'2.0',id:q.id??null,error:{code:-32603,message:e.message}}:error(e)))}
 }
}
if(require.main===module){const n=process.argv.indexOf('--root'),k=process.argv.indexOf('--tokenizer');if(n>=0)setRoot(process.argv[n+1]);if(k>=0)TOK.configure(process.argv[k+1]);main().finally(()=>TOK.close())}module.exports={request,tool,RULES,setRoot,close:TOK.close};
