'use strict';
// Only embed the verified block IDs. Store each run as a count and an ID.
const fs = require('node:fs'),path = require('node:path');
const {reference,source} = require('./reference.cjs');
const {parse} = require('../../compiler.js');
async function inspect(input,output) {
  const {records,hits,hash}=await reference(true);
  const size=records.reduce((n,b)=>n+b.length,0);
  if(fs.statSync(input).size!==size) throw Error('Unexpected dump size');
  const data=fs.readFileSync(input);
  let offset=0;
  for(const r of records) {
    if(!data.subarray(offset,offset+r.length).equals(r)) throw Error('Native / WASM mismatch at record offset '+offset);
    offset+=r.length;
  }
  const vox=parse(source).arrays.find(a=>a.name==='vox');
  const start=size-records.at(-1).length+vox.base;
  const runs=[];
  for(let i=0;i<vox.size;i++) {
    const id=data.readInt32LE(start+4*i);
    if(id===runs.at(-1) && runs.at(-2)<255) runs[runs.length-2]++;
    else runs.push(1,id);
  }
  const html=fs.readFileSync(path.join(__dirname,'world.template.html'),'utf8')
    .replace('/*BLOCK_RUNS*/',Buffer.from(runs).toString('base64'))
    .replace('/*CHECKSUM*/',hash.toString(16))
    .replace('/*CONTACTS*/',hits.map(n=>n.toLocaleString('ru-RU')).join(' → '));
  fs.writeFileSync(output,html,{flag:'wx'});
}
if(require.main===module) inspect(process.argv[2],process.argv[3]||'Trash-World-r46.html')
  .catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={inspect};
