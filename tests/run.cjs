'use strict';
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const scripts=[
 'tests/projects/properties.cjs',
 'tests/projects/shared.cjs',
 'tests/handbook.cjs',
 'tests/reference.cjs',
 'tests/contracts.cjs',
 'tests/language.cjs',
 'tests/diagnostics.cjs',
 'tests/limits.cjs',
 'tests/tests.cjs',
 'tests/tests-03.cjs',
 'tests/tests-04-f64.cjs',
 'tests/tests-f32.cjs',
 'tests/numeric-literals.cjs',
 'tests/bigint-v1.cjs',
 'tests/bigint-abi.cjs',
 'tests/bigint-project.cjs',
 'tests/bigint-arrays.cjs',
 'tests/bigint-globals.cjs',
 'tests/bigint-limb-kernel.cjs',
 'tests/bigint-portable.cjs',
 'tests/bigint-portable-control.cjs',
 'tests/bigint-portable-i32.cjs',
 'tests/bigint-portable-arrays.cjs',
 'tests/bigint-portable-session.cjs',
 'selfhost/capacity-test.cjs',
 'selfhost/bigint-test.cjs',
 'selfhost/bigint-abi-test.cjs',
 'selfhost/bigint-array-test.cjs',
 'selfhost/bigint-global-test.cjs',
 'tests/bigint-native-exe.cjs',
 'tests/tests-simd-f32.cjs',
 'tests/chess-test.cjs',
 'tests/benchmarks/perf/tests-perf.cjs',
 'tests/improvements.cjs',
 'tests/ai-shell/syntax.cjs',
 'tests/ai-shell/numeric.cjs',
 'tests/ai-shell/bulk.cjs',
 'tests/ai-shell/fill.cjs',
 'tests/ai-shell/branch-proof.cjs',
 'tests/ai-shell/array-proof-random.cjs',
 'tests/projects/test.cjs',
 'tests/projects/disk.cjs',
 'tests/projects/vendor.cjs',
 'tests/parser-fuzz.cjs',
 'tests/projects/verified.cjs',
 'examples/verified/demo.cjs',
 'examples/core/run.cjs'
];
if(process.argv.includes('--ai')){
 scripts.push(
  'tests/ai-shell/repair.cjs',
  'tests/ai-shell/limits.cjs',
  'tests/ai-shell/graph-test.cjs',
  'tests/ai-shell/scoped-patch.cjs',
  'tests/ai-shell/restart-mcp.cjs'
 );
}
let passed=0;
for(const script of scripts){
 console.log('>>> '+script);
 const child=spawnSync(process.execPath,[script],{cwd:root,stdio:'inherit',timeout:180000});
 if(child.status!==0){
  if(child.error)console.error(child.error);
  console.error('FAILED '+script);
  process.exit(1);
 }
 passed++;
}
console.log('Passed '+passed+'/'+scripts.length+' scripts on '+process.platform+' '+process.arch+' '+process.version);
