#!/usr/bin/env node
'use strict';
// Optional Linux x64 executable. The small Node-dependent CLI remains separate.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {bundleCLI}=require('./build-core.cjs'),root=path.resolve(__dirname,'..');
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function build(output,license){
 assert.equal(process.version,'v24.24.0','Use the exact Node release');
 assert.equal(process.platform,'linux');assert.equal(process.arch,'x64');
 assert.equal(sha(license),'0d3371e921ea91519c5fb046f169eb2fb3ac3a9cee53d06a7e87604425dc491b','Use unmodified official Node v24.24.0 LICENSE including bundled dependency notices');
 const tool=path.join(__dirname,'sea-tooling/node_modules/postject');
 assert.equal(require(path.join(tool,'package.json')).version,'1.0.0-alpha.6');
 assert.equal(require(path.join(__dirname,'sea-tooling/node_modules/commander/package.json')).version,'9.5.0');
 const dir=path.resolve(output);fs.mkdirSync(dir);
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'trash-sea-'));
 try{
  const cli=path.join(scratch,'trash.cjs'),blob=path.join(scratch,'sea-prep.blob'),cfg=path.join(scratch,'sea-config.json'),exe=path.join(dir,'trash');
  fs.writeFileSync(cli,bundleCLI());
  fs.writeFileSync(cfg,JSON.stringify({main:"trash.cjs",output:"sea-prep.blob",disableExperimentalSEAWarning:true,useSnapshot:false,useCodeCache:false,execArgvExtension:'none'}));
  cp.execFileSync(process.execPath,['--experimental-sea-config','sea-config.json'],{cwd:scratch,stdio:'inherit'});
  fs.copyFileSync(process.execPath,exe);fs.chmodSync(exe,0o755);
  cp.execFileSync(process.execPath,[path.join(tool,'dist/cli.js'),exe,'NODE_SEA_BLOB',blob,'--sentinel-fuse','NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'],{stdio:'inherit'});
  fs.copyFileSync(path.join(root,'LICENSE'),path.join(dir,'LICENSE'));
  fs.copyFileSync(license,path.join(dir,'NODE-LICENSE'));
  fs.writeFileSync(path.join(dir,'THIRD-PARTY-NOTICES.txt'),'Node runtime and bundled dependencies: see complete NODE-LICENSE (Node.js v24.24.0).\nBuild tooling: postject 1.0.0-alpha.6 and commander 9.5.0 (MIT); not shipped as runtime dependencies.\n');
  const manifest={release:require('../package.json').version,runtime:process.version,target:'linux-x64',runtimeSha256:sha(process.execPath),nodeLicenseSha256:sha(license),cliSha256:sha(cli),executableSha256:sha(exe),executableBytes:fs.statSync(exe).size};
  fs.writeFileSync(path.join(dir,'build.json'),JSON.stringify(manifest,null,2)+'\n');
  fs.writeFileSync(path.join(dir,'SHA256SUMS'),['trash','LICENSE','NODE-LICENSE','THIRD-PARTY-NOTICES.txt','build.json'].map(n=>sha(path.join(dir,n))+'  '+n).join('\n')+'\n');
  return manifest;
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e}finally{fs.rmSync(scratch,{recursive:true,force:true})}
}
if(require.main===module){try{if(process.argv.length!==4)throw Error('Usage: node release/build-sea.cjs NEW_OUTPUT_DIRECTORY NODE_V24_24_0_LICENSE');console.log(JSON.stringify(build(process.argv[2],process.argv[3])))}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={build};
