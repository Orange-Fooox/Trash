const assert=require('node:assert/strict');
const {parseHTML,content}=require('./dom.cjs');
const {createRealm}=require('./realm.cjs');
(async()=>{
 const root=parseHTML('<html><head><base href="/assets/"></head><body id="body"><select id="language"><option value="en" selected>English</option></select><input id="choice" type="checkbox"><button id="go">go</button><output id="report"></output></body></html>');
 const scripts=[`
 const b=document.body,t=document.getElementById('language'),label=document.createElement('label');
 label.id='lang-label'; label.innerHTML='<strong>Language</strong> &amp; region';
 t.parentNode.insertBefore(label,t);
 const tpl=document.createElement('template');tpl.innerHTML='<section class="cloned"><span>template</span></section>';
 const f=tpl.content.cloneNode(true); b.appendChild(f);
 if(f.childNodes.length!==0||b.querySelector('.cloned').parentNode!==b)throw Error('fragment ownership');
 class Badge extends HTMLElement{connectedCallback(){this.textContent='custom connected'}}
 customElements.define('x-badge',Badge); const badge=document.createElement('x-badge'); b.appendChild(badge);
 if(!(badge instanceof HTMLElement)||badge.ownerDocument!==document)throw Error('element identity');
 const report=document.getElementById('report'),choice=document.getElementById('choice');
 let obs=0;
 new MutationObserver(records=>{obs+=records.length;report.dataset.observed=String(obs)}).observe(label,{attributes:true,childList:true,subtree:true});
 label.style.setProperty('color','red'); label.insertAdjacentHTML('beforeend','<em>added</em>');
 choice.addEventListener('input',()=>{report.textContent='input:'+choice.checked});
 choice.addEventListener('change',()=>{report.textContent+=';change:'+choice.checked});
 let order=[];document.addEventListener('demo',e=>order.push('capture'),true); label.addEventListener('demo',e=>{order.push('target:'+e.detail);e.preventDefault()},{once:true}); b.addEventListener('demo',e=>order.push('bubble')); const notCancelled=label.dispatchEvent(new CustomEvent('demo',{detail:42,bubbles:true,cancelable:true}));label.dispatchEvent(new CustomEvent('demo',{detail:23,bubbles:true})); if(notCancelled||order.join(',')!=='capture,target:42,bubble,capture,bubble')throw Error('event order '+order);
 const image=new Image(48,32);image.src='sample.png';if(!(image instanceof HTMLImageElement)||image.width!==48||image.height!==32||image.src!=='https://example.org/assets/sample.png'||image.isConnected)throw Error('Image constructor');
 if(document.baseURI!=='https://example.org/assets/')throw Error('base URI '+document.baseURI);
 if(label.querySelector('strong').textContent!=='Language'||label.textContent!=='Language & regionadded')throw Error('markup parsing '+label.textContent);
 `];
 const r=await createRealm(root,'https://example.org/page',scripts);
 try{
 assert.deepEqual(r.errors,[]);
 const by=(n,id)=>n.attrs.id===id?n:n.children.map(c=>by(c,id)).find(Boolean);
 const b=by(r.initial.root,'body'),label=by(b,'lang-label'),choice=by(b,'choice'),go=by(b,'go'),report=by(b,'report');
 assert.equal(label.children[0].tag,'strong');assert.equal(label.attrs.style,'color:red');assert.equal(content(b.children.find(n=>n.tag==='x-badge')),'custom connected'); assert.equal(content(b.children.find(n=>n.tag==='section')),'template'); assert.ok(Number(report.attrs['data-observed'])>=2);
 const clicked=await r.click(go.id,{}, {[choice.id]:true});assert.deepEqual(clicked.errors,[]); assert.equal(content(by(clicked.root,'report')),'input:true;change:true');assert.ok('checked' in by(clicked.root,'choice').attrs);
 const same=await r.click(go.id,{}, {[choice.id]:true});assert.equal(content(by(same.root,'report')),'input:true;change:true');
 console.log('R6 REALM: insertBefore, parsed HTML/entities, cloned fragment, customElements, MutationObserver, style, baseURI, checked input/change + capture,target,bubble,once,CustomEvent passed');
 }finally{r.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
