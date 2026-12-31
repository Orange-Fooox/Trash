'use strict';
const assert=require('node:assert/strict'),{createRealm}=require('./realm.cjs'),{parseHTML,content,visit}=require('./dom.cjs');
(async()=>{
 const tree=parseHTML('<html><body><div id="clip"><div id="target"></div></div><div id="hidden"></div><button id="stop">stop</button><output id="log"></output></body></html>');let ids={};visit(tree,n=>{if(n.attrs.id)ids[n.attrs.id]=n.id});
 const geometry={
 [ids.target]:{x:30,y:120,width:100,height:100},
 [ids.clip]:{x:0,y:0,width:200,height:1000},
 [ids.stop]:{x:0,y:0,width:60,height:20},
 [ids.log]:{x:0,y:0,width:100,height:30}
 },vp={width:200,height:100,scrollX:0,scrollY:0};
 let r=await createRealm(tree,'https://example.test/',[`
const t=document.getElementById('target'),h=document.getElementById('hidden'),out=document.getElementById('log');
const initialRect=t.getBoundingClientRect();if(initialRect.y!==120||initialRect.width!==100||window.innerWidth!==200||window.innerHeight!==100||h.getBoundingClientRect().width!==0||h.getClientRects().length!==0)throw Error('initial rect');
const observer=new IntersectionObserver(entries=>{for(const e of entries){if(!(e instanceof IntersectionObserverEntry)||e.target.getBoundingClientRect().top!==e.boundingClientRect.top)throw Error('entry rect');out.textContent+=e.target.id+':'+e.isIntersecting+':'+e.intersectionRatio+';'}},{threshold:[0,.5,1]});
observer.observe(t);observer.observe(h);
const margin=new IntersectionObserver(entries=>{for(const e of entries)out.dataset.margin=String(e.isIntersecting)},{rootMargin:'30px 0px',threshold:[0]});margin.observe(t);
document.getElementById('stop').addEventListener('click',()=>{observer.unobserve(t);observer.disconnect();margin.disconnect()});
`],null,new Map(),undefined,null,{geometry,viewport:vp});
 try{
 const value=s=>{let node;visit(s.root,n=>{if(n.attrs.id==='log')node=n});return {log:content(node),margin:node.attrs['data-margin'],observers:s.observers}};
 assert.deepEqual(r.errors,[]);assert.equal(value(r.initial).log,'');
 let s=await r.updateGeometry(geometry,vp);assert.deepEqual(s.errors,[]);assert.equal(value(s).log,'target:false:0;hidden:false:0;');assert.equal(value(s).margin,'true');
 s=await r.updateGeometry(geometry,{...vp,scrollY:70});assert.equal(value(s).log,'target:false:0;hidden:false:0;target:true:0.5;');
 s=await r.updateGeometry(geometry,{...vp,scrollY:80});assert.equal(value(s).log,'target:false:0;hidden:false:0;target:true:0.5;');
 s=await r.updateGeometry(geometry,{...vp,scrollY:120});assert.equal(value(s).log,'target:false:0;hidden:false:0;target:true:0.5;target:true:1;');
 s=await r.updateGeometry(geometry,{...vp,scrollY:250});assert.equal(value(s).log,'target:false:0;hidden:false:0;target:true:0.5;target:true:1;target:false:0;');
 s=await r.click(ids.stop);assert.equal(s.observers,0);const before=value(s).log;s=await r.updateGeometry(geometry,{...vp,scrollY:120});assert.equal(value(s).log,before);
 console.log('PASS initial real rects; missing/hidden zero; actual viewport scroll; rootMargin; threshold crossings; unobserve/disconnect; no duplicate callbacks');
 }finally{r.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
