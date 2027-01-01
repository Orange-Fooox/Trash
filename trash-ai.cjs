#!/usr/bin/env node
'use strict';
const T=require('./compiler');
const H=require('./src/limits.cjs');
let policy;try{policy=H.hostPolicy(require.main===module?process.argv.slice(2):[])}catch(e){if(require.main!==module)throw e;H.startupError(e);return}
const readline=require('node:readline'),G=require('./src/ai/graph.cjs'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),TOK=require('./src/ai/tokenizer-client.cjs');
// Session-local, bounded immutable compiled programs; numeric content fingerprints are stable on reload.
const RULES='i32 default. @x=1;@a[8];a[i]=x;x=expr;x++;x+=e;>expr;>"text";$f(x){^expr} f(2);~n{…} &e{…} ?e{…}:{…}. ;/newline. Comments // # /* */. i32 min -2147483648. :f32/:f64 types; f32 literals 1.0f32, e.g. $f(x:f64):f64{^x/2.0}. Literals 1.0, 1., .5, 1e3. f64(x),trunc_i32,floor_f64,abs_f64,round_f32, i32_to_f32, to_f32, to_f64, trunc_i32_f32, sqrt_f32, clamp_f32, norm3_f32, abs_i32,min_i32,max_i32,clamp_i32. true/false=1/0. Hex 0x10. else if. a[i]+=e. + - * / % == != < > <= >= && || !. band/bor/bxor/shl/shr/ushr. Global i32 arrays. sum_i32(a,start,n), dot_i32(a,b,i,n) or (a,b,i,j,n). dot_i16 same, signed halfword offsets, low half first. Checked, n steps. 50k steps/call.';
let root=null,lastCount=null;function setRoot(p){root=fs.realpathSync(p);if(!fs.statSync(root).isDirectory())throw Error('Root must be directory')}
function readSource(p){if(!root)fail('Project root not configured');if(typeof p!=='string'||path.isAbsolute(p)||!p.endsWith('.trash'))fail('Relative .trash file required');const within=f=>{const rel=path.relative(root,f);if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))fail('Outside project root');return f};
 const f=within(fs.realpathSync(within(path.resolve(root,p))));
 if(!f.endsWith('.trash'))fail('Relative .trash file required');const st=fs.statSync(f);if(!st.isFile())fail('Invalid file');if(st.size>policy.limits.sourceUnits*4)throw new T.TrashError(null,'Source file too large',{code:'LIMIT_SOURCE_FILE_BYTES',limit:'sourceBytes',used:st.size,maximum:policy.limits.sourceUnits*4,hardMaximum:T.HARD_LIMITS.sourceUnits*4,hint:'Настрой --max-source-units=N или разбей исходник на модули.'});const s=fs.readFileSync(f,'utf8');T.checkSource(s,policy.limits);return s}
