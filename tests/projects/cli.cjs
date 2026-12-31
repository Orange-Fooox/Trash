'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs');
const os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Project} = require('../../project.cjs');
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'trash-cli-project-'));
try {
  fs.cpSync(path.join(__dirname,'demo'),temp,{recursive:true});
  const cli = path.resolve(__dirname,'../../project.cjs');
  const file = path.join(temp,'math.trash'), original = fs.readFileSync(file,'utf8');
  const game = path.join(temp,'game.trash'), gameText = fs.readFileSync(game,'utf8');
  const change = path.join(temp,'change.json'), manifest = path.join(temp,'project.json');
  function exec(args,status,requests=[]) {
    const p = spawnSync(process.execPath,[cli,'project.json',...args,'--cases','suite.json'],{
      cwd:temp,encoding:'utf8',input:requests.map(q=>JSON.stringify(q)).join('\n')+'\n'
    });
    assert.equal(p.status,status,p.stdout+p.stderr);
    return p.stdout.trim().split('\n').map(s=>JSON.parse(s));
  }
  const edit = {fn:'math.bonus',from:'n*5',to:'n*6'};
  const probe = {calls:[{fn:'game.score',args:[8]}]};
  const write = (e,extra={})=>fs.writeFileSync(change,JSON.stringify({op:'patch',edits:e,...extra}));
  assert.match(exec(['--replay'],1)[0].error,/No tests/);
  write([edit],{probe});
  assert.equal(exec(['--apply','change.json'],1)[0].written,false);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.equal(exec(['--replay'],0)[0].passed,1);
  write([{...edit,to:'5*n'},{fn:'game.score',from:'100+',to:'50+50+'}]);
  assert.match(exec(['--apply','change.json'],1)[0].error,/single/);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.equal(fs.readFileSync(game,'utf8'),gameText);
  write([{...edit,to:'5*n'}]);
  const out = path.join(temp,'out');
  assert.equal(Project.emit(manifest,out).built.length,2);
  assert.equal(exec(['--apply','change.json'],0)[0].written,true);
  assert.equal(fs.readFileSync(file,'utf8'),original.replace('n*5','5*n'));
  assert.deepEqual(Project.emit(manifest,out).built,['math']);
  assert.equal(Project.emit(manifest,out).reused,2);
  const jobs = Array.from({length:3},()=>probe);
  const rows = exec(['--stdio'],0,[{op:'parallel',jobs,workers:2},{op:'replay'},{op:'run',args:[8]}]);
  assert.equal(rows[1].results[2].last,140);
  assert.equal(rows[2].passed,1);
  assert.equal(rows[3].value,140);
  fs.writeFileSync(file,'$bonus(n){^n/0}');
  assert.equal(exec(['--replay'],1)[0].ok,false);
  const trap = exec(['--stdio'],0,[{op:'run',fn:'math.bonus',args:[99]}]);
  assert.match(trap[1].testId,/^[a-f0-9]{64}$/);
  assert.equal(exec(['--replay'],1)[0].total,2);
  console.log('PASS CLI atomic apply, rollback, incremental cache, replay exit codes, trap capture and ordered JSONL');
} finally {fs.rmSync(temp,{recursive:true,force:true})}
