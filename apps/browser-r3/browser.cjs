'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url'),{createInterface}=require('node:readline'),{spawn}=require('node:child_process');
const {makeEngine}=require('./engine.cjs');
const D=require('./dom.cjs'),{createRealm}=require('./realm.cjs'),{layoutDocument}=require('./layout.cjs'),R=require('./resources.cjs');
const Lexer=require('es-module-lexer');
const HOME='trash:start',MAX_BYTES=1_048_576;
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const START=`<!doctype html><html><head><title>Trash Browser</title></head><body><h1>Trash / browser</h1><p>Независимый экспериментальный HTML-движок. Без Chromium.</p><p>Введите адрес сайта или любой поисковый запрос в строку сверху.</p><h2>Игровые сервисы</h2><p><a href="https://store.steampowered.com/">Steam</a> · <a href="https://store.epicgames.com/">Epic Games</a> · <a href="https://www.gog.com/">GOG</a> · <a href="https://itch.io/">itch.io</a></p><h2>Интернет</h2><p><a href="https://duckduckgo.com/">DuckDuckGo</a> · <a href="https://www.wikipedia.org/">Wikipedia</a> · <a href="https://github.com/Orange-Fooox/Trash">Исходники Trash</a></p><p>Поддерживаются HTML, часть CSS, изображения и JavaScript в изолированной среде. Совместимость с современными сайтами пока неполная.</p></body></html>`;
function address(s,base){s=String(s).trim();if(!s)return HOME;if(s===HOME)return HOME;
 if(base&&/^https?:\/\//i.test(base))try{const u=new URL(s,base);if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password)return u.href}catch{}
 if(/^https?:\/\//i.test(s)){const u=new URL(s);if(u.username||u.password)throw Error('Адрес с паролем не поддерживается');return u.href}
 if(/^[a-z][a-z0-9+.-]*:/i.test(s))throw Error('Поддерживаются только HTTP и HTTPS');
 if(/^(?:localhost|(?:[a-z0-9-]+\.)+[a-z0-9-]+)(?::\d+)?(?:[/?#][^\s]*)?$/i.test(s))return (/^localhost/.test(s)?'http://':'https://')+s;
 return 'https://html.duckduckgo.com/html/?q='+encodeURIComponent(s)
}
function linkAddress(href,base){let u;try{u=new URL(href,base===HOME?'https://example.invalid/':base)}catch{throw Error('Некорректная ссылка')}
 if(!/^https?:$/.test(u.protocol)||u.username||u.password)throw Error('Ссылка заблокирована: неподдерживаемая схема');
 if((u.hostname==='duckduckgo.com'||u.hostname==='html.duckduckgo.com')&&u.pathname==='/l/'&&u.searchParams.get('uddg')){
 const dest=new URL(u.searchParams.get('uddg'));if(/^https?:$/.test(dest.protocol)&&!dest.username&&!dest.password)return dest.href;
 }
 return u.href
}
async function retrieve(url){if(url===HOME)return {url,html:START};
 const response=await fetch(url,{redirect:'follow',signal:AbortSignal.timeout(12000),headers:{'User-Agent':'TrashBrowser/0.1 (text HTML viewer)','Accept':'text/html,application/xhtml+xml,text/plain;q=0.8'}});
 if(!response.ok)throw Error('HTTP '+response.status+' '+response.statusText);
 const typ=response.headers.get('content-type')||'text/html';if(!/^(text\/html|application\/xhtml\+xml|text\/plain)(?:;|$)/i.test(typ))throw Error('Этот тип документа пока не отображается: '+typ.split(';')[0]);
 const reader=response.body.getReader();let n=0,chunks=[],truncated=false;
 try{for(;;){const q=await reader.read();if(q.done)break;let part=q.value;if(n+part.length>MAX_BYTES){part=part.subarray(0,MAX_BYTES-n);truncated=true}chunks.push(part);n+=part.length;if(truncated){await reader.cancel();break}}}finally{reader.releaseLock()}
 let encoding=/charset\s*=\s*["']?([^;"'\s]+)/i.exec(typ)?.[1]||'utf-8';let decoder;try{decoder=new TextDecoder(encoding)}catch{decoder=new TextDecoder('utf-8')}
 let html=decoder.decode(Buffer.concat(chunks));if(/^text\/plain/i.test(typ))html='<title>Текстовый документ</title><pre>'+esc(html)+'</pre>';
 if(truncated)html+='<p>Документ обрезан: достигнут лимит первого просмотра.</p>';
 return {url:response.url||url,html,truncated}
}
async function asset(src,base,type){if(!/^https?:/.test(base))throw Error('External resources only for HTTP pages');const r=await R.get(src,base,type,type==='css'?900000:450000);return new TextDecoder('utf-8').decode(r.bytes)}
async function imageAssets(root,url){
 let nodes=[];D.visit(root,n=>{if(n.tag==='img'&&n.attrs.src&&nodes.length<14)nodes.push(n)});let results={},remaining=6500000;
 if(!/^https?:/.test(url))return results;
 const tasks=await Promise.allSettled(nodes.map(async n=>{const r=await R.get(n.attrs.src,url,'image',1500000);return {id:n.id,mime:r.mime,url:r.url,bytes:r.bytes}}));
 for(const r of tasks)if(r.status==='fulfilled'){const x=r.value;if(x.bytes.length<=remaining){remaining-=x.bytes.length;results[x.id]={mime:x.mime,url:x.url,data:x.bytes.toString('base64')}}}
 return results
}
async function prepare(p){
 const dom=D.parseHTML(p.html),assets=D.gather(dom),styles=[],scripts=[],warnings=[];
 const load=async(q,type)=>q.inline!==undefined?q.inline:asset(q.src,p.url,type);
 // Public HTTPS cross-origin styles/scripts may be loaded; execution stays inside QuickJS.
 const work=await Promise.allSettled([...assets.styles.slice(0,14).map(a=>load(a,'css').then(x=>['css',x])),...assets.scripts.slice(0,12).map((a,i)=>load(a,'script').then(x=>['js',a.module?{source:x.slice(0,450000),url:a.src?new URL(a.src,p.url).href:p.url+'#inline-module-'+i}:x]))]);
 for(const r of work){if(r.status==='fulfilled'){let [kind,value]=r.value;(kind==='css'?styles:scripts).push(typeof value==='string'?value.slice(0,kind==='css'?900000:450000):value)}else warnings.push(String(r.reason?.message||r.reason))}
 let modules=new Map(),moduleBytes=0;
 if(scripts.some(x=>typeof x!=='string')){await Lexer.init();const queue=scripts.filter(x=>typeof x!=='string');for(const entry of queue)modules.set(entry.url,entry.source);for(let i=0;i<queue.length&&i<24;i++){const entry=queue[i];try{const [imports]=Lexer.parse(entry.source);for(const ref of imports){if(!ref.specifier||ref.type!=="static"||!(/^(?:\.\.?\/|\/|https?:)/.test(ref.specifier)))continue;const u=new URL(ref.specifier,entry.url).href;if(modules.has(u)||modules.size>=24)continue;const source=await asset(u,p.url,'script');moduleBytes+=source.length;if(moduleBytes>1000000)break;modules.set(u,source);queue.push({url:u,source});}}catch(e){warnings.push('Module: '+e.message)}}}
 let realm=null,tree=dom,title=assets.title,timers=0;
 try{realm=await createRealm(dom,p.url,scripts,async(u,base)=>{const r=await R.get(u,base,'text',262144);return new TextDecoder('utf-8').decode(r.bytes)},modules);if(realm){tree=realm.initial.root;title=realm.initial.title||title;timers=realm.initial.timers;warnings.push(...realm.errors)}}catch(e){warnings.push('JS: '+e.message)}
 let images=await imageAssets(tree,p.url);
 return {...p,dom:tree,styles,title,realm,timers,images,warnings,layout:null};
}
function defaultForm(page,node,values){
 if(!page.dom||!Number.isInteger(node))return null;let input=null,parents=new Map();D.visit(page.dom,(n,p)=>{if(p)parents.set(n.id,p);if(n.id===node)input=n});if(!input)return null;
 let type=(input.attrs.type||'').toLowerCase();if(!((input.tag==='button'&&type!=='button'&&type!=='reset')||(input.tag==='input'&&type==='submit')))return null;
 let form=input;while(form&&form.tag!=='form')form=parents.get(form.id);if(!form||String(form.attrs.method||'get').toLowerCase()!=='get')return null;
 let url=new URL(form.attrs.action||page.url,page.url);if(!/^https?:$/.test(url.protocol)||url.username||url.password)return null;let q=new URLSearchParams();
 D.visit(form,n=>{if(!['input','textarea','select','button'].includes(n.tag)||!n.attrs.name||n.attrs.disabled!==undefined)return;let t=(n.attrs.type||'').toLowerCase();if(['button','reset','file','password'].includes(t)||t==='submit'&&n.id!==node||['checkbox','radio'].includes(t)&&n.attrs.checked===undefined)return;let v=values?.[n.id]??n.attrs.value??'';if(n.tag==='select'&&v===''){let op=n.children.find(x=>x.attrs.selected!==undefined)||n.children.find(x=>x.tag==='option');if(op)v=op.attrs.value||D.content(op)}q.append(n.attrs.name,String(v).slice(0,4096))});
 for(const [k,v] of q)url.searchParams.append(k,v);return url.href
}
function dispose(p){if(p?.realm){p.realm.close();p.realm=null}}

async function makeSession(render=undefined, loader=retrieve){if(!render)render=await makeEngine();let next=1,tabs=new Map(),recent=[];
 const open=()=>{if(tabs.size>=12)throw Error('Лимит 12 вкладок');const id=next++;tabs.set(id,{history:[{url:HOME,html:START}],index:0,cols:84});return id};
 const view=(id)=>{const t=tabs.get(id);if(!t)throw Error('Нет вкладки');const p=t.history[t.index];if(p.dom&&(!p.layout||p.layoutCols!==t.cols)){p.layout=layoutDocument(p.dom,p.styles,p.title,render,t.cols*8+56,p.images);p.layoutCols=t.cols}const v=p.layout||render(p.html,t.cols);
 return {id,url:p.url,title:v.title||p.url,canBack:t.index>0,canForward:t.index<t.history.length-1,truncated:!!p.truncated||v.truncated,height:v.height||0,heightPx:v.heightPx||0,runs:v.runs,images:p.images||{},background:p.layout?.background??-1,cssRules:p.layout?.ruleCount??0,js:!!p.realm,timers:p.timers||0,jsErrors:p.warnings?.slice(0,5)||[],recent:recent.slice(0,12),tabs:[...tabs].map(([i,z])=>({id:i,title:z.title||z.history[z.index].url}))}}
 const push=(t,p)=>{dispose(t.history[t.index]);for(const old of t.history.splice(t.index+1))dispose(old);t.history.push(p);if(t.history.length>20)dispose(t.history.shift());t.index=t.history.length-1};
 async function command(q){if(!q||typeof q.cmd!=='string')throw Error('Команда нераспознана');
 let id=q.id,t=tabs.get(id);
 if(q.cmd==='new'){id=open();t=tabs.get(id)}
 else if(!t)throw Error('Нет вкладки');
 if(q.cmd==='close'){for(const p of t.history)dispose(p);tabs.delete(id);id=tabs.keys().next().value||open();t=tabs.get(id)}
 if(Number.isFinite(q.cols))t.cols=Math.max(16,Math.min(512,Math.floor(q.cols)));
 if(q.cmd==='click'){
  const p=t.history[t.index];
  if(p.realm&&Number.isInteger(q.node)){try{const r=await p.realm.click(q.node,q.values||{});p.dom=r.root;p.title=r.title||p.title;p.timers=r.timers;p.warnings=r.errors;p.layout=null;if(r.prevented)return view(id)}catch(e){p.warnings.push(e.message)}}
  if(q.value){q={...q,cmd:'link'}}else{let target=defaultForm(p,q.node,q.values);if(target)q={...q,cmd:'navigate',value:target};else return view(id);}
 }
 if(q.cmd==='tick'){const p=t.history[t.index];if(p.realm&&p.timers){const r=await p.realm.tick();p.dom=r.root;p.title=r.title||p.title;p.timers=r.timers;p.layout=null;}return view(id)}
 if(q.cmd==='navigate'||q.cmd==='link'||q.cmd==='reload'||q.cmd==='file'){
  let p,url;
  try{
   if(q.cmd==='file'){
    const f=path.resolve(String(q.path));if(!/\.(html?|txt)$/i.test(f))throw Error('Откройте HTML или TXT');
    const info=await fs.stat(f);if(!info.isFile()||info.size>MAX_BYTES)throw Error('Файл больше 1 МиБ');
    let html=await fs.readFile(f,'utf8');if(/\.txt$/i.test(f))html='<title>Текст</title><pre>'+esc(html)+'</pre>';p={url:pathToFileURL(f).href,html};
   }else{
    url=q.cmd==='link'?linkAddress(q.value,t.history[t.index].url):q.cmd==='reload'?t.history[t.index].url:address(q.value);
    if(url.startsWith('file:'))throw Error('Локальный файл открывайте через «Файл»');p=await loader(url);
   }
  }catch(e){p={url:url||t.history[t.index].url,html:'<title>Ошибка загрузки</title><h1>Не удалось открыть страницу</h1><p>'+esc(e.message)+'</p><p>Проверьте адрес, сеть или используйте текстовый сайт.</p>'}}
  if(p.url!==HOME){try{p=await prepare(p)}catch(e){p.warnings=['Renderer: '+e.message]}}
  if(q.cmd==='reload'){dispose(t.history[t.index]);t.history[t.index]=p}else push(t,p);
  if(/^https?:/.test(p.url)){recent=recent.filter(x=>x.url!==p.url);recent.unshift({url:p.url,title:p.title||p.url});recent=recent.slice(0,30)}
 }
 if(q.cmd==='back'&&t.index>0){dispose(t.history[t.index]);t.index--;}
 if(q.cmd==='forward'&&t.index<t.history.length-1){dispose(t.history[t.index]);t.index++;}
 const v=view(id);t.title=v.title;v.tabs.find(z=>z.id===id).title=v.title;return v
 }
 return {command};
}
async function worker(){const session=await makeSession();const rl=createInterface({input:process.stdin,crlfDelay:Infinity});for await(const l of rl){let req;try{req=JSON.parse(l);const value=await session.command(req);process.stdout.write(JSON.stringify({req:req.req,ok:true,value})+'\n')}catch(e){process.stdout.write(JSON.stringify({req:req?.req,ok:false,error:e.message})+'\n')}}}
if(require.main===module){if(process.argv.includes('--worker'))worker().catch(e=>{console.error(e);process.exitCode=1});else{
 const exe=process.env.TRASH_PYTHON||(process.platform==='win32'?'python':'python3');const p=spawn(exe,[path.join(__dirname,'window.py'),process.execPath],{stdio:'inherit'});p.on('error',e=>{console.error('Native Tk window requires Python with tkinter:',e.message);process.exitCode=1});p.on('exit',c=>process.exitCode=c||0)
}}
module.exports={address,linkAddress,retrieve,makeSession,START,prepare,defaultForm};
