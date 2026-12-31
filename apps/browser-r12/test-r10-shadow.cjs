'use strict';
const assert=require('node:assert/strict'),{makeSession}=require('./browser.cjs'),{createRealm}=require('./realm.cjs'),{parseHTML,visit}=require('./dom.cjs');
(async()=>{
const html=`<html><head><style>.inside{color:#d00000}x-widget .inside{color:#a00000}.label{font-size:16px}</style></head><body><p class="inside">OutsideRed</p><div id="dupePanel">OutsidePanel</div><x-widget id="widget"><b slot="label" class="label" id="light">NamedLight</b><em>DefaultLight</em><i slot="missing">UNSLOTTED</i></x-widget><x-closed id="closed"></x-closed><output id="report">pending</output><script>
const report=document.getElementById('report');
class Widget extends HTMLElement{
 connectedCallback(){
 const root=this.attachShadow({mode:'open'});
 root.innerHTML='<style>:host{display:block}.wrap > .inside{color:#0000cc}::slotted(.label){color:#008800}</style><div class="wrap"><p id="inside" class="inside">InsideBlue</p><slot name="label">BADFALLBACK</slot><slot>BADDEFAULT</slot><slot name="empty">EmptyFallback</slot><button id="shadowButton">ShadowClick</button><button aria-expanded="false" aria-controls="dupePanel">Menu</button><div id="dupePanel">HiddenPanel</div><output id="shadowOut">Before</output></div>';
 const light=document.getElementById('light'),inner=root.getElementById('inside');
 if(!(root instanceof ShadowRoot)||root.host!==this||root.mode!=='open'||this.shadowRoot!==root||document.getElementById('inside')!==null||document.contains(inner)||!inner.isConnected||inner.getRootNode()!==root||inner.getRootNode({composed:true})!==document||root.querySelector('slot[name=label]').assignedNodes()[0]!==light||light.assignedSlot!==root.querySelector('slot[name=label]')||root.querySelector('slot[name=empty]').assignedNodes().length!==0)throw Error('shadow DOM isolation/assignment');
 root.getElementById('shadowButton').addEventListener('click',e=>{if(e.target.id!=='shadowButton')throw Error('inner event target');root.getElementById('shadowOut').textContent='AfterShadowClick';light.setAttribute('slot','empty');if(light.assignedSlot!==root.querySelector('slot[name=empty]'))throw Error('dynamic slot assignment')});
 this.addEventListener('click',e=>{if(e.target!==this)throw Error('outer event retarget');report.textContent='OpenRetarget'});
 }
}
class Closed extends HTMLElement{
 connectedCallback(){const root=this.attachShadow({mode:'closed'});root.innerHTML='<button id="secret">ClosedClick</button>';if(this.shadowRoot!==null||root.mode!=='closed'||document.querySelector('#secret'))throw Error('closed isolation');this.addEventListener('click',e=>{if(e.target!==this||e.composedPath().some(n=>n.id==='secret'||n===root))throw Error('closed path leak');report.textContent='ClosedRetarget'})}
}
customElements.define('x-widget',Widget);customElements.define('x-closed',Closed);report.textContent='DOMPASS';
</script></body></html>`;
 const s=await makeSession(undefined,async url=>({url,html}));let v=await s.command({cmd:'new',cols:100});let id=v.id;v=await s.command({cmd:'navigate',id,value:'https://example.test/'});assert.deepEqual(v.jsErrors,[]);
 const runs=v=>v.runs.map(r=>r.text||'').join(' '),paint=(v,text)=>v.runs.find(r=>r.text===text);
 assert.ok(runs(v).includes('DOMPASS'),runs(v));assert.ok(runs(v).includes('NamedLight')&&runs(v).includes('DefaultLight')&&runs(v).includes('EmptyFallback'),runs(v));assert.ok(!/UNSLOTTED|BADFALLBACK|BADDEFAULT|HiddenPanel/.test(runs(v)),runs(v));assert.ok(runs(v).includes('OutsidePanel'),'duplicate scoped aria-controls leaves other tree visible');
 assert.equal(paint(v,'OutsideRed')?.fg,0xd00000);assert.equal(paint(v,'InsideBlue')?.fg,0x0000cc);assert.equal(paint(v,'NamedLight')?.fg,0x008800);
 const click=paint(v,'ShadowClick');assert.ok(click&&click.node);v=await s.command({cmd:'click',id,node:click.node});assert.deepEqual(v.jsErrors,[]);assert.ok(runs(v).includes('AfterShadowClick')&&runs(v).includes('OpenRetarget'),runs(v));assert.ok(runs(v).includes('BADFALLBACK')&&runs(v).includes('NamedLight')&&!runs(v).includes('EmptyFallback'),'dynamic re-slotting updates projected render');
 const closed=paint(v,'ClosedClick');assert.ok(closed);v=await s.command({cmd:'click',id,node:closed.node});assert.deepEqual(v.jsErrors,[]);assert.ok(runs(v).includes('ClosedRetarget'),runs(v));
 console.log('PASS real rendered ShadowRoot open/closed isolation, named/default/fallback slots, scoped CSS and ::slotted, actual internal click, composed retarget + closed path privacy');
})().catch(e=>{console.error(e);process.exitCode=1});
