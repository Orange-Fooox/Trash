#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
function buildStudio(output){
  const template=read('studio/studio.template.html'),compiler=read('compiler.js');
  assert.equal(template.split('__COMPILER__').length,2,'Compiler placeholder must occur once');
  assert(!/<\/script/i.test(compiler),'Compiler cannot contain an HTML closing script tag');
  const html=template.replace('__COMPILER__',()=>compiler);
  // Do not copy the repository, caches or user projects to Pages; just the local static app.
  const dir=path.resolve(output);
  fs.mkdirSync(dir,{recursive:false});
  for(const file of ['index.html','Trash-Studio.html'])fs.writeFileSync(path.join(dir,file),html,{flag:'wx',encoding:'utf8'});
  fs.writeFileSync(path.join(dir,'.nojekyll'),'',{flag:'wx'});
  fs.writeFileSync(path.join(dir,'LICENSE'),read('LICENSE'),{flag:'wx',encoding:'utf8'});
  const manifest={name:'Trash Studio',version:JSON.parse(read('package.json')).version,htmlBytes:Buffer.byteLength(html),studioSha256:sha(html),compilerSha256:sha(compiler),templateSha256:sha(template)};
  fs.writeFileSync(path.join(dir,'build.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  return manifest;
}
if(require.main===module){try{if(process.argv.length!==3)throw Error('Usage: node studio/build-pages.cjs NEW_OUTPUT_DIRECTORY');console.log(JSON.stringify(buildStudio(process.argv[2])))}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={buildStudio};
