'use strict';
const {decodeAttr}=require('./engine.cjs');
const VOID=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW=new Set(['script','style','title','textarea']);
const BLOCK=new Set('html body article aside blockquote div footer form h1 h2 h3 h4 h5 h6 header li main nav ol p pre section table tr ul'.split(' '));
const SKIP=new Set(['head','script','style','title','meta','link','base','option','svg','iframe','object','template','noscript']);
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const text=s=>decodeAttr(s);
function parseHTML(html){
 let next=1,root={id:next++,tag:'#document',attrs:{},children:[]},stack=[root],pos=0;
 const append=(tag,attrs={},value='')=>{if(next>24000)return null;const x={id:next++,tag,attrs,children:[]};if(tag==='#text')x.text=value;stack.at(-1).children.push(x);return x};
 const addText=s=>{if(s)append('#text',{},text(s))};
 while(pos<html.length&&next<=24000){
  let k=html.indexOf('<',pos);if(k<0){addText(html.slice(pos));break}addText(html.slice(pos,k));pos=k;
  if(html.startsWith('<!--',pos)){let end=html.indexOf('-->',pos+4);pos=end<0?html.length:end+3;continue}
  if(html[pos+1]==='!'){let end=html.indexOf('>',pos+2);pos=end<0?html.length:end+1;continue}
  const tagMatch=/^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9:_-]*)/.exec(html.slice(pos,pos+128));
  if(!tagMatch){addText('<');pos++;continue}
  const closing=!!tagMatch[1],tag=tagMatch[2].toLowerCase();let i=pos+tagMatch[0].length,attrs=Object.create(null),self=false,closed=false;
  while(i<html.length){
   while(/\s/.test(html[i]||'')&&i<html.length)i++;
   if(html[i]==='>'){i++;closed=true;break}if(html[i]==='/'&&html[i+1]==='>'){i+=2;closed=true;self=true;break}
   let m=/^[^\s=/><"'\u0000]+/.exec(html.slice(i,i+512));if(!m){i++;continue}
   let a=m[0].toLowerCase();i+=m[0].length;while(i<html.length&&/\s/.test(html[i]))i++;
   let v='';if(html[i]==='='){i++;while(i<html.length&&/\s/.test(html[i]))i++;
    if(html[i]==='"'||html[i]==="'"){let q=html[i++],j=html.indexOf(q,i);if(j<0){i=html.length;v=html.slice(i)}else{v=html.slice(i,j);i=j+1}}
    else{let j=i;while(i<html.length&&!/[\s>]/.test(html[i]))i++;v=html.slice(j,i)}
   }
   if(a!=='__proto__'&&a!=='constructor'&&a!=='prototype'&&a.length<=64&&Object.keys(attrs).length<64)attrs[a]=text(v.slice(0,8192));
  }
  if(!closed){addText(html.slice(pos));break}pos=i;
  if(closing){const j=stack.map(n=>n.tag).lastIndexOf(tag);if(j>0)stack.length=j;continue}
  if((tag==='p'||BLOCK.has(tag))&&stack.at(-1).tag==='p')stack.pop();
  if(tag==='li'&&stack.at(-1).tag==='li')stack.pop();
  const node=append(tag,attrs);if(!node)break;
  if(RAW.has(tag)){const re=new RegExp('</'+tag+'\\s*>','ig');re.lastIndex=pos;let close=re.exec(html);let raw=html.slice(pos,close?close.index:html.length);if(raw)node.children.push({id:next++,tag:'#text',attrs:{},children:[],text:tag==='script'||tag==='style'?raw:text(raw)});pos=close?re.lastIndex:html.length;continue}
  if(!VOID.has(tag)&&!self&&stack.length<128)stack.push(node)
 }
 return root
}
function visit(root,fn,parent=null){fn(root,parent);for(const child of root.children||[])visit(child,fn,root)}
function content(n){return n.tag==='#text'?n.text||'':(n.children||[]).map(content).join('')}
function gather(root){let out={styles:[],scripts:[],title:''};visit(root,n=>{if(n.tag==='style')out.styles.push({inline:content(n)});if(n.tag==='link'&&(n.attrs.rel||'').toLowerCase().split(/\s+/).includes('stylesheet')&&n.attrs.href)out.styles.push({src:n.attrs.href});if(n.tag==='script'&&(!n.attrs.type||/^(text\/javascript|application\/javascript|module)$/i.test(n.attrs.type)))out.scripts.push({...((n.attrs.src)?{src:n.attrs.src}:{inline:content(n)}),module:n.attrs.type==="module"});if(n.tag==='title'&&!out.title)out.title=content(n)});return out}
function splitRules(css,viewport=1200,depthGuard=0){
 css=String(css).slice(0,262144).replace(/\/\*[\s\S]*?\*\//g,'');const rules=[];let i=0,order=0;
 while(i<css.length&&rules.length<1200){let b=css.indexOf('{',i);if(b<0)break;let selector=css.slice(i,b).trim(),depth=1,e=b+1,q='';for(;e<css.length&&depth;e++){let c=css[e];if(q){if(c===q&&css[e-1]!=='\\')q=''}else if(c==='"'||c==="'")q=c;else if(c==='{')depth++;else if(c==='}')depth--}
  let d=css.slice(b+1,e-1);i=e;
  if(selector.startsWith('@')){
   if(depthGuard<5){
    let include=/^@(?:layer|supports|container)\b/i.test(selector);
    if(/^@media\b/i.test(selector)){include=!/\bprint\b/i.test(selector);for(const m of selector.matchAll(/(min|max)-width\s*:\s*(\d+(?:\.\d+)?)(px|em|rem)/gi)){let threshold=+m[2]*(m[3]==='px'?1:16);if(m[1]==='min'&&viewport<threshold||m[1]==='max'&&viewport>threshold)include=false}}
    if(include)for(const r of splitRules(d,viewport,depthGuard+1))rules.push({...r,order:order++})
   }continue
  }
  for(const v of selector.split(',')){const sel=compileSelector(v.trim());if(sel)rules.push({sel,decl:declarations(d),order:order++})}
 }
 return rules
}
function declarations(s){let d=[];for(const part of String(s||'').split(';')){let i=part.indexOf(':');if(i<0)continue;let key=part.slice(0,i).trim().toLowerCase(),value=part.slice(i+1).trim();let important=/!important\s*$/i.test(value);value=value.replace(/!important\s*$/i,'').trim();if(value.length<=200)d.push({key,value,important})}return d}
function compileSelector(s){
 if(!s||s.length>180||/[:\[\]+~]/.test(s))return null;let raw=s.replace(/\s*>\s*/g,'>').trim().split(/(>|\s+)/).filter(Boolean);let parts=[],combinators=[],spec=0,wantPart=true;
 for(const x of raw){if(/^\s+$/.test(x)||x==='>'){if(wantPart)return null;combinators.push(x==='>'?'>':' ');wantPart=true;continue}
  if(!wantPart)return null;const tokens=x.match(/(?:#[\w-]+|\.[\w-]+|\*|[a-zA-Z][\w-]*)/g);if(!tokens||tokens.join('')!==x)return null;const p={tag:null,id:null,classes:[]};
  for(const t of tokens){if(t[0]==='#'){p.id=t.slice(1);spec+=100}else if(t[0]==='.'){p.classes.push(t.slice(1));spec+=10}else if(t!=='*'){if(p.tag)return null;p.tag=t.toLowerCase();spec++}}
  parts.push(p);wantPart=false
 }
 return wantPart?null:{parts,combinators,spec}
}
function simple(n,p){return n&&n.tag!=='#text'&&(!p.tag||n.tag===p.tag)&&(!p.id||n.attrs.id===p.id)&&p.classes.every(c=>(n.attrs.class||'').split(/\s+/).includes(c))}
function matches(n,sel,parents){let i=sel.parts.length-1;if(!simple(n,sel.parts[i]))return false;while(i>0){let mode=sel.combinators[i-1];i--;n=parents.get(n.id);if(mode==='>'){if(!simple(n,sel.parts[i]))return false}else{while(n&&!simple(n,sel.parts[i]))n=parents.get(n.id);if(!n)return false}}return true}
const colors={black:0x000000,white:0xffffff,red:0xff0000,green:0x008000,blue:0x0000ff,navy:0x000080,gray:0x808080,grey:0x808080,orange:0xffa500,yellow:0xffff00,purple:0x800080,teal:0x008080,silver:0xc0c0c0,maroon:0x800000,aqua:0x00ffff,lime:0x00ff00,transparent:-1};
function color(v){v=String(v).toLowerCase().trim();if(v in colors)return colors[v];if(/^#[0-9a-f]{3}$/.test(v))return parseInt(v.slice(1).split('').map(c=>c+c).join(''),16);if(/^#[0-9a-f]{6}$/.test(v))return parseInt(v.slice(1),16);const m=/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(v);if(m&&m.slice(1).every(x=>+x<=255))return (+m[1]<<16)+(+m[2]<<8)+ +m[3];return null}
function cascade(n,rules,parents,parent){
 const s={fg:parent.fg,bg:parent.bg,scale:parent.scale,bold:parent.bold,italic:parent.italic,code:parent.code,hidden:parent.hidden,block:BLOCK.has(n.tag),pre:n.tag==='pre'||parent.pre, css:Object.create(null),align:parent.align||'left',fontPx:parent.fontPx||16};
 if(/^h[1-6]$/.test(n.tag)){s.bold=true;s.scale=/^h[12]$/.test(n.tag)?2:1}
 if(['b','strong','th','button'].includes(n.tag))s.bold=true;if(['i','em'].includes(n.tag))s.italic=true;if(['code','pre'].includes(n.tag))s.code=true;
 if(n.tag==='a')s.fg=0x126184;if(n.tag==='button'){s.bg=0xe3e8ea;s.fg=0x17242b}
 let best=new Map();function apply(ds,sp,order){for(const d of ds){let w=(d.important?10000000000:0)+sp*10000+order,prev=best.get(d.key);if(!prev||w>=prev.w)best.set(d.key,{w,v:d.value})}}
 for(const r of rules)if(matches(n,r.sel,parents))apply(r.decl,r.sel.spec,r.order);apply(declarations(n.attrs.style),1000,9999);
 for(const [k,{v}] of best){s.css[k]=v;let val=v.toLowerCase();if(k==='color'){let c=color(v);if(c!==null)s.fg=c}
  if(k==='background-color'||k==='background'){let c=color(v);if(c!==null&&c>=0)s.bg=c}
  if(k==='font-size'){let num=parseFloat(v);if(Number.isFinite(num)){if(/rem|em$/.test(v))num*=16;if(/pt$/.test(v))num*=1.333;s.scale=num>=24?2:1}}
  if(k==='font-weight')s.bold=val==='bold'||Number(val)>=600;
  if(k==='font-style')s.italic=val==='italic'||val==='oblique';
  if(k==='display'){if(val==='none')s.hidden=true;if(['block','flex','grid','table','list-item','flow-root'].includes(val))s.block=true;if(['inline','inline-block','inline-flex'].includes(val))s.block=false};if(k==='text-align')s.align=val
  if(k==='white-space'&&val==='pre')s.pre=true
 }
 if(n.attrs.hidden!==undefined||n.attrs['aria-hidden']==='true'||(n.tag==='input'&&n.attrs.type==='hidden'))s.hidden=true;return s
}
function flatten(root,styles,title=''){
 const rules=styles.flatMap(splitRules).map((r,i)=>({...r,order:i})),parents=new Map();visit(root,(n,p)=>{if(p)parents.set(n.id,p)});
 const chunks=['<title>',escape(title),'</title>'];let bg=-1;
 const def={fg:-1,bg:-1,scale:1,bold:false,italic:false,code:false,hidden:false,pre:false};
 function draw(n,s,link='',eid=0){
  if(n.tag==='#text'){if(!n.text||s.hidden)return;let format='<x sty="'+(+s.bold+2*+s.italic+4*+s.code)+'" scale="'+s.scale+'" fg="'+s.fg+'" bg="'+s.bg+'" node="'+eid+'">';let body=escape(n.text);if(link)chunks.push('<a href="',escape(link),'">');chunks.push(format,body,'</x>');if(link)chunks.push('</a>');return}
  if(SKIP.has(n.tag))return;
  const z=cascade(n,rules,parents,s);if(z.hidden)return;
  if(n.tag==='body'&&z.bg>=0)bg=z.bg;
  if(n.tag==='br'||n.tag==='hr'){chunks.push('<br>');return}
  const block=n.tag!=='#document'&&z.block,pre=n.tag==='pre';
  if(block)chunks.push(pre?'<pre>':'<p>');
  let href=n.tag==='a'?n.attrs.href||'':link;
  if(n.tag==='img'&&n.attrs.alt)draw({tag:'#text',text:n.attrs.alt},z,href,n.id);
  if(n.tag==='input'&&n.attrs.placeholder)draw({tag:'#text',text:'['+n.attrs.placeholder+']'},z,href,n.id);
  for(let c of n.children||[])draw(c,z,href,n.tag==='#document'?eid:n.id);
  if(block)chunks.push(pre?'</pre>':'</p>');
 }
 draw(root,def);return {html:chunks.join(''),background:bg,ruleCount:rules.length}
}
function validateTree(root){
 let count=0,ids=new Set();
 function node(n,depth){if(depth>128||!n||typeof n!=='object'||!Number.isInteger(n.id)||n.id<1||n.id>1000000||ids.has(n.id)||typeof n.tag!=='string'||!(/^(?:#[a-z]+|[a-z][a-z0-9:_-]*)$/.test(n.tag))||!Array.isArray(n.children)||++count>24000)throw Error('Invalid sandbox DOM');ids.add(n.id);let a=Object.create(null);for(const [k,v] of Object.entries(n.attrs||{})){if(/^[a-zA-Z0-9:_-]{1,64}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k)&&typeof v==='string')a[k]=v.slice(0,8192)}return {id:n.id,tag:n.tag,attrs:a,children:n.children.map(x=>node(x,depth+1)),...(n.tag==='#text'?{text:String(n.text||'').slice(0,262144)}:{})}}
 return node(root,0)
}
module.exports={parseHTML,gather,flatten,validateTree,escape,content,visit,splitRules,cascade,compileSelector,matches,BLOCK,SKIP,VOID};
