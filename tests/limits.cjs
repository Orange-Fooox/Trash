'use strict';
const assert=require('node:assert/strict'),T=require('../compiler'),H=require('../src/limits.cjs');
const {spawnSync}=require('node:child_process');
const opts=limits=>({limits});
function failure(fn,code,used,maximum){
 assert.throws(fn,e=>e instanceof T.TrashError&&e.details.code===code&&
   (used===undefined||e.details.used===used)&&(maximum===undefined||e.details.maximum===maximum)&&
   typeof e.details.hint==='string')
}
function warning(r,code,used,maximum){assert(r.warnings?.some(w=>w.code===code&&w.used===used&&w.maximum===maximum))}
const fns=n=>Array.from({length:n},(_,j)=>'$limfn'+j+'(){^'+j+'}').join('');
(async()=>{
 assert.deepEqual(T.DEFAULT_LIMITS,{sourceUnits:40000,lexerTokens:32000,functions:224});
 assert(T.compile('>1').warnings===undefined);
 // Source limit measures UTF-16 code units, including surrogate pairs.
 const s='>"🦊"';assert.equal(s.length,5);
 failure(()=>T.compile(s,opts({sourceUnits:4})),'LIMIT_SOURCE',5,4);
 warning(T.compile(s,opts({sourceUnits:5})),'LIMIT_SOURCE_NEAR',5,5);
 assert(!T.compile('>1'+' '.repeat(5),opts({sourceUnits:10})).warnings);
 warning(T.compile('>1'+' '.repeat(6),opts({sourceUnits:10})),'LIMIT_SOURCE_NEAR',8,10);
 failure(()=>T.compile(';'.repeat(8),opts({lexerTokens:8})),'LIMIT_TOKENS',9,8);
 warning(T.compile(';'.repeat(7),opts({lexerTokens:10})),'LIMIT_TOKENS_NEAR',8,10);
 failure(()=>T.compile(fns(3),opts({functions:2})),'LIMIT_FUNCTIONS',3,2);
 warning(T.compile(fns(4),opts({functions:5})),'LIMIT_FUNCTIONS_NEAR',4,5);
 // Each historic default rejected the same programs, and opt-in permits
 // meaningful larger workloads. Check exact hard maxima + one over.
 const long='>17'+' '.repeat(79997);
 failure(()=>T.compile(long),'LIMIT_SOURCE',80000,40000);
 assert.equal((await T.run(T.verifyPack(long,opts({sourceUnits:80000})).bytes)).output[0],'17');
 failure(()=>T.compile(long+' ',opts({sourceUnits:80000})),'LIMIT_SOURCE',80001,80000);
 const tokens=';'.repeat(63999);
 failure(()=>T.compile(tokens,opts({sourceUnits:80000})),'LIMIT_TOKENS',32001,32000);
 const maxLex={sourceUnits:80000,lexerTokens:64000};
 assert(WebAssembly.validate(T.compile(tokens,opts(maxLex)).bytes));
 failure(()=>T.compile(tokens+';',opts(maxLex)),'LIMIT_TOKENS',64001,64000);
 assert.equal(T.compile(fns(224)).ast.functions.length,224);
 failure(()=>T.compile(fns(225)),'LIMIT_FUNCTIONS',225,224);
 const big=T.verifyPack(fns(448)+'>limfn447()',opts({functions:448}));
 assert.equal(big.ast.functions.length,448);
 assert.equal((await T.run(big.bytes)).output[0],'447');
 failure(()=>T.compile(fns(449),opts({functions:448})),'LIMIT_FUNCTIONS',449,448);
 const core=fns(448)+'>limfn447()',pad=';'.repeat(64000-T.lex(core).length);
 const combined=core+pad+' '.repeat(80000-core.length-pad.length);
 const both=T.compile(combined,opts({...T.HARD_LIMITS}));
 assert.equal(both.ast.functions.length,448);assert.equal((await T.run(both.bytes)).output[0],'447');
 for(const k of ['SOURCE','TOKENS','FUNCTIONS'])assert(both.warnings.some(w=>w.code==='LIMIT_'+k+'_NEAR'));
 for(const bad of [0,-1,NaN,Infinity,1.5,449])assert.throws(()=>T.compile('>1',opts({functions:bad})),e=>e.details.code==='LIMIT_CONFIG');
 assert.throws(()=>T.normalizeLimits({typo:4}),e=>e.details.code==='LIMIT_CONFIG');
 assert.deepEqual(H.hostPolicy(['--max-functions=350'],{TRASH_MAX_FUNCTIONS:'250',TRASH_MAX_STEPS:'17'}).limits,{sourceUnits:40000,lexerTokens:32000,functions:350});
 for(const args of [['--max-functions=0'],['--max-functions=450'],['--max-functions=NaN'],['--max-functions','2.1'],['--max-steps=50001'],['--max-functions=7','--max-functions=8']])assert.throws(()=>H.hostPolicy(args,{}),e=>e.details.code==='LIMIT_CONFIG');
 for(const autoFuel of [false,true]){
  const p=T.compile('$f(){&1{}^0}',{autoFuel}),rt=await T.createRuntime(p.bytes,{maxSteps:9});
  assert.throws(()=>rt.call('f'),e=>e.details.code==='FUEL'&&e.details.maximum===9&&e.details.hardMaximum===50000)
 }
 assert(T.runtimeWarning(7,10)===null);assert.equal(T.runtimeWarning(8,10).code,'FUEL_NEAR');
 const exe=(file,args,lines,env={})=>{const p=spawnSync(process.execPath,[file,...args],{input:lines.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',env:{...process.env,...env}});assert.equal(p.status,0,p.stderr);return p.stdout.trim().split('\n').map(JSON.parse)};
 const [okay,bad,fuel]=exe('trash-cli.cjs',['--max-functions=2','--max-steps=9'],[{action:'check',source:fns(2)},{action:'check',source:fns(3)},{action:'run',source:'&1{}'}]);
 warning(okay,'LIMIT_FUNCTIONS_NEAR',2,2);assert.equal(bad.error.code,'LIMIT_FUNCTIONS');assert.equal(fuel.error.code,'FUEL');assert.equal(fuel.error.maximum,9);
 const q={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'trash_check',arguments:{source:fns(3)}}};
 const [mcp]=exe('trash-mcp.cjs',['--max-functions=2'],[q]);assert.equal(JSON.parse(mcp.result.content[0].text).error.code,'LIMIT_FUNCTIONS');
 console.log('PASS R56 source/UTF16/lexer/function default and hard boundaries, warnings, host flags/env, independent fuel, JSONL/MCP')
})().catch(e=>{console.error(e);process.exitCode=1});
