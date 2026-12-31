// Bounded guest-only DOM operations. No host callbacks, networking, or filesystem.
const records=new Map(),links=new Map(),templateContents=new Map(),MAX_DOM_NODES=24000;
const VOID_DOM=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW_DOM=new Set(['script','style','title','textarea']);
function reg(n,p=null){if(records.size>=MAX_DOM_NODES)throw Error('DOM node budget');records.set(n.id,n);if(p)links.set(n.id,p);for(const c of n.children)reg(c,n);return n}
reg(tree);
function make(tag,attrs={},text){const n={id:next++,tag,attrs,children:[]};if(text!==undefined)n.text=String(text).slice(0,262144);return reg(n)}
function row(id){const n=records.get(id);return n?{n,p:links.get(id)||null}:null}
function connected(n){let z=n,h=0;while(z&&h++<128){if(z===tree)return true;z=crossParent(z)}return false}
function textEntity(v){return String(v).replace(/&(?:amp|quot|apos|lt|gt|nbsp|#\d+|#x[0-9a-f]+);/gi,m=>{const s=m.slice(1,-1).toLowerCase(),d={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:'\u00a0'};if(s in d)return d[s];const i=s[1]==='x'?parseInt(s.slice(2),16):Number(s.slice(1));return i>0&&i<=0x10ffff&&!(i>=0xd800&&i<=0xdfff)?String.fromCodePoint(i):'\ufffd'})}
function htmlEscape(v){return String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')}
function serialize(n){
 if(n.tag==='#text')return htmlEscape(n.text||'');
 if(n.tag==='#fragment'||n.tag==='#document')return n.children.map(serialize).join('');
 const attrs=Object.keys(n.attrs).map(k=>' '+k+'="'+htmlEscape(n.attrs[k])+'"').join('');
 if(VOID_DOM.has(n.tag))return '<'+n.tag+attrs+'>';
 return '<'+n.tag+attrs+'>'+childTarget(n).children.map(serialize).join('')+'</'+n.tag+'>';
}
function childTarget(n){
 if(n.tag!=='template')return n;
 if(!templateContents.has(n.id)){let f=make('#fragment');f.children=n.children;for(const c of f.children)links.set(c.id,f);n.children=[];templateContents.set(n.id,f);invalidate()}
 return templateContents.get(n.id);
}
function parseFragment(input){
 const html=String(input);if(html.length>65536)throw Error('DOM fragment byte budget');
 const root=make('#fragment'),stack=[root];let pos=0,count=0;
 function push(tag,attrs={},value){if(++count>2048)throw Error('DOM fragment node budget');let n=make(tag,attrs,value),p=stack.at(-1);p.children.push(n);links.set(n.id,p);return n}
 function add(v,raw=false){if(v)push('#text',{},raw?v:textEntity(v))}
 while(pos<html.length){
  let k=html.indexOf('<',pos);if(k<0){add(html.slice(pos));break}add(html.slice(pos,k));pos=k;
  if(html.startsWith('<!--',pos)){let e=html.indexOf('-->',pos+4);pos=e<0?html.length:e+3;continue}
  if(html[pos+1]==='!'){let e=html.indexOf('>',pos+2);pos=e<0?html.length:e+1;continue}
  const m=/^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9:_-]*)/.exec(html.slice(pos,pos+128));if(!m){add('<');pos++;continue}
  const closing=!!m[1],tag=m[2].toLowerCase();let i=pos+m[0].length,attrs=Object.create(null),self=false,ok=false;
  while(i<html.length){while(/\s/.test(html[i]||'')&&i<html.length)i++;if(html[i]==='>'){i++;ok=true;break}if(html[i]==='/'&&html[i+1]==='>'){i+=2;ok=true;self=true;break}
   let m=/^[^\s=/><"'\u0000]+/.exec(html.slice(i,i+512));if(!m){i++;continue}let a=m[0].toLowerCase();i+=m[0].length;while(/\s/.test(html[i]||''))i++;
   let v='';if(html[i]==='='){i++;while(/\s/.test(html[i]||''))i++;if(html[i]==='"'||html[i]==="'"){let q=html[i++],j=html.indexOf(q,i);if(j<0){i=html.length;break}v=html.slice(i,j);i=j+1}else{let j=i;while(j<html.length&&!/[\s>]/.test(html[j]))j++;v=html.slice(i,j);i=j}}
   if(/^[a-z0-9:_-]{1,64}$/.test(a)&&!['__proto__','constructor','prototype'].includes(a)&&Object.keys(attrs).length<64)attrs[a]=textEntity(v.slice(0,8192))
  }
  if(!ok){add(html.slice(pos));break}pos=i;
  if(closing){const j=stack.map(n=>n.tag).lastIndexOf(tag);if(j>0)stack.length=j;continue}
  if(stack.at(-1).tag==='li'&&tag==='li'||stack.at(-1).tag==='p'&&['p','div','section','table','ul','ol','article','h1','h2','h3'].includes(tag))stack.pop();
  const n=push(tag,attrs);
  if(RAW_DOM.has(tag)){const re=new RegExp('</'+tag+'\\s*>','ig');re.lastIndex=pos;const e=re.exec(html),v=html.slice(pos,e?e.index:html.length);if(v){stack.push(n);add(v,tag==='script'||tag==='style');stack.pop()}pos=e?re.lastIndex:html.length;continue}
  if(!self&&!VOID_DOM.has(tag)){if(stack.length>=64)throw Error('DOM fragment depth budget');stack.push(n)}
 }
 return root;
}
function isAncestor(a,b){let z=b,h=0;while(z&&h++<128){if(z===a)return true;z=links.get(z.id)}return false}
function detach(n){let p=links.get(n.id);if(!p)return;if(connected(n))walkConnected(n,z=>{if(customConnected.delete(z.id)){const o=wrap(z);if(typeof o.disconnectedCallback==='function')o.disconnectedCallback()}});let i=p.children.indexOf(n);if(i>=0){p.children.splice(i,1);notifyMutation(p,'childList',null,null,[],[n])}links.delete(n.id);invalidate()}
function insert(parent,n,before=null){parent=childTarget(parent);if(parent===n||isAncestor(n,parent))throw Error('HierarchyRequestError');if(before&&!parent.children.includes(before))throw Error('NotFoundError');if(n===before)return n;let group=n.tag==='#fragment'?n.children.slice():[n];for(const c of group)if(c===parent||isAncestor(c,parent))throw Error('HierarchyRequestError');for(const c of group){detach(c);let i=before?parent.children.indexOf(before):parent.children.length;parent.children.splice(i,0,c);links.set(c.id,parent)}invalidate();if(group.length){notifyMutation(parent,'childList',null,null,group,[]);if(connected(parent))for(const c of group){upgradeTree(c,true);walkVisible(c,queueScript)}}return n}
function replaceChildren(parent,nodes){parent=childTarget(parent);let xs=parent.children.slice();for(const n of xs)detach(n);for(const n of nodes)insert(parent,n)}
function copyNode(n,deep){const x=make(n.tag,Object.assign(Object.create(null),n.attrs),n.tag==='#text'?n.text:undefined);if(deep){const from=childTarget(n),to=childTarget(x);for(const c of from.children){let cc=copyNode(c,true);to.children.push(cc);links.set(cc.id,to)}}return x}
function asNode(v){return typeof v==='string'?make('#text',{},v):v?.__domNode||make('#text',{},String(v))}
function valueOf(n){if(n.tag==='select'){let options=[];walk(n,x=>{if(x.tag==='option')options.push(x)});if(n.attrs.value!==undefined)return n.attrs.value;let opt=options.find(x=>x.attrs.selected!==undefined)||options[0];return opt?(opt.attrs.value??val(opt)):''}if(n.tag==='textarea')return n.attrs.value??val(n);if(n.tag==='option')return n.attrs.value??val(n);return n.attrs.value||''}
function cssStyle(n){
 function map(){let m=new Map();for(const s of splitTopLevel(n.attrs.style||'',';')){let i=s.indexOf(':');if(i<=0)continue;const k=s.slice(0,i).trim(),v=s.slice(i+1).trim();if(k)m.set(k,v)}return m}
 function write(m){setAttr(n,'style',[...m].map(([k,v])=>k+':'+v).join(';'))}
 const key=k=>String(k).startsWith('--')?String(k):String(k).replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
 const api={getPropertyValue(k){return (map().get(key(k))||'').replace(/\s*!important\s*$/i,'')},getPropertyPriority(k){return /!important\s*$/i.test(map().get(key(k))||'')?'important':''},setProperty(k,v,p=''){k=key(k);let m=map();if(v===null||String(v)==='')m.delete(k);else if(!p||String(p).toLowerCase()==='important')m.set(k,String(v).slice(0,4096)+(p?' !important':''));write(m)},removeProperty(k){const old=this.getPropertyValue(k);let m=map();m.delete(key(k));write(m);return old},item(i){return [...map().keys()][Number(i)]||''},get length(){return map().size},get cssText(){return n.attrs.style||''},set cssText(v){setAttr(n,'style',String(v).slice(0,8192))}};
 return new Proxy(api,{get(t,k){if(k in t)return t[k];if(typeof k==='symbol')return undefined;return t.getPropertyValue(k)},set(t,k,v){if(k==='cssText'){t.cssText=v;return true}t.setProperty(k,v);return true}})
}
const observers=new Set();
function notifyMutation(target,type,name,oldValue,added=[],removed=[]){
 for(const o of observers){for(const [id,opt] of o._targets){if(target.id!==id&&(!opt.subtree||!isAncestor(records.get(id),target)))continue;if(!opt[type])continue;if(type==='attributes'&&opt.attributeFilter&&!opt.attributeFilter.includes(name))continue;
  if(o._queue.length<256)o._queue.push({type,target:wrap(target),attributeName:name,attributeNamespace:null,oldValue:type==='attributes'&&opt.attributeOldValue||type==='characterData'&&opt.characterDataOldValue?oldValue:null,addedNodes:added.map(wrap),removedNodes:removed.map(wrap),previousSibling:null,nextSibling:null});
  if(!o._scheduled){o._scheduled=true;Promise.resolve().then(()=>{o._scheduled=false;const q=o.takeRecords();if(q.length)o._cb(q,o)})}break
 }}
}
class MutationObserver{
 constructor(cb){if(typeof cb!=='function')throw TypeError('MutationObserver callback');this._cb=cb;this._targets=new Map();this._queue=[];this._scheduled=false}
 observe(target,opt){if(!target?.__domNode)throw TypeError('MutationObserver node');if(observers.size>=64&&!observers.has(this))throw Error('Observer budget');if(this._targets.size>=64&&!this._targets.has(target.__domNode.id))throw Error('Observer target budget');opt={...opt};if(opt.attributeOldValue||opt.attributeFilter)opt.attributes=true;if(opt.characterDataOldValue)opt.characterData=true;if(!opt.childList&&!opt.attributes&&!opt.characterData)throw TypeError('MutationObserver options');this._targets.set(target.__domNode.id,opt);observers.add(this)}
 disconnect(){observers.delete(this);this._targets.clear();this._queue=[]}
 takeRecords(){let q=this._queue;this._queue=[];return q}
}
function setAttr(n,k,v){k=String(k).toLowerCase();if(!/^[a-z0-9:_-]{1,64}$/.test(k)||['__proto__','constructor','prototype'].includes(k))return;const old=n.attrs[k]??null;if(v===null)delete n.attrs[k];else n.attrs[k]=String(v).slice(0,8192);if(k==='id'||k==='class')invalidate();if(k==='src'&&n.tag==='script')queueScript(n);notifyMutation(n,'attributes',k,old);const c=customDefs.get(n.tag);if(c&&upgraded.has(n.id)&&c.observed?.includes(k)&&old!==(n.attrs[k]??null)){const o=wrap(n);if(typeof o.attributeChangedCallback==='function')Promise.resolve().then(()=>o.attributeChangedCallback(k,old,n.attrs[k]??null))}}
const customDefs=new Map(),upgraded=new Set(),customConnected=new Set(),pendingDefs=new Map();let constructing=null;
function upgradeNode(n,connect=false){const d=customDefs.get(n.tag);if(!d)return;const o=wrap(n);if(upgraded.has(n.id)){if(connect&&!customConnected.has(n.id)){customConnected.add(n.id);if(typeof o.connectedCallback==='function')o.connectedCallback()}return;}upgraded.add(n.id);Object.setPrototypeOf(o,d.ctor.prototype);constructing=o;try{Reflect.construct(d.ctor,[])}catch(e){/* an unsupported custom element must not corrupt the rest of DOM */}finally{constructing=null}for(const k of d.observed||[])if(n.attrs[k]!==undefined&&typeof o.attributeChangedCallback==='function')o.attributeChangedCallback(k,null,n.attrs[k]);if(connect){customConnected.add(n.id);if(typeof o.connectedCallback==='function')o.connectedCallback()}}
function upgradeTree(n,connect=false){walkConnected(n,z=>upgradeNode(z,connect))}
const customElements={
 define(name,ctor){name=String(name).toLowerCase();if(!/^[a-z][a-z0-9._-]*-[a-z0-9._-]+$/.test(name)||typeof ctor!=='function'||customDefs.has(name))throw Error('Invalid custom element');if(customDefs.size>=256)throw Error('Custom element budget');let observed=Array.isArray(ctor.observedAttributes)?ctor.observedAttributes.map(String).slice(0,64):[];customDefs.set(name,{ctor,observed});for(const [id,n] of [...records])if(n.tag===name)upgradeNode(n,connected(n));for(const cb of pendingDefs.get(name)||[])cb(ctor);pendingDefs.delete(name)},
 get(name){return customDefs.get(String(name))?.ctor},
 whenDefined(name){name=String(name);const d=customDefs.get(name);if(d)return Promise.resolve(d.ctor);if(pendingDefs.size>=256&&!pendingDefs.has(name))return Promise.reject(Error('Custom element budget'));return new Promise(resolve=>{let q=pendingDefs.get(name)||[];if(q.length<32){q.push(resolve);pendingDefs.set(name,q)}})},
 upgrade(root){if(root?.__domNode)upgradeTree(root.__domNode,connected(root.__domNode))}
};
