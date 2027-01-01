#!/usr/bin/env node
'use strict';
// Bundle the published JSONL CLI and JS compiler into one script. No new compiler code.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function bundleCLI(){
 const compiler=read('compiler.js'),limits=read('src/limits.cjs'),release=JSON.parse(read('package.json')).version,cli=read('trash-cli.cjs').replace(/^#![^\n]*\n/,'');
 const imports="T=require('./compiler.js')",version="const release=require('./package.json').version;",policy="H=require('./src/limits.cjs')",limitImport="T=require('../compiler.js')";
 for(const key of [imports,version,policy])assert.equal(cli.split(key).length,2,'CLI interface changed: '+key);
 assert.equal(limits.split(limitImport).length,2,'Limit policy interface changed');
 return "#!/usr/bin/env node\n'use strict';\nconst embeddedTrash=(()=>{const module={exports:{}};const exports=module.exports;\n"+compiler+"\nreturn module.exports;})();\nconst embeddedLimits=(()=>{const module={exports:{}};const exports=module.exports;\n"+limits.replace(limitImport,'T=embeddedTrash')+"\nreturn module.exports;})();\n"+cli.replace(imports,'T=embeddedTrash').replace(policy,'H=embeddedLimits').replace(version,'const release='+JSON.stringify(release)+';');
}
function writeBundle(output){
 const dir=path.resolve(output);fs.mkdirSync(dir,{recursive:false});
 const cli=bundleCLI(),version=JSON.parse(read('package.json')).version;
 fs.writeFileSync(path.join(dir,'trash.cjs'),cli,{flag:'wx',encoding:'utf8',mode:0o755});
 fs.writeFileSync(path.join(dir,'LICENSE'),read('LICENSE'),{flag:'wx',encoding:'utf8'});
 fs.writeFileSync(path.join(dir,'README.txt'),[
  'Trash '+version+' — portable JSONL compiler (Node.js 24+ required).',
  'This is a single-file JavaScript CLI, NOT a native compiler executable.',
  'Run without packages or Python:',
  '  printf \'{"action":"run","source":">42"}\\n\' | node trash.cjs',
  '  printf \'{"action":"rules"}\\n\' | ./trash.cjs',
  'For the AI Shell or the native backend, use the complete source repository.',
  'https://github.com/Orange-Fooox/Trash',''].join('\n'),{flag:'wx',encoding:'utf8'});
 fs.mkdirSync(path.join(dir,'examples'));
 for(const name of ['hello','fizzbuzz','repair','repaired'])fs.writeFileSync(path.join(dir,'examples',name+'.trash'),read('examples/quickstart/'+name+'.trash'),{flag:'wx',encoding:'utf8'});
 const manifest={version,core:'JSONL CLI',runtime:'Node.js >=24',cliSha256:sha(cli),compilerSha256:sha(read('compiler.js')),limitsSha256:sha(read('src/limits.cjs')),cliBytes:Buffer.byteLength(cli)};
 fs.writeFileSync(path.join(dir,'build.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 return manifest;
}
if(require.main===module){try{if(process.argv.length!==3)throw Error('Usage: node release/build-core.cjs NEW_OUTPUT_DIRECTORY');console.log(JSON.stringify(writeBundle(process.argv[2])))}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={bundleCLI,writeBundle};
