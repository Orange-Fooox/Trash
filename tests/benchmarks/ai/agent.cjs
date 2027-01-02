'use strict';
// Pass a clean 0.5 checkout for the historical baseline, or --blood [binary] for paired replay.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const paired=process.argv[2]==='--blood';
const root=path.resolve(__dirname,'../../..'),baseline=!paired&&process.argv[2]&&path.resolve(process.argv[2]);
const apps={},TOK=require('../../../src/ai/tokenizer-client.cjs');
for(const [name,dir] of Object.entries({current:root,baseline})){
 if(!dir)continue;
 require(path.join(dir,fs.existsSync(path.join(dir,'src/ai/tokenizer-client.cjs'))?'src/ai/tokenizer-client.cjs':'tokenizer-client.cjs')).configure('tiktoken');
 apps[name]=require(path.join(dir,'trash-ai.cjs'))
}
const count=async q=>(await TOK.count([JSON.stringify(q)])).counts[0];
async function bench(){
 if(paired){
  if(process.argv.length>4)throw Error('Usage: node agent.cjs --blood [path-to-blood]');
  const report=await require('./paired-repair.cjs')(apps.current,TOK,process.argv[3]||process.env.BLOOD||'blood');
  console.log(JSON.stringify(report,null,2));
  return
 }
 const source=fs.readFileSync(path.join(root,'games/chess/chess.trash'),'utf8');
 const ids={},report={tokenizer:'o200k_base',backend:'tiktoken',warmMedianMs:{},repair:[]};
 for(const [name,a] of Object.entries(apps))ids[name]=(await a.request({s:source,m:'check'})).i;
 const i=ids.current;
 for(const [q,runs] of [[{m:'context',q:'legal',i,d:2},31],[{m:'pack',i},5]]){
  const names=Object.keys(apps),times={},expected=await apps.current.request(q);
  for(const name of names){
   times[name]=[];
   assert.deepEqual(await apps[name].request(q),expected)
  }
  for(let k=0;k<runs;k++)for(let j=0;j<names.length;j++){
   const name=names[(k+j)%names.length],t=performance.now(),x=await apps[name].request(q);
   times[name].push(performance.now()-t);assert.deepEqual(x,expected)
  }
  report.warmMedianMs[q.m]={runs,...Object.fromEntries(names.map(n=>[n,+times[n].sort((a,b)=>a-b)[runs>>1].toFixed(3)]))}
 }
 const full={s:source,m:'check'};
 for(const [needle,before,after] of [['!pseudo(f,t,prom)','pseudo','psuedo'],['^board[i]','board','boadr'],['@dx=t%8-f%8','8','8.0'],['^x>=0&&x<64','64','64.0'],['^attacked(k,-side)','side','sied']]){
  const s=source.replace(needle,needle.replace(before,after));
  assert.notEqual(s,source);
  let e;
  try{await apps.current.request({s,m:'check'})}catch(err){e=err}
  assert(e?.details?.draft);
  if(e.details.code==='NAME')assert.equal(e.details.suggest,before);
  const edit={m:'check',i:e.details.draft,e:[[e.line,e.column,after,before]]};
  const fixed=await apps.current.request(edit);
  assert.equal(fixed.i,i);
  assert.equal((await apps.current.request({i:fixed.i,m:'full'})).s,source);
  report.repair.push({error:e.details.code,change:[after,before],resendTokens:await count(full),editTokens:await count(edit)})
 }
 console.log(JSON.stringify(report,null,2))
}
bench().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Object.values(apps).forEach(a=>a.close()))
