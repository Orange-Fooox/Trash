'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const T=require('../../compiler'),A=require('../../trash-ai.cjs'),TOK=require('../../src/ai/tokenizer-client.cjs');
const request=A.request;
function errorOf(src){
 try{T.parse(src)}catch(e){assert(e instanceof T.TrashError);return e}
 assert.fail('Accepted '+src)
}
async function rejected(args){
 try{await request(args)}catch(e){assert(e instanceof T.TrashError);return e}
 assert.fail('Expected check error')
}
async function test(){
 const bool=errorOf('$f(x:f64){\n ?x{^1}\n ^0}');
 assert.deepEqual([bool.line,bool.column,bool.details.want,bool.details.got],[2,3,'i32','f64']);
 const arity=errorOf('$test(){^add(1)}$add(a,b){^a+b}');
 assert.deepEqual(arity.details,{code:'ARITY',fn:'test',want:2,got:1});
 for(const [src,l,c] of [['$a(x){\n ^x+0.5}',2,5],['@a[4];\n>a[1.0]',2,4],
  ['$f(x:f64){\n x++\n ^0}',2,3],['$a(){\n ^b(2)}$b(n:f64){^0}',2,5],
  ['$a(){\n ^2.0%1.0}',2,6],['@a[2];\n a[0]=1.0',2,7]]){
  const e=errorOf(src);assert.deepEqual([e.line,e.column],[l,c],src)
 }
 assert.equal(errorOf('$f(cat,car){^cap}').details.suggest,undefined);
 assert.equal(errorOf('$f(очки){^очик}').details.suggest,'очки');
 assert.equal(errorOf('$计算(数字){^数宇}').details.suggest,'数字');
 assert.equal(errorOf('$f(){^hepl()}$help(){^1}').details.suggest,'help');
 const s='@вес[4];@данные[5];\r\n$сумма(n){^dot_i32(вес,данные,0,n)}\r\n'+
  '$求和(n){^сумма(n)}\r\n$f(n){^求和(n)}\n$fastLoop(){^1}';
 const map=await request({s,m:'map'}),{i}=map;
 map.a.length=0;map.run.calls.push('bad');
 assert.deepEqual((await request({i,m:'map'})).a,['вес[4]','данные[5]']);
 assert.deepEqual((await request({i,m:'map'})).run.calls,[]);
 for(const [q,target] of [['СУММА','сумма'],['求和','求和'],['请检查求和函数','求和'],['f','f'],['loop','fastLoop'],['данные','сумма']]){
  const a=await request({i,m:'context',q,d:0});
  assert.deepEqual(a.targets,[target]);
  assert(s.includes(a.s))
 }
 const deep={i,m:'get',g:['f'],d:4};
 const complete=await request(deep),shallow=await request({...deep,d:0});
 assert.deepEqual(complete.a,['вес[4]','данные[5]']);
 const size=(await TOK.count([JSON.stringify(shallow)])).counts[0];
 const limited=await request({...deep,b:size});
 assert.deepEqual(limited,shallow);limited.missing.length=0;
 assert.deepEqual(await request({...deep,b:size}),shallow);
 await assert.rejects(request({...deep,b:32}),/Budget/);
 await assert.rejects(request({...deep,d:-1}),/Depth/);
 const many=Array.from({length:66},(_,j)=>'$fn'+j+'(){^1}').join('')+
  '$main(){'+Array.from({length:66},(_,j)=>'fn'+j+'();').join('')+'^0}';
 const high=await request({s:many,m:'get',g:['main'],d:2});
 assert.equal(high.missing.length,66);
 const broken='$a(x){^x+1}\r\n$дубль(x){\r\n ^x+1.0}\r\n$求和(n){^дубль(n)}';
 const err=await rejected({m:'check',s:broken}),draft=err.details.draft;
 assert.deepEqual([err.line,err.column,err.details.fn],[3,5,'дубль']);
 assert(Number.isSafeInteger(draft));
 await assert.rejects(request({i:draft}),/Draft requires edits/);
 await assert.rejects(request({i:draft,e:[[3,4,'1.0','1']]}),/mismatch/);
 await assert.rejects(request({i:draft,e:[[2,100,'1.0','1']]}),/column/);
 await assert.rejects(request({i:draft,e:[[3,5,'1.0','1'],['fail','x']]}),/exactly once/);
 const fixed=await request({i:draft,e:[[3,5,'1.0','1']],c:[['求和',5]]});
 assert.equal(fixed.r[0][0],6);
 const variant=await request({i:draft,e:[['1.0','2']],c:[['求和',5]]});
 assert.equal(variant.r[0][0],7);
 assert.notEqual(variant.i,fixed.i);
 const changed=await request({i:fixed.i,e:[['дубль','+1','+3']],c:[['求和',5]]});
 assert.equal(changed.r[0][0],8);
 for(let j=0;j<8;j++)await rejected({m:'check',s:'>bad'+j});
 await assert.rejects(request({i:draft,e:[['1.0','1']]}),/expired/);
 assert.equal((await request({i:fixed.i,c:[['求和',5]]})).r[0][0],6);
 const packed=await request({i,m:'pack'});
 assert.deepEqual(packed,await request({i,m:'pack'}));
 const wasm=await request({i,m:'wasm'});
 assert.deepEqual(Buffer.from(wasm.b,'base64'),Buffer.from(T.compile(packed.s).bytes));
 // Exercise both wire protocols, including diagnostic metadata on the error.
 const input={s:'$f(test){^tset}',m:'check'};
 const d=(await rejected(input)).details.draft;
 const rpc=(id,args)=>({id,jsonrpc:'2.0',method:'tools/call',params:{name:'trash',arguments:args}});
 const lines=[input,rpc(1,input),rpc(2,{i:d,e:[[1,11,'tset','test']],c:[['f',42]]})];
 const results=execFileSync(process.execPath,[path.join(__dirname,'../../trash-ai.cjs'),'--tokenizer','tiktoken'],
  {input:lines.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8'}).trim().split('\n').map(JSON.parse);
 assert(results[1].result.isError);
 assert.equal(results[0].suggest,'test');assert.equal(results[0].draft,d);
 assert.deepEqual(results[0],JSON.parse(results[1].result.content[0].text));
 assert.equal(JSON.parse(results[2].result.content[0].text).r[0][0],42);
 console.log('PASS diagnostics, multilingual context, budgets, immutable edits, eviction, JSONL + MCP')
}
TOK.configure('tiktoken');
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>A.close());
