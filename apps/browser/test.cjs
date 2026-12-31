'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'), http=require('node:http'),path=require('node:path'),{performance}=require('node:perf_hooks'),{makeEngine}=require('./engine.cjs'),{address,linkAddress,makeSession,retrieve}=require('./browser.cjs'),{makeCompiler}=require('../../selfhost/bootstrap.cjs');
(async()=>{
 const render=await makeEngine(),checks=[];const test=(name,fn)=>{fn();checks.push(name)};
 const page='<html><head><title>Trash &amp; Test</title><style>HIDDEN</style><script>if (a < b) { x = "<b"; }</script></head><body><h1>Привет</h1><p>A <b>B</b> <i>C</i> &amp; &lt; &gt; &quot; &apos; &nbsp; &#x1F98A; <a href="/game?q=1&amp;p=2">Играй</a></p><img alt="Плакат" ><p>End</p><!-- HIDDEN --></body></html>';
 const a=render(page,40),t=a.runs.map(r=>r.text);
 test('title and entity decoding',()=>assert.equal(a.title,'Trash & Test'));
 test('unicode and entity decoding',()=>{for(const x of ['Привет','&','<','>','"',"'",'🦊','Плакат','Играй','End'])assert(t.includes(x),x)});
 test('raw scripts, styles and comments ignored',()=>assert(!t.join(' ').includes('HIDDEN')&&!t.join(' ').includes('if')));
 test('own layout heading and inline font',()=>{assert.equal(a.runs.find(x=>x.text==='Привет').scale,2);assert.equal(a.runs.find(x=>x.text==='B').style,1);assert.equal(a.runs.find(x=>x.text==='C').style,2)});
 test('href decoded',()=>assert.equal(a.runs.find(x=>x.text==='Играй').href,'/game?q=1&p=2'));
 test('resize with actual reflow',()=>assert(render(page,16).height>render(page,180).height));
 test('long word wraps and no glyph lost',()=>{const p=render('<p>'+'A'.repeat(200)+'</p>',20);assert.equal(p.runs.map(x=>x.text).join(''),'A'.repeat(200));assert(p.runs.every(x=>x.x+x.text.length*x.scale<=20))});
 test('malformed page returns safely',()=>assert(render('<p>ok<broken attr="unterminated',30).runs.some(x=>x.text==='ok')));
 test('default DuckDuckGo',()=>assert.equal(address('лучшие игры'),'https://html.duckduckgo.com/html/?q='+encodeURIComponent('лучшие игры')));
 test('safe link addresses',()=>{assert.equal(linkAddress('/path','https://example.org/x'),'https://example.org/path');assert.throws(()=>linkAddress('javascript:alert(1)','https://example.org'));assert.throws(()=>linkAddress('file:///etc/passwd','https://example.org'));assert.throws(()=>address('javascript:alert(1)'));});
 test('DuckDuckGo redirect href decoded',()=>assert.equal(linkAddress('/l/?uddg=https%3A%2F%2Fexample.org','https://duckduckgo.com'),'https://example.org/'));
 const server=http.createServer((q,r)=>{if(q.url==='/redirect'){r.writeHead(302,{location:'/one'});return r.end()}if(q.url==='/bad'){r.writeHead(404);return r.end()}r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end('<title>'+q.url+'</title><h1>Live '+q.url+'</h1><a href="/two">Next</a>')});
 await new Promise((res,rej)=>{server.once('error',rej);server.listen(0,'127.0.0.1',res)});
 try{
  const port=server.address().port,base='http://127.0.0.1:'+port,s=await makeSession();
  let v=await s.command({cmd:'new',cols:60}),id=v.id;
  test('start page gaming quick links',()=>{for(const h of ['https://store.steampowered.com/','https://store.epicgames.com/','https://www.gog.com/','https://itch.io/'])assert(v.runs.some(x=>x.href===h))});
  v=await s.command({cmd:'navigate',id,value:base+'/redirect'});test('real HTTP redirect and WASM layout',()=>{assert.equal(v.url,base+'/one');assert(v.runs.some(x=>x.text==='Live'))});
  v=await s.command({cmd:'link',id,value:v.runs.find(x=>x.text==='Next').href});test('real relative link navigation',()=>assert.equal(v.url,base+'/two'));
  v=await s.command({cmd:'back',id});test('back history',()=>assert.equal(v.url,base+'/one'));
  v=await s.command({cmd:'forward',id});test('forward history',()=>assert.equal(v.url,base+'/two'));
  let t2=await s.command({cmd:'new'});test('independent tabs',()=>{assert.notEqual(t2.id,id);assert.equal(t2.tabs.length,2)});
  v=await s.command({cmd:'navigate',id,value:base+'/bad'});test('visible HTTP error',()=>assert.equal(v.title,'Ошибка загрузки'));
  v=await s.command({cmd:'close',id});test('closing tab preserves other tab',()=>assert.equal(v.id,t2.id));
 }finally{server.close()}
 const c=await makeCompiler(Buffer.from(fs.readFileSync(path.join(__dirname,'../../selfhost/compiler.wasm.b64'),'utf8').trim(),'base64')),source=fs.readFileSync(path.join(__dirname,'engine.trash'),'utf8'),packed=Buffer.from(fs.readFileSync(path.join(__dirname,'engine.wasm.b64'),'utf8').trim(),'base64');
 test('reproducible Trash engine',()=>assert.deepEqual(Buffer.from(c(source)),packed));
 // Timings measure actual changed source recompilation, no cache shortcut.
 const times=[];for(let i=0;i<8;i++)c(source);for(let i=0;i<50;i++){let edit=source.replace('cols>512','cols>'+String(511-i%10));let begin=performance.now(),b=c(edit);assert(WebAssembly.validate(b));times.push(performance.now()-begin)}
 times.sort((a,b)=>a-b);
 const big='<h1>Test</h1>'+('<p>Текст для проверки <a href="/game">открыть страницу</a> и <strong>ссылка</strong></p>').repeat(850),rt=[];
 for(let i=0;i<5;i++)render(big);for(let i=0;i<25;i++){let start=performance.now();const o=render(big);assert(o.runs.length>=4000);rt.push(performance.now()-start)}rt.sort((a,b)=>a-b);
 console.log(JSON.stringify({checks:checks.length,passed:checks,wasmBytes:packed.length,changedEngineCompileMs:{median:times[25],p95:times[47],max:times[49]},largeHtml:{chars:big.length,medianMs:rt[12],p95Ms:rt[23]}},null,2))
})().catch(e=>{console.error(e.stack);process.exitCode=1})
