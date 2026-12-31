'use strict';
const {newQuickJSWASMModuleFromVariant}=require('quickjs-emscripten-core');
const variant=require('@jitl/quickjs-wasmfile-release-sync').default,{validateTree,content}=require('./dom.cjs');
let modulePromise;
const moduleReady=()=>modulePromise??=newQuickJSWASMModuleFromVariant(variant);
// Entire DOM bridge lives inside the guest. No host callbacks or Node objects.
const BOOT=`
(function(tree,initialURL){
 "use strict";
 let next=1,cache=new Map(),listeners=new Map(),handlers=new Map();
 function walk(n,fn,p=null){fn(n,p);for(let c of n.children)walk(c,fn,n)}
 walk(tree,n=>next=Math.max(next,n.id+1));
 function find(id){let row=null;walk(tree,(n,p)=>{if(n.id===id)row={n,p}});return row}
 function val(n){return n.tag==='#text'?n.text||'':n.children.map(val).join('')}
 function match(n,s){let p=s.trim().match(/(?:#[\\w-]+|\\.[\\w-]+|\\*|[a-zA-Z][\\w-]*)/g);return p&&p.join('')===s.trim()&&n.tag!=='#text'&&p.every(t=>t==='*'||t[0]==='#'&&n.attrs.id===t.slice(1)||t[0]==='.'&&(n.attrs.class||'').split(/\\s+/).includes(t.slice(1))||t[0]!=='#'&&t[0]!=='.'&&n.tag===t.toLowerCase())}
 function matches(n,s){let q=s.trim().split(/\\s+/);if(!match(n,q.pop()))return false;while(q.length){let f=find(n.id);n=f&&f.p;while(n&&!match(n,q.at(-1))){f=find(n.id);n=f&&f.p}if(!n)return false;q.pop()}return true}
 function select(n,s,first){let out=[];walk(n,x=>{if(x!==n&&matches(x,String(s)))out.push(wrap(x))});return first?out[0]||null:out}
 function wrap(n){if(!n)return null;if(cache.has(n.id))return cache.get(n.id);
  const obj={
   get id(){return n.attrs.id||''},set id(v){n.attrs.id=String(v)},
   get tagName(){return n.tag.toUpperCase()},
   get className(){return n.attrs.class||''},set className(v){n.attrs.class=String(v)},
   get href(){return n.attrs.href||''},set href(v){n.attrs.href=String(v)},
   get value(){return n.attrs.value||''},set value(v){n.attrs.value=String(v)},
   get textContent(){return val(n)},set textContent(v){if(n.tag==='#text')n.text=String(v);else n.children=[{id:next++,tag:'#text',attrs:{},children:[],text:String(v)}]},
   get innerText(){return this.textContent},set innerText(v){this.textContent=v},
   get innerHTML(){return this.textContent},set innerHTML(v){if(/[<>]/.test(String(v)))throw new Error('Markup insertion unsupported; use createElement');this.textContent=v},
   get parentElement(){return wrap(find(n.id)?.p)},get children(){return n.children.filter(x=>x.tag!=='#text').map(wrap)},
   setAttribute(k,v){k=String(k).toLowerCase();if(/^[a-z0-9:_-]{1,64}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k))n.attrs[k]=String(v)},
   getAttribute(k){return n.attrs[String(k).toLowerCase()]??null},removeAttribute(k){delete n.attrs[String(k).toLowerCase()]},
   appendChild(child){let x=child&&child.__domNode;if(!x||x===n)throw Error('Invalid child');let parent=find(x.id)?.p;if(parent)parent.children=parent.children.filter(z=>z.id!==x.id);let isAncestor=false;walk(x,z=>{if(z.id===n.id)isAncestor=true});if(isAncestor)throw Error('Cycle');n.children.push(x);return child},
   append(...items){for(const item of items){if(typeof item==='string')this.appendChild(wrap({id:next++,tag:'#text',attrs:{},children:[],text:item}));else this.appendChild(item)}},
   remove(){let parent=find(n.id)?.p;if(parent)parent.children=parent.children.filter(z=>z.id!==n.id)},
   querySelector(s){return select(n,s,true)},querySelectorAll(s){return select(n,s,false)},
   addEventListener(t,f){if(typeof f!=='function')return;let key=n.id+':'+String(t);if(!listeners.has(key))listeners.set(key,[]);listeners.get(key).push(f)},
   removeEventListener(t,f){const k=n.id+':'+String(t);listeners.set(k,(listeners.get(k)||[]).filter(x=>x!==f))},
   get onclick(){return handlers.get(n.id)||null},set onclick(f){if(typeof f==='function')handlers.set(n.id,f);else handlers.delete(n.id)}
  };
  Object.defineProperty(obj,'__domNode',{value:n});obj.classList={contains(c){return (n.attrs.class||'').split(/\\s+/).includes(String(c))},add(...cs){n.attrs.class=[...new Set((n.attrs.class||'').split(/\\s+/).filter(Boolean).concat(cs.map(String)))].join(' ')},remove(...cs){n.attrs.class=(n.attrs.class||'').split(/\\s+/).filter(c=>!cs.includes(c)).join(' ')},toggle(c){if(this.contains(c)){this.remove(c);return false}this.add(c);return true}};
  obj.style=new Proxy({}, {get(_t,k){return (n.attrs.style||'').split(';').map(q=>q.split(':')).find(([p])=>p.trim()===String(k).replace(/[A-Z]/g,c=>'-'+c.toLowerCase()))?.[1]?.trim()||''},set(_t,k,v){let name=String(k).replace(/[A-Z]/g,c=>'-'+c.toLowerCase());n.attrs.style=(n.attrs.style||'')+';'+name+':'+String(v);return true}});
  cache.set(n.id,obj);return obj
 }
 const document={
  get documentElement(){return this.querySelector('html')||wrap(tree)},
  get body(){return this.querySelector('body')||wrap(tree)},
  get title(){return this.querySelector('title')?.textContent||''},
  set title(v){let t=this.querySelector('title');if(!t){t=this.createElement('title');(this.querySelector('head')||this.documentElement).appendChild(t)}t.textContent=v},
  getElementById(v){let out=null;walk(tree,n=>{if(!out&&n.attrs.id===String(v))out=wrap(n)});return out},
  querySelector(s){return select(tree,s,true)},querySelectorAll(s){return select(tree,s,false)},
  createElement(t){t=String(t).toLowerCase();if(!/^[a-z][a-z0-9:_-]{0,63}$/.test(t))throw Error('Invalid tag');return wrap({id:next++,tag:t,attrs:{},children:[]})},
  createTextNode(v){return wrap({id:next++,tag:'#text',attrs:{},children:[],text:String(v)})},
  addEventListener(t,f){wrap(tree).addEventListener(t,f)},removeEventListener(t,f){wrap(tree).removeEventListener(t,f)}
 };
 function fire(id,type){let z=find(id),prevented=false,stopped=false,handled=false;if(!z)return {prevented,handled};const event={type,target:wrap(z.n),currentTarget:null,preventDefault(){prevented=true},stopPropagation(){stopped=true}};
  while(z&&!stopped){event.currentTarget=wrap(z.n);let fns=(listeners.get(z.n.id+':'+type)||[]).slice();if(type==='click'&&handlers.has(z.n.id))fns.push(handlers.get(z.n.id));for(let f of fns){handled=true;if(f.call(event.currentTarget,event)===false)prevented=true}z=z.p?find(z.p.id):null}return {prevented,handled}
 }
 Object.defineProperties(globalThis,{document:{value:document},window:{value:globalThis},location:{value:Object.freeze({href:initialURL})},console:{value:Object.freeze({log(){},info(){},warn(){},error(){}})},__trashSnapshot:{value:()=>JSON.stringify(tree)},__trashClick:{value:id=>JSON.stringify(fire(id,'click'))},__trashReady:{value:()=>JSON.stringify(fire(tree.id,'DOMContentLoaded'))}});
})
`;
async function createRealm(root,url,scripts){
 if(!scripts.length)return null;
 const wasm=await moduleReady(),rt=wasm.newRuntime();rt.setMemoryLimit(12*1024*1024);rt.setMaxStackSize(512*1024);let deadline=0;rt.setInterruptHandler(()=>Date.now()>deadline);
 const ctx=rt.newContext();let disposed=false;const errors=[];
 function evaluate(code,string=false,budget=60){if(disposed)throw Error('Realm disposed');deadline=Date.now()+budget;let r=ctx.evalCode(code,'document-script.js');if(r.error){let v;try{v=ctx.dump(r.error)}finally{r.error.dispose()};throw Error(String(v?.message||v).slice(0,200))}try{if(!string)return null;const v=ctx.getString(r.value);if(typeof v!=='string'||v.length>1_500_000)throw Error('Guest output limit');return v}finally{r.value.dispose()}}
 const snapshot=()=>{const raw=JSON.parse(evaluate('__trashSnapshot()',true,100)),tree=validateTree(raw);let title='';const walk=n=>{if(n.tag==='title'&&!title)title=content(n);n.children.forEach(walk)};walk(tree);return {root:tree,title}};
 const close=()=>{if(!disposed){disposed=true;try{ctx.dispose()}finally{rt.dispose()}}};
 try{
  evaluate(BOOT+'('+JSON.stringify(root)+','+JSON.stringify(url)+')',false,150);
  let bytes=0;for(const script of scripts.slice(0,16)){bytes+=script.length;if(bytes>262144){errors.push('Script budget exceeded');break}try{evaluate(script,false,70)}catch(e){errors.push(e.message)}}
  try{evaluate('__trashReady()',true,60)}catch(e){errors.push(e.message)}
  let initial=snapshot();
  return {initial,errors,click(id){if(!Number.isInteger(id))throw Error('Invalid element');let outcome;try{outcome=JSON.parse(evaluate('__trashClick('+id+')',true,70))}catch(e){errors.push(e.message);outcome={prevented:true,handled:false}}return {...snapshot(),...outcome,errors:errors.slice(-4)}},close};
 }catch(e){close();throw e}
}
module.exports={createRealm};
