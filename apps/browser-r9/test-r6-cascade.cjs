const assert=require('node:assert/strict'),D=require(process.argv[2]||'./dom.cjs');
const root=D.parseHTML('<html><body><div id="outer"><div class="ancestor"><div class="ancestor"><i id="target" class="foo:bar"></i></div></div></div><ul id="list"><li class="item">1</li><li>2</li><li class="item" id="third">3</li><li class="item" id="fourth">4</li></ul><p id="next"></p><div id="parent"><span class="child" id="kid"></span></div></body></html>');
const parents=new Map(),nodes={};D.visit(root,(n,p)=>{if(p)parents.set(n.id,p);if(n.attrs?.id)nodes[n.attrs.id]=n});
function m(id,s){const c=D.compileSelector(s);assert.ok(c,s);return D.matches(nodes[id],c,parents)}
assert.ok(m('target','#outer > .ancestor i'));
assert.ok(m('target',':is(.other,:where(#outer > .ancestor i)):not(.nope,#else)'));
assert.ok(m('target','.foo\\:bar'));
assert.ok(m('target',':is(#target, i.foo\\:bar)'));
assert.ok(m('fourth','li:nth-child(2n+1 of .item)'));
assert.ok(!m('third','li:nth-child(2n+1 of .item)'));
assert.ok(m('list','ul:has(> li#third):has(+ #next)'));
assert.ok(m('parent','div:has(> .child)'));
assert.ok(!m('parent','div:has(> .absent)'));
assert.ok(D.matches(nodes.parent,D.compileSelector(':scope'),parents,nodes.parent));
let css=`@layer reset, app;
@layer reset { #target { color:red; font-weight:normal !important; } }
@layer app { i { color:blue; font-weight:bold !important; } }
#target{margin: 4px 8px;margin-left:2px;padding-left:99px;padding:1px 2px; background-color:red;}
@media print, screen and (width >= 900px) {#target{margin-top:13px}}
@media (400px < width < 900px) {#target{margin-top:99px}}
@supports (display:grid){#target{padding-top:7px}}
@supports not (display:grid){#target{padding-top:99px}}
@supports (unimplemented-prop:x){#target{padding-top:99px}}
@container (width > 30px){#target{padding-top:88px}}
:where(#target){background-color:blue}
#parent {--base:green;--ink:var(--base)}
#kid {--base:red;color:var(--ink)}`;
const byNode={},def={fg:-1,bg:-1,scale:1,bold:false,italic:false,code:false,hidden:false,pre:false};
const rules=D.splitRules(css,1200);
D.visit(root,(n,p)=>{if(n.tag!=='#text')byNode[n.id]=D.cascade(n,rules,parents,byNode[p?.id]||def)});
let x=byNode[nodes.target.id];assert.equal(x.fg,255);assert.equal(x.bold,false);assert.equal(x.css['margin-top'],'13px');assert.equal(x.css['margin-left'],'2px');assert.equal(x.css['margin-right'],'8px');assert.equal(x.css['padding-left'],'2px');assert.equal(x.css['padding-top'],'7px');assert.equal(x.background,0xff0000);assert.equal(byNode[nodes.kid.id].fg,0x008000);
console.log('PASS R6 selectors, layers, media/supports/container, shorthand, inherited variables (19 assertions)');
