const hostShadows=new Map(),shadowRoots=new Map(),MAX_SHADOW_ROOTS=256;
function physicalRoot(n){let z=n,h=0;while(z&&links.get(z.id)&&h++<128)z=links.get(z.id);return z}
function shadowInfo(n){const r=physicalRoot(n);return r?shadowRoots.get(r.id)||null:null}
function crossParent(n){return links.get(n.id)||shadowRoots.get(n.id)?.host||null}
function walkConnected(n,fn,depth=0){if(!n||depth>128)return;fn(n);if(n.tag!=='template'){for(const c of n.children)walkConnected(c,fn,depth+1);const s=hostShadows.get(n.id);if(s)walkConnected(s.root,fn,depth+1)}}
function ShadowRoot(){throw TypeError('Illegal constructor')};ShadowRoot.prototype=Object.create(DocumentFragment.prototype);ShadowRoot.prototype.constructor=ShadowRoot;
Object.defineProperties(ShadowRoot.prototype,{host:{get(){return wrap(shadowRoots.get(this.__domNode.id)?.host)}},mode:{get(){return shadowRoots.get(this.__domNode.id)?.mode}},delegatesFocus:{get(){return !!shadowRoots.get(this.__domNode.id)?.delegatesFocus}},slotAssignment:{get(){return 'named'}},activeElement:{get(){return activeNode&&physicalRoot(activeNode)===this.__domNode?wrap(activeNode):null}}});
function HTMLSlotElement(){};HTMLSlotElement.prototype=Object.create(HTMLElement.prototype);HTMLSlotElement.prototype.constructor=HTMLSlotElement;
function slotName(n){return n.tag==='#text'?'':String(n.attrs.slot||'')}
function slotsOf(info){let slots=new Map();walkVisible(info.root,n=>{if(n.tag==='slot'){const name=String(n.attrs.name||'');if(!slots.has(name))slots.set(name,n)}});return slots}
function slotAssignment(n){const host=links.get(n.id),info=host&&hostShadows.get(host.id);if(!info||n.tag.startsWith('#')&&n.tag!=='#text')return null;return slotsOf(info).get(slotName(n))||null}
function assignedTo(slot,flatten=false,depth=0){if(depth>32)return [];const info=shadowInfo(slot);if(!info||slot.tag!=='slot')return [];const active=slotsOf(info).get(String(slot.attrs.name||''));let a=active===slot?info.host.children.filter(n=>(!n.tag.startsWith('#')||n.tag==='#text')&&slotName(n)===String(slot.attrs.name||'')):[];if(flatten){if(!a.length)a=slot.children;return a.flatMap(n=>n.tag==='slot'?assignedTo(n,true,depth+1):[n])}return a}
HTMLSlotElement.prototype.assignedNodes=function(opt={}){return collection(assignedTo(this.__domNode,!!opt.flatten).map(wrap))};
HTMLSlotElement.prototype.assignedElements=function(opt={}){return collection(assignedTo(this.__domNode,!!opt.flatten).filter(n=>!n.tag.startsWith('#')).map(wrap))};
DocumentFragment.prototype.getElementById=function(id){let result=null;walkVisible(this.__domNode,n=>{if(!result&&n.attrs.id===String(id))result=wrap(n)});return result};
const SHADOW_HOST_TAGS=new Set('article aside blockquote body div footer h1 h2 h3 h4 h5 h6 header main nav p section span'.split(' '));
Object.defineProperties(Element.prototype,{
 attachShadow:{value:function(options){const n=this.__domNode;if(!n||!SHADOW_HOST_TAGS.has(n.tag)&&!n.tag.includes('-'))throw Error('NotSupportedError: invalid shadow host');const mode=options?.mode;if(!['open','closed'].includes(mode))throw TypeError('ShadowRoot mode required');if(options?.slotAssignment==='manual')throw Error('NotSupportedError: manual slot assignment');if(hostShadows.has(n.id))throw Error('NotSupportedError: shadow root already attached');if(hostShadows.size>=MAX_SHADOW_ROOTS)throw RangeError('Shadow root budget');const root=make('#fragment'),info={host:n,root,mode,delegatesFocus:!!options.delegatesFocus};hostShadows.set(n.id,info);shadowRoots.set(root.id,info);invalidate();return wrap(root)},writable:true,configurable:true},
 shadowRoot:{get(){const x=hostShadows.get(this.__domNode?.id);return x?.mode==='open'?wrap(x.root):null},configurable:true}
});
Object.defineProperty(Node.prototype,'assignedSlot',{get(){const slot=slotAssignment(this.__domNode||{}),info=slot&&shadowInfo(slot);return info?.mode==='open'?wrap(slot):null},configurable:true});
function rootFor(n,options={}){let r=physicalRoot(n),cap=0;while(options.composed&&shadowRoots.has(r?.id)&&cap++<128)r=physicalRoot(shadowRoots.get(r.id).host);return r===tree?document:wrap(r)}
function projectedTree(){
 if(!hostShadows.size)return tree;
 let seen=new Set();
 function project(n,scope=0,assignedScope=0,depth=0){
  if(!n||depth>128||seen.size>=24000||seen.has(n.id))throw Error('Shadow projection budget');seen.add(n.id);
  const out={id:n.id,tag:n.tag,attrs:n.attrs,children:[],...(n.tag==='#text'?{text:n.text||''}:{}),scope,domParent:links.get(n.id)?.id||0,domIndex:links.get(n.id)?.children.indexOf(n)??0,...(assignedScope?{assignedScope}:{})};
  const info=hostShadows.get(n.id);
  if(info){out.shadowHost=info.root.id;out.children=info.root.children.map(c=>project(c,info.root.id,0,depth+1))}
  else if(n.tag==='slot'&&scope){const assigned=assignedTo(n,false);if(assigned.length)out.children=assigned.map(c=>project(c,shadowInfo(c)?.root.id||0,scope,depth+1));else out.children=n.children.map(c=>project(c,scope,0,depth+1))}
  else out.children=n.children.map(c=>project(c,scope,0,depth+1));
  return out;
 }
 return project(tree);
}
function eventParent(n,original,event){const assigned=slotAssignment(n);if(assigned)return assigned;const p=links.get(n.id);if(p)return p;const info=shadowRoots.get(n.id);if(info&&(event.composed||physicalRoot(original)!==n))return info.host;return null}
function eventRetarget(n,current){let a=n,h=0;while(a&&h++<128){const i=shadowInfo(a);if(!i)return a;let c=current,inside=false,j=0;while(c&&j++<128){if(physicalRoot(c)===i.root){inside=true;break}const ci=shadowInfo(c);c=ci?.host||null}if(inside)return a;a=i.host}return a||n}
function eventVisiblePath(path,current){return path.filter(n=>{let q=n,depth=0;while(q&&depth++<128){const info=shadowInfo(q);if(!info)return true;if(info.mode==='closed'){let c=current,inside=false,j=0;while(c&&j++<128){if(physicalRoot(c)===info.root){inside=true;break}c=shadowInfo(c)?.host||null}if(!inside)return false}q=info.host}return true})}
