'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8').replace(/\r\n/g,'\n');
const studio=read('Trash-Studio.html'),source=read('compiler.js');
assert.equal(studio,read('studio/studio.template.html').replace('__COMPILER__',()=>source));
const browser={TextEncoder,TextDecoder};
vm.runInNewContext(source,browser);
(async()=>{
 const cases=[...read('docs/LANGUAGE.md').matchAll(/~~~trash\n([\s\S]*?)~~~/g)];
 const expected=[['7','11'],['Лис','6','1'],['1','5'],[]];
 assert.equal(cases.length,expected.length);
 for(const [i,[,src]] of cases.entries()){
   const code=browser.Trash.verifyPack(src);
   assert.deepEqual([...(await browser.Trash.run(code.bytes)).output],expected[i])
 }
 console.log('PASS Studio embedded compiler and executable handbook')
})().catch(e=>{console.error(e);process.exitCode=1})
