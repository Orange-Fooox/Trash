'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),http=require('node:http'),cp=require('node:child_process');
const vm=require('node:vm');
const {buildStudio}=require('../studio/build-pages.cjs'),{writeBundle}=require('../release/build-core.cjs');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'trash-r58-'));
const read=f=>fs.readFileSync(f,'utf8'),sha=d=>crypto.createHash('sha256').update(d).digest('hex');
const sample=name=>read(path.join(root,'examples/quickstart',name+'.trash')).trimEnd();
const lines=output=>output.trim().split('\n').map(JSON.parse);
const requests=[
  {id:1,action:'run',source:sample('hello')},
  {id:2,action:'run',source:sample('fizzbuzz')},
  {id:3,action:'run',source:sample('repair')},
  {id:4,action:'run',source:sample('repaired')},
  {id:5,action:'compile',source:'>42'},
  {id:6,action:'rules'}
].map(x=>JSON.stringify(x)).join('\n')+'\n';
const fizz='1\n2\nFizz\n4\nBuzz\nFizz\n7\n8\nFizz\nBuzz\n11\nFizz\n13\n14\nFizzBuzz';
(async()=>{
 const site=path.join(temp,'site'),core=path.join(temp,'core'),manifest=buildStudio(site),cli=writeBundle(core);
 assert.deepEqual(fs.readdirSync(site).sort(),['.nojekyll','LICENSE','Trash-Studio.html','build.json','index.html']);
 assert.equal(sha(read(path.join(site,'index.html'))),manifest.studioSha256);
 assert.equal(read(path.join(site,'index.html')),read(path.join(site,'Trash-Studio.html')));
 // Existing pack.py output must match the same compiler/template bytes exactly.
 assert.equal(read(path.join(site,'index.html')),read(path.join(root,'Trash-Studio.html')));
 assert.equal(sha(read(path.join(core,'trash.cjs'))),cli.cliSha256);
 assert.throws(()=>buildStudio(site));assert.throws(()=>writeBundle(core));
 const runCLI=f=>lines(cp.execFileSync(process.execPath,[f],{cwd:core,input:requests,encoding:'utf8'}));
 const baseline=runCLI(path.join(root,'trash-cli.cjs')),packed=runCLI(path.join(core,'trash.cjs'));
 assert.deepEqual(packed,baseline,'Portable CLI must preserve original JSON protocol');
 const limitRequests=[{id:7,action:'check',source:'$a(){^1}$b(){^2}'},{id:8,action:'check',source:'$a(){^1}$b(){^2}$c(){^3}'},{id:9,action:'run',source:'&1{}'}].map(x=>JSON.stringify(x)).join('\n')+'\n';
 const runBounded=f=>lines(cp.execFileSync(process.execPath,[f,'--max-functions=2','--max-steps=9'],{cwd:core,input:limitRequests,encoding:'utf8'}));
 const bound=runBounded(path.join(core,'trash.cjs'));
 assert.deepEqual(bound,runBounded(path.join(root,'trash-cli.cjs')));
 assert(bound[0].warnings.some(w=>w.code==='LIMIT_FUNCTIONS_NEAR'));
 assert.equal(bound[1].error.code,'LIMIT_FUNCTIONS');
 assert.equal(bound[2].error.code,'FUEL');
 assert.deepEqual(packed[0].output,['Привет, Trash!']);assert.equal(packed[1].output.join('\n'),fizz);
 assert.equal(packed[2].error.code,'NAME');assert.equal(packed[2].error.suggest,'input');assert.deepEqual(packed[3].output,['42']);
 assert(WebAssembly.validate(Buffer.from(packed[4].wasmBase64,'base64')));
 const coreOnly=process.argv.includes('--core-only');
 // Exercise the actual two inline scripts and generated compiler, with a minimal DOM
 // double. This checks click-handler outputs, not layout or real browser behavior.
 const html=read(path.join(site,'index.html'));
 const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 assert.equal(scripts.length,2);
 const elements=new Map([...html.matchAll(/id="([a-zA-Z]+)"/g)].map(m=>[m[1],{textContent:'',value:'',disabled:false,classList:{toggle(){}},addEventListener(){}}]));
 const buttons=[...html.matchAll(/data-ex="([a-zA-Z]+)"/g)].map(m=>({dataset:{ex:m[1]},setAttribute(){}}));
 const context=vm.createContext({document:{getElementById:id=>elements.get(id),querySelectorAll:()=>buttons,addEventListener(){}},TextEncoder,TextDecoder,WebAssembly,console});
 for(const js of scripts)vm.runInContext(js,context,{timeout:1000});
 const element=id=>elements.get(id),choose=name=>buttons.find(b=>b.dataset.ex===name).onclick();
 assert.equal(element('src').value,sample('hello'));await element('run').onclick();
 assert.equal(element('output').textContent,'Привет, Trash!');
 choose('fizz');await element('run').onclick();assert.equal(element('output').textContent,fizz);
 choose('repair');await element('run').onclick();assert.match(element('status').textContent,/inpt.*input/);assert(element('download').disabled);
 element('src').value=sample('repaired');await element('run').onclick();assert.equal(element('output').textContent,'42');
 let server,browser;
 const errors=[],requestsSeen=[];
 try{
  // Real HTTP, mounted under the repository prefix to mimic a GitHub project Pages site.
  const allowed=new Set(['/Trash/','/Trash/index.html','/Trash/Trash-Studio.html','/Trash/build.json']);
  server=http.createServer((req,res)=>{
   if(!allowed.has(req.url)){res.writeHead(404);return res.end()}
   const name=req.url==='/Trash/'?'index.html':req.url.slice('/Trash/'.length);
   res.writeHead(200,{'Content-Type':name.endsWith('.json')?'application/json':'text/html; charset=utf-8'});
   res.end(fs.readFileSync(path.join(site,name)));
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const prefix='http://127.0.0.1:'+server.address().port+'/Trash/';
  const response=await fetch(prefix);
  assert.equal(response.status,200);assert.equal(sha(Buffer.from(await response.arrayBuffer())),manifest.studioSha256);
  const download=await fetch(prefix+'Trash-Studio.html');
  assert.equal(download.status,200);assert.equal(sha(Buffer.from(await download.arrayBuffer())),manifest.studioSha256);
  if(coreOnly){
   console.log(JSON.stringify({ok:true,version:manifest.version,inlineUiLogic:true,localHttpExact:true,portableCliRequests:packed.length+bound.length,examples:3,sha256:manifest.studioSha256,realBrowser:'not tested in core-only mode'}));return;
  }
  const {chromium}=require('playwright');
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox']});
  const desktop=await browser.newPage({viewport:{width:1440,height:950},acceptDownloads:true});
  desktop.on('pageerror',e=>errors.push(e.message));desktop.on('request',r=>requestsSeen.push(r.url()));
  await desktop.route('**/*',r=>r.request().url().startsWith(prefix)?r.continue():r.abort());
  const start=performance.now();
  await desktop.goto(prefix);
  assert.equal(await desktop.locator('#src').inputValue(),sample('hello'));
  const run=async()=>{await desktop.locator('#run').click();await desktop.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Выполнено'))};
  await run();assert.equal(await desktop.locator('#output').textContent(),'Привет, Trash!');
  const firstResultMs=Math.round(performance.now()-start);assert(firstResultMs<60000);
  await desktop.locator('[data-ex=fizz]').click();assert.equal(await desktop.locator('#src').inputValue(),sample('fizzbuzz'));
  await run();assert.equal(await desktop.locator('#output').textContent(),fizz);
  await desktop.locator('[data-ex=repair]').click();assert.equal(await desktop.locator('#src').inputValue(),sample('repair'));
  await desktop.locator('#run').click();assert.match(await desktop.locator('#status').textContent(),/inpt.*input/);assert(await desktop.locator('#download').isDisabled());
  await desktop.locator('#src').fill(sample('repaired'));await run();assert.equal(await desktop.locator('#output').textContent(),'42');
  const wasmDownload=desktop.waitForEvent('download');await desktop.locator('#download').click();const wasm=await wasmDownload;await wasm.saveAs(path.join(temp,'check.wasm'));assert(WebAssembly.validate(fs.readFileSync(path.join(temp,'check.wasm'))));
  const offlineDownload=desktop.waitForEvent('download');await desktop.getByRole('link',{name:'Скачать Studio'}).click();const file=await offlineDownload;await file.saveAs(path.join(temp,'offline.html'));
  assert.equal(sha(fs.readFileSync(path.join(temp,'offline.html'))),manifest.studioSha256);
  // The exact downloaded HTML starts without an HTTP server or external network resources.
  const offline=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  offline.on('pageerror',e=>errors.push(e.message));
  await offline.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort());
  await offline.context().setOffline(true);
  await offline.goto('file://'+path.join(temp,'offline.html'));
  await offline.locator('#run').tap();await offline.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Выполнено'));
  assert.equal(await offline.locator('#output').textContent(),'Привет, Trash!');
  assert(await offline.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Mobile horizontal overflow');
  assert.deepEqual(errors,[]);assert(requestsSeen.every(u=>u.startsWith(prefix)),requestsSeen);
  console.log(JSON.stringify({ok:true,version:manifest.version,firstResultMs,offlineDownloaded:true,mobile:true,wasmDownload:true,repair:true,examples:3,portableCliRequests:packed.length+bound.length,networkRequests:requestsSeen.length,externalRequests:0,pageErrors:errors,sha256:manifest.studioSha256}));
 }finally{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
