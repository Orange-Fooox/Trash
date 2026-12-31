'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const {Project} = require('../../project.cjs');
const p = new Project();
p.load(path.join(__dirname,'demo/project.json'));
const bad = {fn:'math.bonus',from:'n*5',to:'n*6'}, good = {...bad,to:'5*n'};
const before = p.bytes('math'), old = p.runtime();
assert.throws(()=>p.patch([bad]),/needs regression/);
assert.throws(()=>p.patch([bad],{calls:[{fn:'game.score',args:[8],expect:123}]}),/baseline/);
assert.throws(()=>p.patch([good,{...bad,from:'5*n',to:'missing'}]),/math/);
assert.deepEqual(p.bytes('math'),before);
const failed = p.request({op:'patch',edits:[bad],probe:{calls:[{fn:'game.score',args:[8]}]}});
assert.equal(failed.applied,false);
assert.equal(failed.probe.expected.value,140);
assert.equal(failed.probe.actual.value,148);
assert.equal(p.replay().passed,1);
assert.equal(p.edit(bad.fn,bad.from,bad.to).applied,false);
assert.deepEqual(p.bytes('math'),before);
const trap = p.patch([{...bad,to:'n/0'}]);
assert.equal(trap.applied,false);
assert.equal(trap.replay.failure.trap,true);
const done = p.patch([good]);
assert.equal(done.applied,true);
assert.deepEqual(done.built,['math']);
assert.equal(done.reused,1);
assert.equal(old.call(undefined,8).value,140);
assert.equal(p.runtime().call(undefined,8).value,140);
const broken = new Project();
broken.build({entry:'a.f',modules:{a:{}}},new Map([['a','$f(n){^n+1}']]));
assert.equal(broken.check({calls:[{fn:'a.f',args:[1],expect:1}]}).ok,false);
assert.equal(broken.patch([{fn:'a.f',from:'n+1',to:'n'}]).applied,true);
assert.equal(broken.replay().passed,1);
console.log('PASS transactional multi-edit, baseline probe, bad result, trap, ABI and repair');

// Exercise a real inventory transaction on the repository's gameplay source.
const world = fs.readFileSync(path.resolve(__dirname,'../../games/trashcraft/0.8/stage7/streaming-mode/world-full.trash'),'utf8');
const game = new Project();
game.build({entry:'w.gp_init',modules:{w:{}}},new Map([['w',world]]));
const calls = [
  {fn:'w.gp_init'}, {fn:'w.gp_slot_set',args:[0,3,8,0,0]},
  {fn:'w.gp_take',args:[0,3]}, {fn:'w.gp_slot_count',args:[0]}
];
const edit = {fn:'w.gp_take',from:'gpc[i]-n',to:'gpc[i]+n'};
const report = game.patch([edit],{calls});
assert.equal(report.applied,false);
assert.equal(report.probe.expected.value,5);
assert.equal(report.probe.actual.value,11);
assert.equal(game.replay().passed,1);
assert.equal(game.patch([{...edit,to:'gpc[i]-n-1'}]).applied,false);
assert.equal(game.patch([{...edit,to:'gpc[i]+(-n)'}]).applied,true);
console.log('PASS Trashcraft inventory 8-3: rejected 11 and 4, saved trace, accepted 5');
