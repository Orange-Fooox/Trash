'use strict';
const path = require('node:path'), {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname,'../..');
const scripts = ['regression','profile','patch','live','parallel','tune','cli'].map(name=>'tests/projects/'+name+'.cjs');
if (process.argv.includes('--full')) {
  scripts.push('tests/projects/x64.cjs','tests/projects/x64-checked.cjs','tests/projects/native-world.cjs','tests/benchmarks/r47/check.cjs',
    'tests/projects/test.cjs','tests/projects/disk.cjs',
    'tests/tests.cjs','tests/tests-03.cjs','tests/tests-04-f64.cjs','tests/chess-test.cjs',
    ...['branch-proof','array-proof-random','bulk','fill','numeric','syntax','repair','scoped-patch'].map(name=>'tests/ai-shell/'+name+'.cjs'));
}
let passed = 0;
for (const script of scripts) {
  console.log('>>> '+script);
  const child = spawnSync(process.execPath,[script],{cwd:root,stdio:'inherit',timeout:120000});
  if (child.status!==0) {
    if (child.error) console.error(child.error);
    process.exitCode = 1;
    console.error('FAILED '+script);
  } else passed++;
}
console.log('Passed '+passed+'/'+scripts.length+' scripts on '+process.platform+' '+process.arch+' '+process.version);
