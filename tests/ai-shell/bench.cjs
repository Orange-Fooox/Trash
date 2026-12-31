'use strict';
const assert=require('node:assert/strict'), cp=require('node:child_process'),fs=require('node:fs'),{performance}=require('node:perf_hooks');
const old=require('./trash-cli-baseline.cjs').request,neo=require('../../trash-ai.cjs'),T=require('../../compiler');
const examples=[
 ['arithmetic','$f(a,b){^a*b+3}',[['f',7,9],['f',-4,8]],['+3','+4']],
 ['array','@a[32];$put(i,v){a[i]=v;^a[i]}$get(i){^a[i]}',[['put',7,42],['get',7]],['[32]','[64]']],
 ['loop','$sum(n){@i=0;@s=0;~n{s=s+i;i=i+1}^s}',[['sum',100],['sum',200]],['s=s+i','s=s+i+1']],
 ['branch','$g(a,b){?a>b{^a}:{^b}}',[['g',3,2],['g',-2,8]],['a>b','a<b']],
 ['f64','$foo(a:f64,b:f64):f64{^(a+b)/2.0}',[['foo',2.5,4.5],['foo',-0.5,9]],['/2.0','/4.0']]
];
const obj=(s,c)=>({action:'run',source:s,calls:c.map(([name,...args])=>({name,args}))});
const compare=(a,b)=>assert.deepEqual(b.r,a.calls.map(x=>[x.nonFinite??(x.negativeZero?'-0':x.value??null),x.output,x.steps]));
const median=x=>x.sort((a,b)=>a-b)[Math.floor(x.length/2)];
async function main(){
 const oldwire=JSON.parse(cp.execFileSync(process.execPath,['trash-mcp.cjs'],{input:'{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n'})).result;
 const newwire={tools:[neo.tool]};
 let rows=[];
 for(const [name,s,c,e] of examples){
  const a=obj(s,c),b={s,c},x=await old(a),y=await neo.request(b);compare(x,y);
  let again={i:y.i,c},oldAgain=obj(s,c),z=await neo.request(again);compare(x,z);
  let edited=s.replace(...e),oldEdited=obj(edited,c),newEdited={i:y.i,e:[e],c},m=await old(oldEdited),n=await neo.request(newEdited);compare(m,n);
  assert(T.same(T.compile(s).bytes,Buffer.from((await neo.request({i:y.i,m:'wasm'})).b,'base64')));
  assert(T.same(T.compile((await neo.request({i:y.i,m:'pack'})).s).bytes,T.compile(s).bytes));
  await assert.rejects(()=>neo.request({i:y.i,e:[['no-such-token','x']]}));compare(x,await neo.request(again));
  const times={old:[],fresh:[],reuse:[]};for(let k=0;k<101;k++){
   for(const [key,f] of [['old',()=>old(a)],['fresh',()=>neo.request(b)],['reuse',()=>neo.request(again)]]){
    const t=performance.now();await f();if(k>10)times[key].push(performance.now()-t);
   }
  }
  rows.push({name,oldRequests:[a,oldAgain,oldEdited],newRequests:[b,again,newEdited],oldResponses:[x,x,m],newResponses:[y,z,n],timingMs:Object.fromEntries(Object.entries(times).map(([k,v])=>[k,median(v)]))});
 }
 await assert.rejects(()=>neo.request({s:'>1',i:'abc'}));await assert.rejects(()=>neo.request({s:'>1',c:[['bad']]}));await assert.rejects(()=>neo.request({s:'@a[2];$f(){^a[2]}',c:[['f']]}));await assert.rejects(()=>neo.request({s:'&1{}'}));
 let st=await neo.request({s:'@a[2];$f(){a[0]=a[0]+1;^a[0]}',c:[['f'],['f']]});assert.deepEqual(st.r.map(v=>v[0]),[1,2]);assert.equal((await neo.request({i:st.i,c:[['f']]})).r[0][0],1);
 const float=await neo.request({s:'$div(x:f64,y:f64):f64{^x/y}',c:[['div',0,0],['div',1,0],['div',-0,1]]});assert.deepEqual(float.r.map(x=>x[0]),['NaN','Infinity','-0']);
 const r=cp.execFileSync(process.execPath,['trash-ai.cjs'],{input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'trash',arguments:{s:'>10'}}})+'\n'});assert.equal(JSON.parse(JSON.parse(r).result.content[0].text).r[0][1][0],'10');
 fs.writeFileSync('tests/ai-shell/wire-results.json',JSON.stringify({oldwire,newwire,rows},null,2));console.log('PASS 5 workloads; edit, reuse, identical WASM, bounds, fuel, float, fresh state, MCP');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>neo.close());
