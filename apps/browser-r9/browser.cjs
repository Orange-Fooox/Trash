'use strict';
const crypto=require('node:crypto'),fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url'),{createInterface}=require('node:readline'),{spawn}=require('node:child_process');
const {makeEngine}=require('./engine.cjs');
const D=require('./dom.cjs'),{createRealm}=require('./realm.cjs'),{layoutDocument}=require('./layout.cjs'),R=require('./resources.cjs');
const Lexer=require('es-module-lexer'),SVG=require('./svg-raster.cjs');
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
async function retrieveOnce(url){if(url===HOME)return {url,html:START};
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
async function retrieve(url){try{return await retrieveOnce(url)}catch(e){if(/timeout|timed out|ECONNRESET|EAI_AGAIN|socket hang up|fetch failed|aborted/i.test(String(e.message)))return retrieveOnce(url);throw e}}
async function settledLimit(items,fn,limit=4,signal){const result=new Array(items.length);let next=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{for(;;){let i=next++;if(i>=items.length)return;try{if(signal?.aborted)throw Error('Cancelled');result[i]={status:'fulfilled',value:await fn(items[i],i)}}catch(reason){result[i]={status:'rejected',reason}}}}));return result}
async function getRetry(u,base,kind,limit,signal){if(signal?.aborted)throw Error('Cancelled');try{return await R.get(u,base,kind,limit,{signal})}catch(e){if(signal?.aborted)throw Error('Cancelled');if(!/timeout|timed out|ECONNRESET|EAI_AGAIN|socket hang up/i.test(String(e.message)))throw e;return R.get(u,base,kind,limit,{signal})}}
function documentBase(root,page){let first=D.gather(root).base;if(!first||!/^https?:/.test(page))return page;try{const u=new URL(first,page);if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password)return u.href}catch{}return page}
function decodeText(r){const enc=/charset\s*=\s*["']?([^;"'\s]+)/i.exec(r.contentType||'')?.[1]||'utf-8';try{return new TextDecoder(enc).decode(r.bytes)}catch{return new TextDecoder('utf-8').decode(r.bytes)}}
async function assetRecord(src,base,type,origin=base,signal){if(!/^https?:/.test(origin))throw Error('External resources only for HTTP pages');let u=new URL(src,base);const r=await getRetry(u.href,origin,type,type==='css'?900000:1500000,signal);return {source:decodeText(r),url:r.url,requested:u.href}}
async function asset(src,base,type,origin=base,signal){return (await assetRecord(src,base,type,origin,signal)).source}
function cssQuoted(s,i){let q=s[i],j=i+1;while(j<s.length){if(s[j]==='\\'){j+=2;continue}if(s[j]===q)return {raw:s.slice(i+1,j),end:j+1};j++}return null}
function cssURL(s,i){const m=/^url\s*\(/i.exec(s.slice(i,i+12));if(!m)return null;let j=i+m[0].length;while(/\s/.test(s[j]||'')&&j<s.length)j++;let v;if(s[j]==='"'||s[j]==="'"){const q=cssQuoted(s,j);if(!q)return null;v=q.raw;j=q.end;while(/\s/.test(s[j]||'')&&j<s.length)j++}else{const from=j;while(j<s.length&&s[j]!==')'){if(s[j]==='\\')j+=2;else j++}v=s.slice(from,j).trim()}if(s[j]!==')')return null;return {raw:v,end:j+1}}
function rebaseCss(s,base){let out='',i=0;while(i<s.length){if(s.startsWith('/*',i)){let j=s.indexOf('*/',i+2);if(j<0)break;out+=' ';i=j+2;continue}if(s[i]==='"'||s[i]==="'"){const t=cssQuoted(s,i);if(!t){out+=s.slice(i);break}out+=s.slice(i,t.end);i=t.end;continue}if((i===0||!/[\w-]/.test(s[i-1]))&&/^url\s*\(/i.test(s.slice(i,i+12))){let t=cssURL(s,i);if(t){let v=t.raw;if(v&&!v.startsWith('#')&&!/^data:/i.test(v)&&!v.includes('\\')){try{const u=new URL(v,base);v=/^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:''}catch{v=''}out+='url('+JSON.stringify(v)+')'}else out+=s.slice(i,t.end);i=t.end;continue}}out+=s[i++]}return out}
function cssStatementEnd(s,i){let depth=0;for(;i<s.length;i++){if(s[i]==='"'||s[i]==="'"){const q=cssQuoted(s,i);if(!q)return -1;i=q.end-1;continue}if(s[i]==='(')depth++;else if(s[i]===')')depth--;else if(s[i]===';'&&depth===0)return i;else if(s[i]==='{'&&depth===0)return -1}return -1}
function importedWrap(css,tail){tail=tail.trim();if(!tail)return css;let layer=/^layer(?:\s*\(([^()]*)\))?/i.exec(tail),sup;if(layer)tail=tail.slice(layer[0].length).trim();sup=/^supports\(([^()]*)\)/i.exec(tail);if(sup)tail=tail.slice(sup[0].length).trim();if(tail)css='@media '+tail+'{'+css+'}';if(sup)css='@supports ('+sup[1]+'){'+css+'}';if(layer)css='@layer '+(layer[1]||'')+'{'+css+'}';return css}
async function expandCss(raw,base,pageUrl,state,warnings,stack=new Set(),depth=0,signal){if(signal?.aborted)throw Error('Cancelled');let s=rebaseCss(String(raw).slice(0,900000),base),i=0,out='';while(i<s.length){while(/\s/.test(s[i]||'')&&i<s.length)out+=s[i++];if(!/^@(?:charset|import|layer)\b/i.test(s.slice(i,i+16)))break;let end=cssStatementEnd(s,i);if(end<0)break;let statement=s.slice(i,end+1);i=end+1;if(!/^@import\b/i.test(statement)){out+=statement;continue}
let at=statement.search(/\s/);if(at<0)continue;while(/\s/.test(statement[at]||'')&&at<statement.length)at++;let token=statement[at]==='"'||statement[at]==="'"?cssQuoted(statement,at):cssURL(statement,at);if(!token||!token.raw){warnings.push('CSS import: invalid URL');continue}if(depth>=3||state.count>=12||state.bytes>=2000000){warnings.push('CSS import limit');continue}
try{let target=new URL(token.raw,base).href;if(!/^https?:$/.test(new URL(target).protocol)||stack.has(target))continue;if(signal?.aborted)throw Error('Cancelled');state.count++;let r=await assetRecord(target,base,'css',pageUrl,signal);if(stack.has(r.url))continue;state.bytes+=r.source.length;if(state.bytes>2000000){warnings.push('CSS import byte limit');continue}let branch=new Set([...stack,target,r.url]);let sheet=await expandCss(r.source,r.url,pageUrl,state,warnings,branch,depth+1,signal);out+=importedWrap(sheet,statement.slice(token.end,-1))}catch(e){warnings.push('CSS import: '+String(e.message||e))}}
return out+s.slice(i)}
function activeVisit(n,fn,parent=null){if(['template','noscript','iframe','object'].includes(n.tag))return;fn(n,parent);for(const c of n.children||[])activeVisit(c,fn,n)}
function srcsetCandidates(raw){const out=[];let s=String(raw||''),i=0;while(i<s.length&&out.length<40){while(i<s.length&&/[\s,]/.test(s[i]))i++;let start=i;while(i<s.length&&!/\s/.test(s[i]))i++;let u=s.slice(start,i),comma=u.endsWith(',');u=u.replace(/,+$/,'');if(!u)continue;let d='';if(!comma){while(i<s.length&&s[i]!==',')d+=s[i++];if(s[i]===',')i++}d=d.trim();if(!d||/^\d+(?:\.\d+)?x$|^\d+w$/.test(d))out.push({u,d:d||'1x'})}return out}
function imageSources(node,parent,viewport=1100){let lists=[];if(parent?.tag==='picture')for(const c of parent.children||[]){if(c===node)break;if(c.tag!=='source'||!c.attrs.srcset)continue;if(c.attrs.type&&!/^image\/(?:jpeg|png|gif|webp)$/i.test(c.attrs.type))continue;let include=true;for(const m of String(c.attrs.media||'').matchAll(/(min|max)-width\s*:\s*(\d+)px/gi)){if(m[1].toLowerCase()==='min'&&viewport<+m[2]||m[1].toLowerCase()==='max'&&viewport>+m[2])include=false}if(include){lists.push(c.attrs.srcset);break}}lists.push(node.attrs.srcset||node.attrs['data-srcset']||'');let result=[];const target=Number(node.attrs.width)||Math.min(viewport,640);for(const str of lists){let candidates=srcsetCandidates(str).map(x=>({...x,score:x.d.endsWith('w')?Math.abs(Math.log(Math.max(1,parseFloat(x.d))/target)):Math.abs(parseFloat(x.d)-1)}));candidates.sort((a,b)=>a.score-b.score);result.push(...candidates.slice(0,2).map(x=>x.u))}result.push(node.attrs.src,node.attrs['data-src'],node.attrs['data-original']);return [...new Set(result.filter(Boolean))].slice(0,4)}
function imageInfo(bytes){let w=0,h=0,mime='';if(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){w=bytes.readUInt32BE(16);h=bytes.readUInt32BE(20);mime='image/png'}else if(bytes.length>=10&&/^GIF8[79]a$/.test(bytes.toString('ascii',0,6))){w=bytes.readUInt16LE(6);h=bytes.readUInt16LE(8);mime='image/gif'}else if(bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'){mime='image/webp';if(bytes.length>=30&&bytes.toString('ascii',12,16)==='VP8X'){w=1+bytes.readUIntLE(24,3);h=1+bytes.readUIntLE(27,3)}else if(bytes.length>=25&&bytes.toString('ascii',12,16)==='VP8L'&&bytes[20]===0x2f){let v=bytes.readUInt32LE(21);w=1+(v&0x3fff);h=1+((v>>>14)&0x3fff)}else if(bytes.length>=30&&bytes.toString('ascii',12,16)==='VP8 '&&bytes[23]===0x9d&&bytes[24]===0x01&&bytes[25]===0x2a){w=bytes.readUInt16LE(26)&0x3fff;h=bytes.readUInt16LE(28)&0x3fff}}else if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216){mime='image/jpeg';for(let i=2;i+9<bytes.length;){if(bytes[i]!==255)break;while(bytes[i]===255)i++;let m=bytes[i++];if(m===0xda||m===0xd9)break;if(m>=0xd0&&m<=0xd7||m===1)continue;if(i+2>bytes.length)break;let len=bytes.readUInt16BE(i);if(len<2||i+len>bytes.length)break;if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m)&&len>=7){h=bytes.readUInt16BE(i+3);w=bytes.readUInt16BE(i+5);break}i+=len}}if(!mime||w<1||h<1||w>10000||h>10000||w*h>16000000)throw Error('Invalid or oversized raster image');return {mime,width:w,height:h}}
async function getRaster(src,url,signal){if(signal?.aborted)throw Error('Cancelled');let r;if(/^data:/i.test(src)){let m=/^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(src);if(!m||m[2].length>2000000)throw Error('Unsupported data image');r={bytes:Buffer.from(m[2],'base64'),url:'data:image',mime:'image/'+m[1].toLowerCase()};}else r=await getRetry(src,url,'image',1500000,signal);if(r.mime==='image/svg+xml'){const v=await SVG.rasterSVG(r.bytes.toString('utf8'));return {...r,...v}}const info=imageInfo(r.bytes);return {...r,...info}}
function imageCandidates(root){const visible=[],hidden=[],icons=[],hiddenIcons=[],collapsed=new Set();activeVisit(root,(n,p)=>{if(n.attrs['aria-expanded']==='false'&&n.attrs['aria-controls']&&p?.children.some(x=>x.attrs.id===n.attrs['aria-controls']))collapsed.add(n.attrs['aria-controls'])});
 function visit(n,p=null,blocked=false){if(['template','noscript','iframe','object'].includes(n.tag))return;blocked=blocked||n.attrs.hidden!==undefined||collapsed.has(n.attrs.id)||n.tag==='dialog'&&n.attrs.open===undefined||n.attrs.popover!==undefined||/(?:^|\s)(?:sr-only|visually-hidden|screen-reader-only)(?:\s|$)/i.test(n.attrs.class||'');if(n.tag==='img'){let sources=imageSources(n,p);if(sources.length)(blocked?hidden:visible).push({n,sources})}else if(n.tag==='svg'){(blocked?hiddenIcons:icons).push(n);return}for(const c of n.children||[])visit(c,n,blocked||(n.tag==='details'&&n.attrs.open===undefined&&c.tag!=='summary'))}visit(root);
 return {nodes:visible.slice(0,60).concat(hidden.slice(0,Math.max(0,12-Math.max(0,visible.length-48)))),icons:icons.slice(0,160).concat(hiddenIcons.slice(0,Math.max(0,40-Math.max(0,icons.length-120))))}
}
async function imageAssets(root,url,base=url,signal){const {nodes,icons}=imageCandidates(root);let results={},remaining=12000000;if(!/^https?:/.test(url))return results;let cache=new Map();const tasks=await settledLimit(nodes,async({n,sources})=>{for(const src of sources){if(signal?.aborted)throw Error('Cancelled');try{let key=src.startsWith('data:')?src:new URL(src,base).href;if(!cache.has(key))cache.set(key,getRaster(key,url,signal));let r=await cache.get(key);return {id:n.id,...r}}catch(e){}}throw Error('Image unavailable')},4,signal);for(const r of tasks)if(r.status==='fulfilled'){const x=r.value;if(x.bytes.length<=remaining){remaining-=x.bytes.length;results[x.id]={mime:x.mime,url:x.url,data:x.bytes.toString('base64'),width:x.width,height:x.height}}}const deadline=Date.now()+2500;for(const n of icons){if(signal?.aborted||Date.now()>deadline)break;try{const v=await SVG.rasterSVG(SVG.inlineSVG(n));if(v.bytes.length<=remaining){remaining-=v.bytes.length;results[n.id]={mime:v.mime,url:'inline:svg',data:v.bytes.toString('base64'),width:v.width,height:v.height}}}catch(e){}}return results}
async function collectModules(scripts,root,pageUrl,warnings,baseURL=pageUrl,signal){
 const imports=Object.create(null);
 activeVisit(root,n=>{if(n.tag==='script'&&String(n.attrs.type).toLowerCase()==='importmap'){try{const data=JSON.parse(D.content(n));for(const [k,v] of Object.entries(data.imports||{}).slice(0,200)){if(typeof v!=='string'||!k||k.length>512)continue;const u=new URL(v,baseURL);if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password&&(!k.endsWith('/')||u.href.endsWith('/')))imports[k]=u.href}}catch(e){warnings.push('Import map: '+e.message)}}});
 const resolve=(base,name)=>{if(Object.prototype.hasOwnProperty.call(imports,name))return imports[name];let pref=Object.keys(imports).filter(k=>k.endsWith('/')&&name.startsWith(k)).sort((a,b)=>b.length-a.length)[0];if(pref){const scope=imports[pref],u=new URL(name.slice(pref.length),scope);if(!u.href.startsWith(scope))throw Error('Import map path escaped prefix');return u.href}if(!/^(?:\.{1,2}\/|\/|https?:)/.test(name))throw Error('Unresolved bare module: '+name);return new URL(name,base).href};
 const modules=new Map(),seen=new Set(),MAX=40,MAXBYTES=5000000,deadline=Date.now()+18000;
 let moduleBytes=0,front=scripts.filter(x=>typeof x!=='string'),dynamic=[];for(const x of front){modules.set(x.url,x.source);seen.add(x.url);moduleBytes+=x.source.length}if(front.length)await Lexer.init();
 for(let depth=0;!signal?.aborted&&depth<8&&(front.length||dynamic.length)&&modules.size<MAX&&moduleBytes<MAXBYTES&&Date.now()<deadline;depth++){
 let targets=[];for(const entry of front){try{const [refs]=Lexer.parse(entry.source);for(const ref of refs){if(!ref.specifier||!['static','dynamic'].includes(ref.type))continue;try{const u=resolve(entry.url,ref.specifier);if(seen.has(u))continue;seen.add(u);(ref.type==='static'?targets:dynamic).push(u)}catch(e){warnings.push('Module resolve: '+e.message)}}}catch(e){warnings.push('Module parse: '+e.message)}}
 if(!targets.length){targets=dynamic;dynamic=[]}targets=targets.slice(0,MAX-modules.size);
 const loaded=await settledLimit(targets,async u=>{if(Date.now()>=deadline)throw Error('Module graph deadline');return {url:u,source:await asset(u,pageUrl,'script',pageUrl,signal)}},4,signal);
 front=[];for(const r of loaded){if(r.status==='fulfilled'){const x=r.value;if(moduleBytes+x.source.length>MAXBYTES){warnings.push('Module graph byte limit');continue}moduleBytes+=x.source.length;modules.set(x.url,x.source);front.push(x)}else warnings.push('Module: '+r.reason.message)}}
 if(front.length||dynamic.length)warnings.push('Module graph bounded; unsupported or unrequested imports remain');return {modules,resolve}
}
async function prepare(p,geometryProvider=null,signal){const guard=()=>{if(signal?.aborted)throw Error('Cancelled')};guard();
 const dom=D.parseHTML(p.html),assets=D.gather(dom),styles=[],scripts=[],warnings=[],baseURL=documentBase(dom,p.url),cssBudget={count:0,bytes:0};
const jobs=[...assets.styles.slice(0,24).map(a=>({a,kind:'css'})),...assets.scripts.slice(0,12).map((a,i)=>({a,kind:'js',i}))];
const work=await settledLimit(jobs,async({a,kind,i})=>{
 if(kind==='css'){
  let r=a.inline!==undefined?{source:a.inline,url:baseURL}:await assetRecord(a.src,baseURL,'css',p.url,signal);
  return ['css',await expandCss(r.source,r.url,p.url,cssBudget,warnings,new Set([r.url]),0,signal)]
 }
 let r=a.inline!==undefined?{source:a.inline,url:baseURL.replace(/#.*$/,'')+'#inline-module-'+i}:await assetRecord(a.src,baseURL,'script',p.url,signal);
 return ['js',a.module?{source:r.source,url:r.url}:r.source]
},4,signal);guard();
 let scriptBytes=0;for(const r of work){if(r.status==='fulfilled'){let [kind,value]=r.value;if(kind==='css')styles.push(value.slice(0,900000));else {const n=String(typeof value==='string'?value:value.source).length;scriptBytes+=n;if(scriptBytes>3000000){warnings.push('Entry script budget');continue}scripts.push(value)}}else warnings.push(String(r.reason?.message||r.reason))}
 const {modules,resolve}=await collectModules(scripts,dom,p.url,warnings,baseURL,signal);guard();
 let realm=null,tree=dom,title=assets.title,timers=0,observers=0;
 try{realm=await createRealm(dom,p.url,scripts,async(u,base)=>{const r=await R.get(u,base,'text',262144,{sameOriginOnly:true,signal});return new TextDecoder('utf-8').decode(r.bytes)},modules,resolve,async(u,base,integrity)=>{const r=await getRetry(u,base,'script',1500000,signal);if(integrity){const tokens=String(integrity).split(/\s+/).map(x=>/^(sha256|sha384|sha512)-([A-Za-z0-9+/=]+)$/.exec(x)).filter(Boolean);if(!tokens.length||!tokens.some(m=>crypto.createHash(m[1]).update(r.bytes).digest('base64')===m[2]))throw Error('Dynamic script integrity mismatch')}return {source:decodeText(r),url:r.url}},geometryProvider?.(dom,styles,title));if(realm){tree=realm.initial.root;title=realm.initial.title||title;timers=realm.initial.timers;observers=realm.initial.observers;warnings.push(...realm.errors)}}catch(e){warnings.push('JS: '+e.message)}
 let images;try{guard();images=await imageAssets(tree,p.url,baseURL,signal);guard()}catch(e){realm?.close();throw e}
 return {...p,baseURL,dom:tree,styles,title,realm,timers,observers,images,warnings,layout:null};
}
function defaultForm(page,node,values){
 if(!page.dom||!Number.isInteger(node))return null;let input=null,parents=new Map();D.visit(page.dom,(n,p)=>{if(p)parents.set(n.id,p);if(n.id===node)input=n});if(!input)return null;
 let type=(input.attrs.type||'').toLowerCase();if(!((input.tag==='button'&&type!=='button'&&type!=='reset')||(input.tag==='input'&&type==='submit')))return null;
 let form=input;while(form&&form.tag!=='form')form=parents.get(form.id);if(!form||String(form.attrs.method||'get').toLowerCase()!=='get')return null;
 let url=new URL(form.attrs.action||page.url,form.attrs.action?(page.baseURL||page.url):page.url);if(!/^https?:$/.test(url.protocol)||url.username||url.password)return null;let q=new URLSearchParams();
 D.visit(form,n=>{if(!['input','textarea','select','button'].includes(n.tag)||!n.attrs.name||n.attrs.disabled!==undefined)return;let t=(n.attrs.type||'').toLowerCase();if(['button','reset','file','password'].includes(t)||(t==='submit'||n.tag==='button'&&!t)&&n.id!==node||['checkbox','radio'].includes(t)&&n.attrs.checked===undefined)return;let v=values?.[n.id]??n.attrs.value??(['checkbox','radio'].includes(t)?'on':'');if(n.tag==='select'&&v===''){let op=n.children.find(x=>x.attrs.selected!==undefined)||n.children.find(x=>x.tag==='option');if(op)v=op.attrs.value||D.content(op)}q.append(n.attrs.name,String(v).slice(0,4096))});
 for(const [k,v] of q)url.searchParams.append(k,v);return url.href
}
function nativeToggle(page,node){let n=null,par=null;D.visit(page.dom,(x,p)=>{if(x.id===node){n=x;par=p}});if(!n)return false;if((n.tag==='button'||n.attrs.role==='button')&&['true','false'].includes(n.attrs['aria-expanded'])&&n.attrs['aria-controls']&&par?.children.some(x=>x.attrs.id===n.attrs['aria-controls'])){n.attrs['aria-expanded']=n.attrs['aria-expanded']==='true'?'false':'true';page.layout=null;return true}if(n.tag==='summary'&&par?.tag==='details'){if(par.attrs.open===undefined)par.attrs.open='';else delete par.attrs.open;page.layout=null;return true}return false}
function dispose(p){if(p?.loadController){p.loadController.abort();p.loadController=null;p.loading=false;}if(p?.realm){p.realm.close();p.realm=null}}

async function makeSession(render=undefined, loader=retrieve, {progressive=false}={}){if(!render)render=await makeEngine();let next=1,tabs=new Map(),recent=[],access=0;
 let queue=[],running=0;function pump(){while(running<2&&queue.length){let job=queue.shift();if(job.signal.aborted)continue;running++;Promise.resolve().then(job.run).finally(()=>{running--;pump()})}}
 const open=()=>{if(tabs.size>=12)throw Error('Лимит 12 вкладок');const id=next++;tabs.set(id,{history:[{url:HOME,html:START}],index:0,cols:84});return id};
 function viewportFor(t){const v=t.viewport||{};return {width:v.width??(t.cols*8+56),height:v.height??700,scrollX:v.scrollX??0,scrollY:v.scrollY??0}}
 function layoutKey(t){const v=viewportFor(t);return v.width+':'+v.height}
 function pageLayout(p,t){const v=viewportFor(t);return layoutDocument(p.dom,p.styles,p.title,render,v.width,p.images,v.height)}
 function initialGeometry(t){return (dom,styles,title)=>{const v=viewportFor(t),l=layoutDocument(dom,styles,title,render,v.width,{},v.height);return l.geometry?{geometry:l.geometry,viewport:v}:null}}
 function ensureLayout(p,t){if(p.dom&&(!p.layout||p.layoutViewport!==layoutKey(t))){p.layout=pageLayout(p,t);p.layoutViewport=layoutKey(t);p.layoutCols=t.cols}return p.layout}
 async function refreshGeometry(p,t){if(!p?.realm||!p.dom)return;const vp=viewportFor(t),key=[vp.width,vp.height,vp.scrollX,vp.scrollY].join(':');
  for(let pass=0;pass<2;pass++){const l=ensureLayout(p,t);if(!l?.geometry||p.geoLayout===l&&p.geoViewport===key)return;const old=JSON.stringify(p.dom);let r;try{r=await p.realm.updateGeometry(l.geometry,vp)}catch(e){p.warnings.push('Geometry: '+e.message);return}p.geoViewport=key;p.geoLayout=l;p.observers=r.observers;p.timers=r.timers;p.title=r.title||p.title;p.warnings=[...new Set([...(p.warnings||[]),...r.errors])].slice(-24);if(JSON.stringify(r.root)===old)return;p.dom=r.root;p.layout=null}
 }
 async function readyView(id){const t=tabs.get(id);await refreshGeometry(t.history[t.index],t);return view(id)}
 async function loadBackgrounds(p,t,signal){if(!p.dom)return;let keyAtStart=layoutKey(t),layout=pageLayout(p,t);let missing=layout.backgroundRequests||[];if(missing.length&&/^https?:/.test(p.url)){let jobs=await settledLimit(missing.slice(0,12),async ({key,url})=>({key,r:await getRaster(url,p.url,signal)}),3,signal);if(signal?.aborted)return;let remaining=Math.max(0,12000000-Object.values(p.images||{}).reduce((sum,x)=>sum+Math.floor((x.data?.length||0)*.75),0));let changes=0;for(const job of jobs)if(job.status==='fulfilled'){let {key,r}=job.value;if(r.bytes.length<=remaining){remaining-=r.bytes.length;p.images[key]={mime:r.mime,url:r.url,data:r.bytes.toString('base64'),width:r.width,height:r.height};changes++}}if(changes||keyAtStart!==layoutKey(t))layout=pageLayout(p,t)}p.layout=layout;p.layoutViewport=layoutKey(t);p.layoutCols=t.cols}
 function seed(p){try{const dom=D.parseHTML(p.html),a=D.gather(dom),baseURL=documentBase(dom,p.url);Object.assign(p,{dom,styles:a.styles.filter(x=>x.inline!==undefined).map(x=>x.inline.slice(0,900000)),title:a.title,baseURL,images:{},warnings:[],layout:null,realm:null,timers:0,observers:0})}catch(e){p.warnings=['HTML: '+e.message]}}
 function pause(p){if(p?.loading){dispose(p);p.suspended=true;p.loadRevision=(p.loadRevision||0)+1;}}
 function startProgress(p,t){if(p.loading)return;const controller=new AbortController(),signal=controller.signal;p.loadController=controller;p.loading=true;p.loadRevision=(p.loadRevision||0)+1;const raw={url:p.url,html:p.html,truncated:p.truncated};queue.push({signal,run:async()=>{let done=null;try{done=await prepare(raw,initialGeometry(t),signal);if(signal.aborted)throw Error('Cancelled');await loadBackgrounds(done,t,signal);if(signal.aborted)throw Error('Cancelled');await refreshGeometry(done,t);if(signal.aborted)throw Error('Cancelled');if(p.loadController!==controller||!t.history.includes(p)){dispose(done);return}Object.assign(p,done);done=null}catch(e){if(done)dispose(done);if(!signal.aborted&&p.loadController===controller)p.warnings=[...(p.warnings||[]),'Renderer: '+e.message]}finally{if(p.loadController===controller){p.loadController=null;p.loading=false;p.loadRevision++}}}});pump()}

 const view=(id)=>{const t=tabs.get(id);if(!t)throw Error('Нет вкладки');const p=t.history[t.index];p.accessed=++access;ensureLayout(p,t);const v=p.layout||render(p.html,t.cols);
 return {id,url:p.url,loading:!!p.loading,loadRevision:p.loadRevision||0,title:v.title||p.url,canBack:t.index>0,canForward:t.index<t.history.length-1,truncated:!!p.truncated||v.truncated,height:v.height||0,heightPx:v.heightPx||0,runs:v.runs,images:p.images||{},background:p.layout?.background??-1,cssRules:p.layout?.ruleCount??0,js:!!p.realm,timers:p.timers||0,observers:p.observers||0,jsErrors:p.warnings?.slice(0,5)||[],recent:recent.slice(0,12),tabs:[...tabs].map(([i,z])=>({id:i,title:z.title||z.history[z.index].url}))}}
 const push=(t,p)=>{pause(t.history[t.index]);for(const old of t.history.splice(t.index+1))dispose(old);t.history.push(p);if(t.history.length>20)dispose(t.history.shift());t.index=t.history.length-1};
 function pruneRealms(active){let live=[];for(const t of tabs.values())for(const p of t.history)if(p.realm&&p!==active)live.push(p);live.sort((a,b)=>(b.accessed||0)-(a.accessed||0));const limit=active?.realm?5:6;for(const p of live.slice(limit)){dispose(p);p.suspended=true}}
 async function resume(t){let p=t.history[t.index];if(p.suspended){if(progressive){p.suspended=false;startProgress(p,t);return}try{t.history[t.index]=await prepare({url:p.url,html:p.html,truncated:p.truncated},initialGeometry(t));t.history[t.index].accessed=++access;await loadBackgrounds(t.history[t.index],t)}catch(e){p.warnings=[...(p.warnings||[]),'History reload: '+e.message];p.suspended=false}}}
 async function command(q){if(!q||typeof q.cmd!=='string')throw Error('Команда нераспознана');
 let id=q.id,t=tabs.get(id);
 if(q.cmd==='new'){id=open();t=tabs.get(id)}
 else if(!t)throw Error('Нет вкладки');
 if(q.cmd==='close'){for(const p of t.history)dispose(p);tabs.delete(id);id=tabs.keys().next().value||open();t=tabs.get(id)}
 if(Number.isFinite(q.cols))t.cols=Math.max(16,Math.min(512,Math.floor(q.cols)));
 if(q.viewport&&typeof q.viewport==='object'){const v=q.viewport;const old=t.viewport||{};t.viewport={width:Number.isFinite(v.width)?Math.max(184,Math.min(4152,v.width)):old.width,height:Number.isFinite(v.height)?Math.max(1,Math.min(4096,v.height)):old.height,scrollX:Number.isFinite(v.scrollX)?Math.max(0,Math.min(200000,v.scrollX)):old.scrollX,scrollY:Number.isFinite(v.scrollY)?Math.max(0,Math.min(200000,v.scrollY)):old.scrollY};}
 if(q.cmd==='click'){
  const p=t.history[t.index];
  if(p.loading){if(q.value)q={...q,cmd:'link'};else return view(id)}
  if(!p.loading)await refreshGeometry(p,t);
  if(!p.loading&&p.realm&&Number.isInteger(q.node)){try{const r=await p.realm.click(q.node,q.values||{},q.checks||{});p.dom=r.root;p.title=r.title||p.title;p.timers=r.timers;p.observers=r.observers;p.warnings=r.errors;p.layout=null;if(r.prevented)return readyView(id)}catch(e){p.warnings.push(e.message)}}
  if(!p.loading&&!p.realm&&p.dom&&q.checks){for(const [k,v] of Object.entries(q.checks).slice(0,200)){if(!/^\d+$/.test(k)||typeof v!=='boolean')continue;D.visit(p.dom,n=>{if(n.id===+k&&n.tag==='input'&&['checkbox','radio'].includes(n.attrs.type)){if(v)n.attrs.checked='';else delete n.attrs.checked}})}p.layout=null}
  if(!p.loading&&!p.realm&&p.dom&&Number.isInteger(q.node)&&nativeToggle(p,q.node))return readyView(id);
  if(q.value){q={...q,cmd:'link'}}else{let target=defaultForm(p,q.node,q.values);if(target)q={...q,cmd:'navigate',value:target};else return readyView(id);}
 }
 if(q.cmd==='tick'){const p=t.history[t.index];if(p.realm&&p.timers){const r=await p.realm.tick();p.dom=r.root;p.title=r.title||p.title;p.timers=r.timers;p.observers=r.observers;p.layout=null;}return readyView(id)}
 if(q.cmd==='navigate'||q.cmd==='link'||q.cmd==='reload'||q.cmd==='file'){
  if(progressive)pause(t.history[t.index]);
  let p,url;
  try{
   if(q.cmd==='file'){
    const f=path.resolve(String(q.path));if(!/\.(html?|txt)$/i.test(f))throw Error('Откройте HTML или TXT');
    const info=await fs.stat(f);if(!info.isFile()||info.size>MAX_BYTES)throw Error('Файл больше 1 МиБ');
    let html=await fs.readFile(f,'utf8');if(/\.txt$/i.test(f))html='<title>Текст</title><pre>'+esc(html)+'</pre>';p={url:pathToFileURL(f).href,html};
   }else{
    url=q.cmd==='link'?linkAddress(q.value,t.history[t.index].baseURL||t.history[t.index].url):q.cmd==='reload'?t.history[t.index].url:address(q.value);
    if(url.startsWith('file:'))throw Error('Локальный файл открывайте через «Файл»');p=await loader(url);
   }
  }catch(e){p={url:url||t.history[t.index].url,html:'<title>Ошибка загрузки</title><h1>Не удалось открыть страницу</h1><p>'+esc(e.message)+'</p><p>Проверьте адрес, сеть или используйте текстовый сайт.</p>'}}
  if(t.viewport)t.viewport={...t.viewport,scrollX:0,scrollY:0};if(p.url!==HOME){if(progressive)seed(p);else{try{p=await prepare(p,initialGeometry(t));await loadBackgrounds(p,t)}catch(e){p.warnings=['Renderer: '+e.message]}}}
  if(q.cmd==='reload'){dispose(t.history[t.index]);t.history[t.index]=p}else push(t,p);
  if(progressive&&p.url!==HOME)startProgress(p,t);
  if(/^https?:/.test(p.url)){recent=recent.filter(x=>x.url!==p.url);recent.unshift({url:p.url,title:p.title||p.url});recent=recent.slice(0,30)}
 }
 if(q.cmd==='back'&&t.index>0){pause(t.history[t.index]);t.index--;if(t.viewport)t.viewport={...t.viewport,scrollX:0,scrollY:0}}
 if(q.cmd==='forward'&&t.index<t.history.length-1){pause(t.history[t.index]);t.index++;if(t.viewport)t.viewport={...t.viewport,scrollX:0,scrollY:0}}
 if(['back','forward','select','close'].includes(q.cmd))await resume(t);
 const v=await readyView(id);pruneRealms(t.history[t.index]);t.title=v.title;v.tabs.find(z=>z.id===id).title=v.title;return v
 }
 return {command};
}
async function worker(){const session=await makeSession(undefined,retrieve,{progressive:process.argv.includes('--progressive')});const rl=createInterface({input:process.stdin,crlfDelay:Infinity});for await(const l of rl){let req;try{req=JSON.parse(l);const value=await session.command(req);process.stdout.write(JSON.stringify({req:req.req,ok:true,value})+'\n')}catch(e){process.stdout.write(JSON.stringify({req:req?.req,ok:false,error:e.message})+'\n')}}}
if(require.main===module){if(process.argv.includes('--worker'))worker().catch(e=>{console.error(e);process.exitCode=1});else{
 const exe=process.env.TRASH_PYTHON||(process.platform==='win32'?'python':'python3');const p=spawn(exe,[path.join(__dirname,'window.py'),process.execPath,...process.argv.slice(2)],{stdio:'inherit'});p.on('error',e=>{console.error('Native Tk window requires Python with tkinter:',e.message);process.exitCode=1});p.on('exit',c=>process.exitCode=c||0)
}}
module.exports={address,linkAddress,retrieve,makeSession,START,prepare,defaultForm};
