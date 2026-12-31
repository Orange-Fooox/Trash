'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {Project} = require('../../project.cjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'trash-regression-'));
const cases = path.join(dir,'suite.json'), spec = {entry:'bag.get',modules:{bag:{}}};
function load(code) {
  const project = new Project({cases});
  project.build(spec,new Map([['bag',code]]));
  return project;
}
try {
  const reported = {calls:[{fn:'bag.put',args:[6]},{fn:'bag.get',expect:6,output:['6']},{fn:'bag.get'}]};
  const source = '@a[1];$put(x){a[0]=x;^0}$get(){>a[0];^a[0]}$ratio(x:f64):f64{^1.0/x}';
  const p = load(source.replace('=x;','=x+1;')), stale = load(source);
  const result = p.request({op:'check',test:reported});
  assert.equal(result.ok,false);
  assert.equal(result.index,1);
  assert.equal(result.actual.value,7);
  assert.equal(JSON.parse(fs.readFileSync(cases)).tests[0].calls.length,2);
  assert.equal(p.check(reported).tests,1);
  assert.throws(()=>stale.check(reported,true),/changed/);
  assert.throws(()=>stale.replay(),/changed/);
  assert.equal(p.replay().testId,result.testId);
  const fixed = load(source);
  assert.equal(fixed.replay().passed,1);
  assert.equal(fixed.check({calls:[{fn:'bag.get',expect:0}]},true).tests,2);
  assert.equal(fixed.check({calls:[{fn:'bag.ratio',args:[-0],expect:'-Infinity'}]},true).tests,3);
  assert.equal(load(source).replay().passed,3);
  assert.throws(()=>fixed.check({calls:[{fn:'bad.name'}]}),/Unknown/);
  assert.throws(()=>fixed.check({calls:[{fn:'bag.get',expected:0}]}),/fields/);
  assert.throws(()=>fixed.check({calls:[{fn:'bag.put',args:[1.2]}]}),/arguments/);
  assert.equal(fixed.replay().total,3);
  const broken = load(source.replace('^a[0]','^1/a[0]'));
  assert.equal(broken.check({calls:[{fn:'bag.get'}]}).trap,true);
  assert.equal(load(source).replay().passed,4);
  assert.equal(load(source.replace('>a[0]','>0')).replay().ok,false);
  assert.throws(()=>fixed.check({calls:[]}),/changed/);
  assert.throws(()=>load(source).check({calls:[]}),/calls/);
  fs.writeFileSync(cases,'{}');
  assert.throws(()=>load(source),/test file/);
  console.log('PASS persistent failures, trap capture, replay after repair, dedup, signed zero, stale writer and bad input');
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