const tool={name:'trash',description:'Compile/run Trash. '+RULES+' Send s=source OR i=prior ID OR p=relative .trash file under configured root; e=[[old,new] or [function,old,new] or [line,col,old,new]] edits a saved source (1-based). Failed check returns draft: retry with i=draft and e; c=[[function,...args]] calls (default run). m=map (dependency map), get (g=targets + deps), context (q=search symbols, automatic deps), full|check|pack|wasm|stats. d=0..4 depth; b=context token limit, default 1200. stats=last local input count. Omit m for run.',inputSchema:{type:'object',properties:{s:{type:'string'},p:{type:'string'},q:{type:'string'},g:{type:'array',items:{type:'string'}},d:{type:'integer'},b:{type:'integer'},i:{type:'integer',minimum:1},e:{type:'array',items:{type:'array',items:{type:['string','integer']}}},c:{type:'array',items:{type:'array',items:{}}},m:{enum:['check','pack','wasm','map','get','context','full','stats']}},additionalProperties:false}};
const fail=s=>{throw Error(s)};
function describePolicy(){
 if(policy.maxSteps!==T.DEFAULT_STEPS)tool.description=tool.description.replace('50k steps/call.',policy.maxSteps+' steps/call.');
 const changes=Object.keys(policy.limits).filter(k=>policy.limits[k]!==T.DEFAULT_LIMITS[k]);
 if(changes.length)tool.description+=' Host limits: '+changes.map(k=>k+'='+policy.limits[k]).join(', ')+'.';
 if(policy.limits.sourceUnits!==T.DEFAULT_LIMITS.sourceUnits)tool.inputSchema.properties.s.maxLength=policy.limits.sourceUnits
}
const cache=new Map(),drafts=new Map(),modules=new WeakMap();
const idFor=s=>parseInt(crypto.createHash('sha256').update(s).digest('hex').slice(0,13),16)+1;
function remember(s,r){
 const id=idFor(s),prior=cache.get(id)??drafts.get(id);
 if(prior&&prior.source!==s)fail('Source fingerprint collision');
 const target=r?cache:drafts,limit=r?32:8;
 target.delete(id);target.set(id,{source:s,r});
 while(target.size>limit)target.delete(target.keys().next().value);
 return id
}
function offset(s,line,column){
 if(!Number.isSafeInteger(line)||!Number.isSafeInteger(column)||line<1||column<1)fail('Invalid position');
 let base=0;
 for(let i=1;i<line;i++){
  base=s.indexOf('\n',base)+1;
  if(!base)fail('Invalid line')
 }
 const end=s.indexOf('\n',base),pos=base+column-1;
 if(pos>(end<0?s.length:end))fail('Invalid column');
 return pos
}
function edit(s,pair){
 if(!Array.isArray(pair)||![2,3,4].includes(pair.length))fail('Invalid edit');
 const [from,to]=pair.slice(-2);
 if(!from||typeof from!=='string'||typeof to!=='string')fail('Invalid edit');
 let pos;
 if(pair.length===4){
  pos=offset(s,pair[0],pair[1]);
  if(!s.startsWith(from,pos))fail('Edit text mismatch at position')
 }else{
  let base=0,section=s;
  if(pair.length===3){
   if(typeof pair[0]!=='string')fail('Invalid edit');
   const f=T.parse(s,[],policy.limits).functions.find(x=>x.name===pair[0]);
   if(!f)fail('Unknown edit function: '+pair[0]);
   base=offset(s,...f.span.start);
   section=s.slice(base,offset(s,...f.span.end))
  }
  const first=section.indexOf(from);
  if(first<0||section.indexOf(from,first+1)>=0)fail('Edit must match exactly once in selected scope');
  pos=base+first
 }
 const edited=s.slice(0,pos)+to+s.slice(pos+from.length);T.checkSource(edited,policy.limits);return edited
}
function value(v){if(v===undefined)return null;if(Object.is(v,-0))return '-0';if(!Number.isFinite(v))return String(v);return v}
// Bound derived data to the compiled program's lifetime. Cache serialized
// output, never mutable objects handed to a caller. Input is still counted.
const graphs=new WeakMap(),lastSelection=new WeakMap(),packed=new WeakMap(),exportsWasm=new WeakMap();
function manualBytes(r,s){
 if(!exportsWasm.has(r))exportsWasm.set(r,T.compile(s,{skipCompact:true,limits:policy.limits}).bytes);
 return exportsWasm.get(r)
}
async function selectContext(q,s,r){
 let graph=graphs.get(r);
 if(!graph){graph=G.graph(r.ast);graphs.set(r,graph)}
 const i=idFor(s);
 if(q.m==='map'){
  remember(s,r);
  return {i,...G.map(graph)}
 }
 const depth=q.d===undefined?1:q.d,budget=q.b??1200;
 if(!Number.isInteger(depth)||depth<0||depth>4)fail('Depth: 0..4');
 const key=JSON.stringify([q.m,q.g,q.q,depth]);
 let cached=lastSelection.get(r);
 if(!cached||cached.key!==key){
  const targets=q.m==='context'?G.select(graph,q.q):null;
  const pool=[];
  if(targets&&!targets.length){
   pool.push(JSON.stringify({i,targets,reason:'No matching symbols. Select function names using map.',...G.map(graph)}))
  }else{
   for(let d=depth;d>=0;d--){
    try{
     const result=G.pick(graph,s,targets??q.g,d);
     const json=JSON.stringify({i,...(targets?{targets}:{}),...result});
     if(json!==pool.at(-1))pool.push(json)
    }catch(e){
     if(!(e instanceof RangeError)||d===0)throw e
    }
   }
  }
  const {counts}=await TOK.count(pool);
  cached={key,pool,counts};lastSelection.set(r,cached)
 }
 const at=cached.counts.findIndex(n=>n<=budget);
 if(at<0)fail('Budget too small for requested context; use map or increase b');
 remember(s,r);
 return JSON.parse(cached.pool[at])
}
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
 let old=Number.isSafeInteger(q.i)?cache.get(q.i)??drafts.get(q.i):null;
 if(q.i!==undefined&&!old)fail('Unknown/expired ID');
 if(old&&!old.r&&q.e===undefined)fail('Draft requires edits');
 if(q.p!==undefined&&typeof q.p!=='string')fail('Invalid path');if(q.b!==undefined&&(!['get','context'].includes(q.m)||!Number.isSafeInteger(q.b)||q.b<32||q.b>100000))fail('b: valid context token budget 32..100000');if(q.g!==undefined&&q.m!=='get'||q.q!==undefined&&q.m!=='context'||q.d!==undefined&&!['get','context'].includes(q.m))fail('Unexpected selection argument');let s=old?old.source:q.p!==undefined?readSource(q.p):q.s;if(!old){const prior=cache.get(idFor(s));if(prior&&prior.source!==s)fail('Source fingerprint collision');if(prior)old=prior}
 if(q.e!==undefined){
  if(q.i===undefined||!old||!Array.isArray(q.e)||q.e.length<1||q.e.length>64)fail('Edits require prior ID; 1..64');
  for(const pair of q.e){
   if(!old.r&&pair?.length===3)fail('Draft needs exact text or position edits');
   s=edit(s,pair)
  }
 }
 // Keep the downloadable module's manual __fuel ABI. The in-process
 // version resets its own fuel only at external entry points.
 const reuse=old?.r&&s===old.source;
 if(q.m==='pack'&&reuse&&packed.has(old.r))return H.addWarnings({i:remember(s,old.r),s:packed.get(old.r)},old.r.warnings??[]);
 let r;
 try{r=reuse?old.r:T.compile(s,{skipCompact:true,autoFuel:true,limits:policy.limits})}
 catch(e){
  if(q.m==='check'&&e instanceof T.TrashError&&s.length<=policy.limits.sourceUnits)
   e.details={...e.details,draft:remember(s,null)};
  throw e
 }
 let i;
 if(['map','get','context'].includes(q.m))return selectContext(q,s,r);
 if(q.m==='full'){i=remember(s,r);return H.addWarnings({i,s},r.warnings??[])}
 if(q.m==='check'){i=remember(s,r);return H.addWarnings({i},r.warnings??[])}
 if(q.m==='pack'){const candidates=new Set([T.compact(r.ast)]);for(const arrays of [true,false])for(const functions of [true,false])for(const threshold of [3,8,15])for(let seed=0;seed<24;seed++)candidates.add(T.compact(r.ast,{arrays,functions,threshold,seed}));
  const texts=[...candidates].filter(x=>x.length<=policy.limits.sourceUnits);if(!texts.length)texts.push(s);let best=texts[0],score=Infinity;for(let at=0;at<texts.length;at+=128){const batch=texts.slice(at,at+128),result=await TOK.count(batch);for(let j=0;j<batch.length;j++)if(result.counts[j]<score){score=result.counts[j];best=batch[j]}}
  try{T.lex(best,policy.limits)}catch(e){if(e.details?.code!=='LIMIT_TOKENS')throw e;best=s}
  if(!T.same(r.bytes,T.compile(best,{skipCompact:true,autoFuel:true,limits:policy.limits}).bytes))fail('Token optimization changed WASM');
  if(!T.same(manualBytes(r,s),T.compile(best,{skipCompact:true,limits:policy.limits}).bytes))fail('Packed export changed WASM');
  packed.set(r,best);i=remember(s,r);return H.addWarnings({i,s:best},r.warnings??[])}
 if(q.m==='wasm'){const bytes=manualBytes(r,s);i=remember(s,r);return H.addWarnings({i,b:Buffer.from(bytes).toString('base64')},r.warnings??[])}
 let calls=q.c??[['run']];if(!Array.isArray(calls)||calls.length<1||calls.length>128)fail('Calls: 1..128');
 const sig=new Map(r.ast.functions.map(f=>[f.name,f.localTypes.slice(0,f.params.length)]));sig.set('run',[]);
 // Validate entire batch before running; new WASM instance per request, no cross-request mutable program state.
 for(const c of calls){if(!Array.isArray(c)||!sig.has(c[0])||c.length!==sig.get(c[0]).length+1||!c.slice(1).every((x,j)=>typeof x==='number'&&Number.isFinite(x)&&(['f64','f32'].includes(sig.get(c[0])[j])||Number.isInteger(x)&&x>=-2147483648&&x<=2147483647)))fail('Invalid call: '+c?.[0])}
 let module=modules.get(r);if(!module){module=T.attachMap(await WebAssembly.compile(r.bytes),r.bytes);modules.set(r,module)}
 let runtime=await T.createRuntime(module,{maxSteps:policy.maxSteps}),total=0,n=0,maxUsed=0,out=[];
 for(const c of calls){const v=runtime.call(c[0],...c.slice(1));total+=v.steps;maxUsed=Math.max(maxUsed,v.steps);n+=v.output.join('').length;if(total>250000||n>65536)fail('Request limit');out.push([value(v.value),v.output,v.steps])}
 i=remember(s,r);return H.addWarnings({i,r:out},[...(r.warnings??[]),T.runtimeWarning(maxUsed,policy.maxSteps)])
}
function error(e){e=T.explainRuntime(e);return {e:e.message,l:e.line??null,c:e.column??null,...e.details}}
async function main(){
 const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
 for await(const line of rl){if(!line.trim())continue;let q;try{if(line.length>policy.wireUnits)fail('Request too long');q=JSON.parse(line);if(q.method){let result;switch(q.method){
 case'initialize':result={protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'trash-ai',version:require('./package.json').version}};break;
 case'ping':result={};break;
 case'tools/list':result={tools:[tool]};break;
 case'tools/call':{if(q.params?.name!=='trash')fail('Unknown tool');try{result={content:[{type:'text',text:JSON.stringify(await request(q.params.arguments))}]}}catch(e){result={isError:true,content:[{type:'text',text:JSON.stringify(error(e))}]}}break}
 default:if(q.id===undefined)continue;fail('Unknown method')}
 if(q.id!==undefined)console.log(JSON.stringify({jsonrpc:'2.0',id:q.id,result}));
 }else console.log(JSON.stringify(await request(q)))}catch(e){console.log(JSON.stringify(q?.method?{jsonrpc:'2.0',id:q.id??null,error:{code:-32603,message:e.message}}:error(e)))}
 }
}
if(require.main===module){const n=process.argv.indexOf('--root'),k=process.argv.indexOf('--tokenizer');describePolicy();if(n>=0)setRoot(process.argv[n+1]);if(k>=0)TOK.configure(process.argv[k+1]);main().finally(()=>TOK.close())}module.exports={request,tool,RULES,setRoot,close:TOK.close};
