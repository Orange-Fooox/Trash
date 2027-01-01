'use strict';
const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process'),crypto=require('node:crypto');
const idFor=s=>parseInt(crypto.createHash('sha256').update(s).digest('hex').slice(0,13),16)+1;
const fns=n=>Array.from({length:n},(_,j)=>'$limfn'+j+'(){^'+j+'}').join('');
const exe=(args,lines,env={})=>{const p=spawnSync(process.execPath,['trash-ai.cjs','--tokenizer','tiktoken',...args],{input:lines.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:120000,env:{...process.env,...env}});assert.equal(p.status,0,p.stderr);return p.stdout.trim().split('\n').map(JSON.parse)};
const s='>17'+' '.repeat(40997),i=idFor(s),f=fns(225),id=idFor(f);
const [old]=exe([],[{s,m:'check'}]);assert.equal(old.code,'LIMIT_SOURCE');
const [checked,readback,over,retained,fuel,large,called,denied]=exe(
 ['--max-source-units=41000','--max-functions=250','--max-steps=9'],
 [{s,m:'check'},{i,m:'full'},{i,e:[['>17','>170']],m:'check'},{i,m:'full'},
  {s:'&1{}'},{s:f,m:'check'},{i:id,c:[['limfn224']]},{s:'>1',m:'check',limits:{sourceUnits:80000}}]);
assert.equal(checked.i,i);assert(checked.warnings.some(x=>x.code==='LIMIT_SOURCE_NEAR'));
assert.equal(readback.s,s);assert.equal(over.code,'LIMIT_SOURCE');assert.equal(retained.s,s);
assert.equal(fuel.code,'FUEL');assert.equal(fuel.maximum,9);
assert.equal(large.i,id);assert(large.warnings.some(x=>x.code==='LIMIT_FUNCTIONS_NEAR'));
assert.equal(called.r[0][0],224);assert.match(denied.e,/Invalid fields/);
const rpc=(id,name,args)=>({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}});
const [mcp]=exe(['--max-functions=1'],[rpc(1,'trash',{s:fns(2),m:'check'})]);
assert(mcp.result.isError);assert.equal(JSON.parse(mcp.result.content[0].text).code,'LIMIT_FUNCTIONS');
console.log('PASS R56 AI Shell opt-in, IDs/cache, safe edits, structured limits and separate fuel across JSONL/MCP')
