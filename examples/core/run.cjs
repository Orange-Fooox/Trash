'use strict';
const fs=require('node:fs');
const path=require('node:path');
const T=require('../../compiler.js');
(async()=>{
 const source=fs.readFileSync(path.join(__dirname,'numbers.trash'),'utf8');
 const compiled=T.verifyPack(source);
 const result=await T.run(compiled.bytes);
 const expected=['-2147483648','2147483647','7','-5','3','10','1','1','16','7','10'];
 if(JSON.stringify(result.output)!==JSON.stringify(expected)){
  console.error(result.output);
  process.exit(1);
 }
 console.log(JSON.stringify({example:'examples/core/numbers.trash',output:result.output,steps:result.steps}));
})().catch(e=>{console.error(e);process.exit(1)});
