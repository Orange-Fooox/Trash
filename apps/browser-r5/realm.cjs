'use strict';
const {newQuickJSWASMModuleFromVariant}=require('quickjs-emscripten-core');
const variant=require('@jitl/quickjs-wasmfile-release-sync').default,{validateTree,content}=require('./dom.cjs');
const URL_SHIM=require('node:fs').readFileSync(require('node:path').join(__dirname,'guest-url.js'),'utf8');
const PERF_SHIM=require('node:fs').readFileSync(require('node:path').join(__dirname,'guest-perf.js'),'utf8');
const SELECT_SHIM=require('node:fs').readFileSync(require('node:path').join(__dirname,'guest-select.js'),'utf8');
const ABORT_SHIM=require('node:fs').readFileSync(require('node:path').join(__dirname,'guest-abort.js'),'utf8');
let modulePromise;
const moduleReady=()=>modulePromise??=newQuickJSWASMModuleFromVariant(variant);
// Entire DOM bridge lives inside the guest. No host callbacks or Node objects.
const BOOT=`
(function(tree,initialURL){
 "use strict";
 ${URL_SHIM}
 ${PERF_SHIM}
 ${ABORT_SHIM}
 const lu=new URL(initialURL);const loc=Object.freeze({href:lu.href,origin:lu.origin,pathname:lu.pathname,search:lu.search,hash:lu.hash,protocol:lu.protocol,hostname:lu.hostname,host:lu.host,port:lu.port,toString:()=>lu.href});
 let next=1,cache=new Map(),listeners=new Map(),handlers=new Map(),timers=new Map(),timerId=1,tasks=[],fetchWait=new Map(),fetchID=1;
 function walk(n,fn,p=null){fn(n,p);for(let c of n.children)walk(c,fn,n)}
 walk(tree,n=>next=Math.max(next,n.id+1));
 ${SELECT_SHIM}
 let idx=new Map(),parents=new Map(),ids=new Map(),tags=new Map(),classes=new Map(),dirty=true,selectors=new Map();
 function invalidate(){dirty=true}
 function syncIdx(){if(!dirty)return;idx=new Map();parents=new Map();ids=new Map();tags=new Map();classes=new Map();walk(tree,(n,p)=>{idx.set(n.id,{n,p,order:idx.size});if(p)parents.set(n.id,p);if(n.attrs.id&&!ids.has(n.attrs.id))ids.set(n.attrs.id,n);let q=tags.get(n.tag);if(!q){q=[];tags.set(n.tag,q)}q.push(n);for(let c of String(n.attrs.class||'').split(/\\s+/)){if(!c)continue;let a=classes.get(c);if(!a){a=[];classes.set(c,a)}a.push(n)}});dirty=false}
 function find(id){syncIdx();return idx.get(id)||null}
 function val(n){return n.tag==='#text'?n.text||'':n.children.map(val).join('')}
 function group(s){s=String(s);if(selectors.has(s))return selectors.get(s);const g=splitTopLevel(s,',').map(x=>compileSelector(x.trim())).filter(Boolean);if(selectors.size<512)selectors.set(s,g);return g}
 function matches(n,s){syncIdx();return group(s).some(g=>selectorMatches(n,g,parents))}
 function select(n,s,first){syncIdx();let rules=group(s);if(!rules.length)return first?null:[];let found=new Map();function scope(x){if(n===tree)return x!==tree;let p=parents.get(x.id);while(p){if(p===n)return true;p=parents.get(p.id)}return false}if(!idx.has(n.id)){let out=[];walk(n,x=>{if(x!==n&&rules.some(g=>selectorMatches(x,g,parents)))out.push(wrap(x))});return first?out[0]||null:out}for(const g of rules){let p=g.parts.at(-1),list=p.id?[ids.get(p.id)]:p.classes.length?classes.get(p.classes[0])||[]:p.tag?tags.get(p.tag)||[]:[...idx.values()].map(x=>x.n);for(const x of list){if(x&&scope(x)&&selectorMatches(x,g,parents)){found.set(x.id,x);if(first&&rules.length===1)return wrap(x)}}}const out=[...found.values()].sort((a,b)=>idx.get(a.id).order-idx.get(b.id).order);return first?wrap(out[0]):out.map(wrap)}
 function Element(){};function HTMLElement(){};HTMLElement.prototype=Object.create(Element.prototype);function HTMLInputElement(){};HTMLInputElement.prototype=Object.create(HTMLElement.prototype);function wrap(n){if(!n)return null;if(cache.has(n.id))return cache.get(n.id);
  const obj={
   get id(){return n.attrs.id||''},set id(v){n.attrs.id=String(v);invalidate()},get lang(){return n.attrs.lang||''},set lang(v){n.attrs.lang=String(v)},get dir(){return n.attrs.dir||''},set dir(v){n.attrs.dir=String(v)},get nodeName(){return n.tag.toUpperCase()},get nodeType(){return n.tag==='#text'?3:n.tag==='#document'?9:1},get clientWidth(){return 1200},get clientHeight(){return 700},
   get tagName(){return n.tag.toUpperCase()},
   get className(){return n.attrs.class||''},set className(v){n.attrs.class=String(v);invalidate()},
   get href(){try{return n.attrs.href?new URL(n.attrs.href,initialURL).href:''}catch{return n.attrs.href||''}},set href(v){n.attrs.href=String(v)},get src(){try{return n.attrs.src?new URL(n.attrs.src,initialURL).href:''}catch{return n.attrs.src||''}},set src(v){n.attrs.src=String(v)},get type(){return n.attrs.type||''},set type(v){n.attrs.type=String(v)},get async(){return 'async' in n.attrs},set async(v){if(v)n.attrs.async='';else delete n.attrs.async},
   get value(){return n.attrs.value||''},set value(v){n.attrs.value=String(v)},get disabled(){return 'disabled' in n.attrs},set disabled(v){if(v)n.attrs.disabled='';else delete n.attrs.disabled},get checked(){return 'checked' in n.attrs},set checked(v){if(v)n.attrs.checked='';else delete n.attrs.checked},focus(){},blur(){},
   get textContent(){return val(n)},set textContent(v){if(n.tag==='#text')n.text=String(v);else n.children=[{id:next++,tag:'#text',attrs:{},children:[],text:String(v)}];invalidate()},
   get innerText(){return this.textContent},set innerText(v){this.textContent=v},
   get innerHTML(){return this.textContent},set innerHTML(v){if(/[<>]/.test(String(v)))throw new Error('Markup insertion unsupported; use createElement');this.textContent=v},
   get parentElement(){return wrap(find(n.id)?.p)},get parentNode(){return this.parentElement},get firstChild(){return wrap(n.children[0])},get childNodes(){return n.children.map(wrap)},get children(){return n.children.filter(x=>x.tag!=='#text').map(wrap)},
   setAttribute(k,v){k=String(k).toLowerCase();if(/^[a-z0-9:_-]{1,64}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k)){n.attrs[k]=String(v);if(k==='id'||k==='class')invalidate()}},
   getAttribute(k){return n.attrs[String(k).toLowerCase()]??null},hasAttribute(k){return String(k).toLowerCase() in n.attrs},removeAttribute(k){k=String(k).toLowerCase();delete n.attrs[k];if(k==='id'||k==='class')invalidate()},get dataset(){let d={};for(const [k,v] of Object.entries(n.attrs))if(k.startsWith('data-'))d[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=v;return d},
   appendChild(child){let x=child&&child.__domNode;if(!x||x===n)throw Error('Invalid child');let parent=find(x.id)?.p;if(parent)parent.children=parent.children.filter(z=>z.id!==x.id);let isAncestor=false;walk(x,z=>{if(z.id===n.id)isAncestor=true});if(isAncestor)throw Error('Cycle');n.children.push(x);invalidate();return child},
   append(...items){for(const item of items){if(typeof item==='string')this.appendChild(wrap({id:next++,tag:'#text',attrs:{},children:[],text:item}));else this.appendChild(item)}},
   remove(){let parent=find(n.id)?.p;if(parent)parent.children=parent.children.filter(z=>z.id!==n.id);invalidate()},removeChild(child){let x=child&&child.__domNode;if(!x||!n.children.some(z=>z.id===x.id))throw Error('Not a child');n.children=n.children.filter(z=>z.id!==x.id);invalidate();return child},
   querySelector(s){return select(n,s,true)},querySelectorAll(s){return select(n,s,false)},matches(s){return matches(n,String(s))},closest(s){let z=n;while(z){if(matches(z,String(s)))return wrap(z);z=find(z.id)?.p}return null},getElementsByTagName(t){return select(n,t,false)},getElementsByClassName(t){return select(n,'.'+t,false)},dispatchEvent(e){return !fire(n.id,String(e.type||e)).prevented},
   addEventListener(t,f){if(typeof f!=='function')return;let key=n.id+':'+String(t);if(!listeners.has(key))listeners.set(key,[]);listeners.get(key).push(f)},
   removeEventListener(t,f){const k=n.id+':'+String(t);listeners.set(k,(listeners.get(k)||[]).filter(x=>x!==f))},
   get onclick(){return handlers.get(n.id)||null},set onclick(f){if(typeof f==='function')handlers.set(n.id,f);else handlers.delete(n.id)}
  };
  Object.setPrototypeOf(obj,n.tag==='input'?HTMLInputElement.prototype:HTMLElement.prototype);Object.defineProperty(obj,'__domNode',{value:n});obj.classList={contains(c){return (n.attrs.class||'').split(/\\s+/).includes(String(c))},add(...cs){n.attrs.class=[...new Set((n.attrs.class||'').split(/\\s+/).filter(Boolean).concat(cs.map(String)))].join(' ');invalidate()},remove(...cs){n.attrs.class=(n.attrs.class||'').split(/\\s+/).filter(c=>!cs.includes(c)).join(' ');invalidate()},toggle(c){if(this.contains(c)){this.remove(c);return false}this.add(c);return true}};
  obj.style=new Proxy({}, {get(_t,k){return (n.attrs.style||'').split(';').map(q=>q.split(':')).find(([p])=>p.trim()===String(k).replace(/[A-Z]/g,c=>'-'+c.toLowerCase()))?.[1]?.trim()||''},set(_t,k,v){let name=String(k).replace(/[A-Z]/g,c=>'-'+c.toLowerCase());n.attrs.style=(n.attrs.style||'')+';'+name+':'+String(v);return true}});
  cache.set(n.id,obj);return obj
 }
 const document={
  readyState:'complete',get baseURI(){return initialURL},get URL(){return initialURL},get scripts(){return this.querySelectorAll('script')},get currentScript(){return null},get head(){syncIdx();return wrap(tags.get('head')?.[0])||this.documentElement},get documentElement(){syncIdx();return wrap(tags.get('html')?.[0])||wrap(tree)},
  get body(){syncIdx();return wrap(tags.get('body')?.[0])||wrap(tree)},
  get title(){return this.querySelector('title')?.textContent||''},
  set title(v){let t=this.querySelector('title');if(!t){t=this.createElement('title');(this.querySelector('head')||this.documentElement).appendChild(t)}t.textContent=v},
  getElementById(v){syncIdx();return wrap(ids.get(String(v)))},
  querySelector(s){return select(tree,s,true)},querySelectorAll(s){return select(tree,s,false)},getElementsByTagName(t){return select(tree,t,false)},getElementsByClassName(t){return select(tree,'.'+t,false)},get cookie(){return ''},set cookie(v){},get referrer(){return ''},dispatchEvent(e){return !fire(tree.id,String(e.type||e)).prevented},
  createElement(t){t=String(t).toLowerCase();if(!/^[a-z][a-z0-9:_-]{0,63}$/.test(t))throw Error('Invalid tag');return wrap({id:next++,tag:t,attrs:{},children:[]})},
  createTextNode(v){return wrap({id:next++,tag:'#text',attrs:{},children:[],text:String(v)})},
  addEventListener(t,f){wrap(tree).addEventListener(t,f)},removeEventListener(t,f){wrap(tree).removeEventListener(t,f)}
 };
 function fire(id,type){let z=find(id),prevented=false,stopped=false,handled=false;if(!z)return {prevented,handled};const event={type,target:wrap(z.n),currentTarget:null,key:type==='keydown'?'Enter':undefined,code:type==='keydown'?'Enter':undefined,preventDefault(){prevented=true},stopPropagation(){stopped=true}};
  while(z&&!stopped){event.currentTarget=wrap(z.n);let fns=(listeners.get(z.n.id+':'+type)||[]).slice();if(type==='click'&&handlers.has(z.n.id))fns.push(handlers.get(z.n.id));if(type==='click'&&z.n.attrs.onclick)fns.push(new Function('event',z.n.attrs.onclick));for(let f of fns){handled=true;if(f.call(event.currentTarget,event)===false)prevented=true}z=z.p?find(z.p.id):null}return {prevented,handled}
 }
 function clickWithDefaults(id){const before=find(id)?.n?.attrs['aria-expanded'],state=find(id)?.p?.attrs.open;const out=fire(id,'click'),z=find(id);if(!out.prevented&&z){const n=z.n,par=z.p;if((n.tag==='button'||n.attrs.role==='button')&&['true','false'].includes(before)&&n.attrs['aria-expanded']===before&&n.attrs['aria-controls']&&par?.children.some(x=>x.attrs.id===n.attrs['aria-controls'])){n.attrs['aria-expanded']=before==='true'?'false':'true';return {...out,handled:true,prevented:true}}if(n.tag==='summary'&&par?.tag==='details'&&par.attrs.open===state){if(state===undefined)par.attrs.open='';else delete par.attrs.open;return {...out,handled:true,prevented:true}}}return out}
 const storage=()=>{let m=new Map();return {getItem(k){return m.has(String(k))?m.get(String(k)):null},setItem(k,v){if(m.size<100)m.set(String(k),String(v).slice(0,16384))},removeItem(k){m.delete(String(k))},clear(){m.clear()},key(i){return [...m.keys()][i]||null},get length(){return m.size}}};
 function timer(fn,ms,...args){if(typeof fn!=='function'||timers.size>=64)return 0;let id=timerId++;timers.set(id,{fn,when:Date.now()+Math.max(0,Math.min(60000,Number(ms)||0)),args});return id}
 function tick(){let n=0;for(const [id,t] of [...timers])if(t.when<=Date.now()&&n++<16){timers.delete(id);t.fn(...t.args)}return timers.size}
 function guestFetch(url,opt){return new Promise((resolve,reject)=>{if(opt?.signal?.aborted){reject(opt.signal.reason);return}if(tasks.length>=8||fetchWait.size>=8||(opt&&opt.method&&String(opt.method).toUpperCase()!=='GET')){reject(Error('Only bounded GET supported'));return}let id=fetchID++;fetchWait.set(id,{resolve,reject});if(opt?.signal)opt.signal.addEventListener('abort',()=>{if(fetchWait.delete(id)){tasks=tasks.filter(x=>x.id!==id);reject(opt.signal.reason)}},{once:true});tasks.push({id,url:String(url)})})}
 function XHR(){this.readyState=0;this.status=0;this.responseText='';this.response=null;this.responseType='';this._listeners={}}
 XHR.prototype.addEventListener=function(t,f){this._listeners[t]=f};XHR.prototype._fire=function(t){if(typeof this['on'+t]==='function')this['on'+t].call(this);if(typeof this._listeners[t]==='function')this._listeners[t].call(this)};XHR.prototype.open=function(m,u,a=true){if(String(m).toUpperCase()!=='GET'||a===false)throw Error('Only async GET XHR supported');this._url=u;this.readyState=1};XHR.prototype.setRequestHeader=function(){};XHR.prototype.abort=function(){this._aborted=true};XHR.prototype.send=function(){guestFetch(this._url).then(r=>{if(this._aborted)return;this.status=r.status;return r.text()}).then(b=>{if(this._aborted)return;this.responseText=b;this.response=this.responseType==='json'?JSON.parse(b):b;this.readyState=4;this._fire('readystatechange');this._fire('load')},e=>{this.readyState=4;this._fire('readystatechange');this._fire('error')})};
 function Event(t){this.type=String(t);this.preventDefault=()=>{};this.stopPropagation=()=>{}}
 function resolveFetch(id,status,body,error){let q=fetchWait.get(id);if(!q)return;fetchWait.delete(id);if(error){q.reject(Error(error));return}q.resolve({ok:status>=200&&status<300,status,text:()=>Promise.resolve(body),json:()=>Promise.resolve(JSON.parse(body)),clone(){return this}})}
 Object.defineProperties(globalThis,{document:{value:document},window:{value:globalThis},location:{value:loc},navigator:{value:Object.freeze({userAgent:'TrashBrowser/0.5',language:'ru',languages:['ru','en'],onLine:true,cookieEnabled:false})},URL:{value:URL},URLSearchParams:{value:URLSearchParams},AbortController:{value:AbortController},AbortSignal:{value:AbortSignal},EventTarget:{value:EventTarget},performance:{value:performance},PerformanceObserver:{value:PerformanceObserver},queueMicrotask:{value:f=>Promise.resolve().then(f)},requestIdleCallback:{value:f=>timer(()=>f({didTimeout:false,timeRemaining:()=>5}),1)},cancelIdleCallback:{value:id=>timers.delete(id)},Element:{value:Element},HTMLElement:{value:HTMLElement},HTMLInputElement:{value:HTMLInputElement},Event:{value:Event},CustomEvent:{value:Event},XMLHttpRequest:{value:XHR},innerWidth:{value:1200},innerHeight:{value:700},matchMedia:{value:q=>({matches:!String(q).includes('max-width'),media:String(q),addListener(){},removeListener(){},addEventListener(){}})},getComputedStyle:{value:n=>n.style},self:{value:globalThis},localStorage:{value:storage()},sessionStorage:{value:storage()},addEventListener:{value:(t,f)=>document.addEventListener(t,f)},removeEventListener:{value:(t,f)=>document.removeEventListener(t,f)},setTimeout:{value:timer},clearTimeout:{value:id=>timers.delete(id)},requestAnimationFrame:{value:f=>timer(f,16,Date.now())},cancelAnimationFrame:{value:id=>timers.delete(id)},fetch:{value:guestFetch},console:{value:Object.freeze({log(){},info(){},warn(){},error(){}})},__trashSnapshot:{value:()=>JSON.stringify(tree)},__trashClick:{value:id=>JSON.stringify(clickWithDefaults(id))},__trashInput:{value:(id,v)=>{let z=find(id);if(z)z.n.attrs.value=String(v)}},__trashEvent:{value:(id,t)=>JSON.stringify(fire(id,t))},__trashTick:{value:()=>tick()},__trashTimerCount:{value:()=>String(timers.size)},__trashRequests:{value:()=>JSON.stringify(tasks.splice(0))},__trashResolve:{value:resolveFetch},__trashReady:{value:()=>JSON.stringify(fire(tree.id,'DOMContentLoaded'))}});
})
`;
async function createRealm(root,url,scripts,fetcher=null,modules=new Map(),resolveModule=(base,name)=>new URL(name,base).href){
 if(!scripts.length)return null;
 const wasm=await moduleReady(),rt=wasm.newRuntime();rt.setMemoryLimit(48*1024*1024);rt.setMaxStackSize(1024*1024);let deadline=0;rt.setInterruptHandler(()=>Date.now()>deadline);
 const withMeta=(source,url)=>'import.meta.url='+JSON.stringify(url)+';\n'+source;
 if(modules.size)rt.setModuleLoader(name=>{if(!modules.has(name))throw Error("Unresolved module: "+name);return withMeta(modules.get(name),name)},resolveModule);
 const ctx=rt.newContext();let disposed=false;const errors=[];
 function evaluate(code,string=false,budget=60,filename='document-script.js',isModule=false){if(disposed)throw Error('Realm disposed');deadline=Date.now()+budget;let r=ctx.evalCode(code,filename,isModule?{type:'module'}:undefined);if(r.error){let v;try{v=ctx.dump(r.error)}finally{r.error.dispose()};throw Error((String(v?.message||v)+' @ '+filename+' '+String(v?.stack||'')).slice(0,350))}try{if(!string)return null;const v=ctx.getString(r.value);if(typeof v!=='string'||v.length>2_500_000)throw Error('Guest output limit');return v}finally{r.value.dispose()}}
 function jobs(){deadline=Date.now()+60;let r=rt.executePendingJobs(64);if(r?.error){const er=r.error;try{errors.push('Promise: '+String(er.context?.dump(er.error)||'guest promise error').slice(0,160))}catch{};try{er.error?.dispose()}catch{}}}
 async function drain(){for(let rounds=0;rounds<3;rounds++){jobs();let q=JSON.parse(evaluate('__trashRequests()',true,60));if(!q.length)break;for(const item of q.slice(0,8)){let body='',err='';try{let u=new URL(item.url,url);if(u.origin!==new URL(url).origin||!/^https?:$/.test(u.protocol)||u.username||u.password||!fetcher)throw Error('Cross-origin or unavailable fetch');body=await fetcher(u.href,url);if(body.length>262144)throw Error('Fetch response limit')}catch(e){err=e.message}evaluate('__trashResolve('+JSON.stringify(item.id)+',200,'+JSON.stringify(body)+','+JSON.stringify(err)+')',false,60)} }jobs()}
 const snapshot=()=>{const raw=JSON.parse(evaluate('__trashSnapshot()',true,180)),tree=validateTree(raw);let title='';const walk=n=>{if(n.tag==='title'&&!title)title=content(n);n.children.forEach(walk)};walk(tree);return {root:tree,title,timers:Number(evaluate('__trashTimerCount()',true,50))||0}};
 const close=()=>{if(!disposed){disposed=true;try{ctx.dispose()}finally{rt.dispose()}}};
 try{
  evaluate(BOOT+'('+JSON.stringify(root)+','+JSON.stringify(url)+')',false,300);
  let bytes=0;for(const script of scripts.slice(0,16)){const mod=typeof script!=='string',code=mod?script.source:script;bytes+=code.length;if(bytes>3000000){errors.push('Script budget exceeded');break}try{evaluate(mod?withMeta(code,script.url):code,false,220,mod?script.url:'document-script.js',mod)}catch(e){errors.push(e.message)}}
  try{evaluate('__trashReady()',true,60)}catch(e){errors.push(e.message)}
  await drain();let initial=snapshot();
  return {initial,errors,async click(id,values={}){if(!Number.isInteger(id))throw Error('Invalid element');let outcome;try{for(const [key,v] of Object.entries(values).slice(0,60)){if(/^\d+$/.test(key)){evaluate('__trashInput('+Number(key)+','+JSON.stringify(String(v).slice(0,4096))+')',false,40);evaluate('__trashEvent('+Number(key)+',"input")',true,40)}}outcome=JSON.parse(evaluate('__trashClick('+id+')',true,70));await drain()}catch(e){errors.push(e.message);outcome={prevented:true,handled:false}}return {...snapshot(),...outcome,errors:errors.slice(-4)}},async tick(){try{evaluate('__trashTick()',false,60);await drain()}catch(e){errors.push(e.message)}return {...snapshot(),errors:errors.slice(-4)}},close};
 }catch(e){close();throw e}
}
module.exports={createRealm};
