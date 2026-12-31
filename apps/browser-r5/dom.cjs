'use strict';
const {decodeAttr}=require('./engine.cjs');
const VOID=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW=new Set(['script','style','title','textarea']);
const BLOCK=new Set('html body article aside blockquote div footer form h1 h2 h3 h4 h5 h6 header li main nav ol p pre section table tr ul'.split(' '));
const SKIP=new Set(['head','script','style','title','meta','link','base','option','source','iframe','object','template','noscript']);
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
 css=String(css).slice(0,900000).replace(/\/\*[\s\S]*?\*\//g,'');const rules=[];let i=0,order=0;
 while(i<css.length&&rules.length<12000){let b=css.indexOf('{',i);if(b<0)break;let selector=css.slice(i,b).trim().replace(/^(?:@[^;{}]+;\s*)+/,""),depth=1,e=b+1,q='';for(;e<css.length&&depth;e++){let c=css[e];if(q){if(c===q&&css[e-1]!=='\\')q=''}else if(c==='"'||c==="'")q=c;else if(c==='{')depth++;else if(c==='}')depth--}
  let d=css.slice(b+1,e-1);i=e;
  if(selector.startsWith('@')){
   if(depthGuard<5){
    let include=/^@(?:layer|supports|container)\b/i.test(selector);
    if(/^@media\b/i.test(selector)){include=!/\bprint\b/i.test(selector)&&!/prefers-color-scheme\s*:\s*dark/i.test(selector);for(const m of selector.matchAll(/(min|max)-width\s*:\s*(\d+(?:\.\d+)?)(px|em|rem)/gi)){let threshold=+m[2]*(m[3]==='px'?1:16);if(m[1]==='min'&&viewport<threshold||m[1]==='max'&&viewport>threshold)include=false}}
    if(/^@media\b/i.test(selector)){for(const m of selector.matchAll(/\bwidth\s*(>=|<=|>|<)\s*(\d+(?:\.\d+)?)(px|em|rem)/gi)){let q=+m[2]*(m[3]==='px'?1:16);if(m[1]==='>='&&viewport<q||m[1]==='>'&&viewport<=q||m[1]==='<='&&viewport>q||m[1]==='<'&&viewport>=q)include=false}}if(include)for(const r of splitRules(d,viewport,depthGuard+1))rules.push({...r,order:order++})
   }continue
  }
  for(const v of splitTopLevel(selector,',')){const sel=compileSelector(v.trim());if(sel)rules.push({sel,decl:declarations(d),order:order++})}
 }
 return rules
}
function splitTopLevel(s,sep){let out=[],start=0,depth=0,q='';for(let i=0;i<s.length;i++){let c=s[i];if(q){if(c===q&&s[i-1]!=='\\')q='';continue}if(c==='"'||c==="'"){q=c;continue}if(c==='('||c==='[')depth++;else if(c===')'||c===']')depth=Math.max(0,depth-1);else if(c===sep&&depth===0){out.push(s.slice(start,i));start=i+1}}out.push(s.slice(start));return out}
function declarations(s){let d=[];for(const part of splitTopLevel(String(s||''),';')){let i=part.indexOf(':');if(i<0)continue;let key=part.slice(0,i).trim();if(!key.startsWith('--'))key=key.toLowerCase();let value=part.slice(i+1).trim();let important=/!important\s*$/i.test(value);value=value.replace(/!important\s*$/i,'').trim();if(value.length<=4096&&key.length<=128)d.push({key,value,important})}return d}
function compileSelector(s,level=0){
 if(!s||s.length>280||level>1)return null;
 const compounds=[],combinators=[];let cur='',q='',depth=0,pending=null;
 const flush=()=>{if(cur.trim()){if(compounds.length)combinators.push(pending||' ');compounds.push(cur.trim());cur='';pending=null}};
 for(let i=0;i<s.length;i++){const c=s[i];if(q){cur+=c;if(c===q&&s[i-1]!=='\\')q='';continue}
 if(c==='"'||c==="'"){q=c;cur+=c;continue}if(c==='['||c==='('){depth++;cur+=c;continue}if(c===']'||c===')'){if(--depth<0)return null;cur+=c;continue}
 if(depth===0&&(['>','+','~'].includes(c)||/\s/.test(c))){flush();if(['>','+','~'].includes(c))pending=c;else if(!pending&&compounds.length)pending=' ';continue}
 cur+=c}
 if(q||depth!==0)return null;flush();if(!compounds.length||combinators.length!==compounds.length-1)return null;
 let spec=0,parts=[];for(let raw of compounds){const p={tag:null,id:null,classes:[],attributes:[],pseudos:[]};while(raw){
 let m=/^(#[\w-]+|\.[\w-]+|\*|[A-Za-z][\w-]*)/.exec(raw);
 if(m){const t=m[1];if(t[0]==='#'){p.id=t.slice(1);spec+=100}else if(t[0]==='.'){p.classes.push(t.slice(1));spec+=10}else if(t!=='*'){if(p.tag)return null;p.tag=t.toLowerCase();spec++}raw=raw.slice(t.length);continue}
 m=/^\[\s*([\w:-]+)(?:\s*(\^=|\$=|\*=|~=|\|=|=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+))\s*(i|s)?)?\s*\]/i.exec(raw);if(m){p.attributes.push({key:m[1].toLowerCase(),op:m[2]||null,v:m[3]??m[4]??m[5]??'',ins:m[6]?.toLowerCase()==='i'});spec+=10;raw=raw.slice(m[0].length);continue}
 m=/^:(root|first-child|last-child|only-child|empty|disabled|enabled|checked)\b/i.exec(raw);if(m){p.pseudos.push({name:m[1].toLowerCase()});spec+=10;raw=raw.slice(m[0].length);continue}
 m=/^:(not|is|where)\(([^()]*)\)/i.exec(raw);if(m){const alternatives=splitTopLevel(m[2],',').map(x=>compileSelector(x.trim(),level+1));if(!alternatives.length||alternatives.some(a=>!a||a.parts.length!==1))return null;p.pseudos.push({name:m[1].toLowerCase(),ps:alternatives.map(a=>a.parts[0])});if(m[1].toLowerCase()!=='where')spec+=Math.max(...alternatives.map(a=>a.spec));raw=raw.slice(m[0].length);continue}m=/^:nth-child\(\s*(odd|even|\d+)\s*\)/i.exec(raw);if(m){p.pseudos.push({name:'nth',n:m[1]});spec+=10;raw=raw.slice(m[0].length);continue}
 return null}
 parts.push(p)}
 return {parts,combinators,spec}
}
function simple(n,p,parents){
 if(!n||n.tag==='#text'||p.tag&&p.tag!==n.tag||p.id&&n.attrs.id!==p.id||!p.classes.every(c=>(n.attrs.class||'').split(/\s+/).includes(c)))return false;
 for(const a of p.attributes||[]){if(n.attrs[a.key]===undefined)return false;let v=n.attrs[a.key],b=a.v;if(a.ins){v=v.toLowerCase();b=b.toLowerCase()}if(a.op==='='&&v!==b||a.op==='^='&&(!b||!v.startsWith(b))||a.op==='$='&&(!b||!v.endsWith(b))||a.op==='*='&&(!b||!v.includes(b))||a.op==='~='&&!v.split(/\s+/).includes(b)||a.op==='|='&&v!==b&&!v.startsWith(b+'-'))return false}
 for(const x of p.pseudos||[]){let parent=parents.get(n.id),sib=parent?.children.filter(c=>c.tag!=='#text')||[];
 if(x.name==='root'&&n.tag!=='html')return false;if(x.name==='first-child'&&sib[0]!==n)return false;if(x.name==='last-child'&&sib.at(-1)!==n)return false;if(x.name==='only-child'&&sib.length!==1)return false;if(x.name==='empty'&&n.children.some(c=>c.tag!=='#text'||c.text))return false;if(x.name==='disabled'&&n.attrs.disabled===undefined)return false;if(x.name==='enabled'&&(!['button','input','select','textarea'].includes(n.tag)||n.attrs.disabled!==undefined))return false;if(x.name==='checked'&&n.attrs.checked===undefined&&n.attrs.selected===undefined)return false;if(x.name==='not'&&x.ps.some(p=>simple(n,p,parents)))return false;if((x.name==='is'||x.name==='where')&&!x.ps.some(p=>simple(n,p,parents)))return false;if(x.name==='nth'){let i=sib.indexOf(n)+1;if(!i||(x.n==='odd'?i%2!==1:x.n==='even'?i%2!==0:i!==+x.n))return false}}
 return true
}
function matches(n,sel,parents){let i=sel.parts.length-1;if(!simple(n,sel.parts[i],parents))return false;while(i>0){let mode=sel.combinators[i-1];i--;if(mode==='+'||mode==='~'){let par=parents.get(n.id),siblings=par?.children.filter(x=>x.tag!=='#text')||[],j=siblings.indexOf(n)-1;n=null;for(;j>=0;j--){if(simple(siblings[j],sel.parts[i],parents)){n=siblings[j];break}if(mode==='+')break}if(!n)return false}else{n=parents.get(n.id);if(mode==='>'){if(!simple(n,sel.parts[i],parents))return false}else{while(n&&!simple(n,sel.parts[i],parents))n=parents.get(n.id);if(!n)return false}}}return true}
function resolveVars(value,vars,level=0){
 if(level>12||typeof value!=='string')return null;
 let at=value.indexOf('var(');if(at<0)return value;let end=at+4,depth=1,comma=-1;
 for(;end<value.length&&depth;end++){const c=value[end];if(c==='(')depth++;else if(c===')')depth--;else if(c===','&&depth===1&&comma<0)comma=end}
 if(depth)return null;let k=value.slice(at+4,comma<0?end-1:comma).trim();if(!/^--[\w-]+$/.test(k))return null;
 let r=Object.prototype.hasOwnProperty.call(vars,k)?resolveVars(vars[k],vars,level+1):null;
 if(r===null&&comma>=0)r=resolveVars(value.slice(comma+1,end-1).trim(),vars,level+1);if(r===null)return null;
 return resolveVars(value.slice(0,at)+r+value.slice(end),vars,level+1)
}
const colors={black:0x000000,white:0xffffff,red:0xff0000,green:0x008000,blue:0x0000ff,navy:0x000080,gray:0x808080,grey:0x808080,orange:0xffa500,yellow:0xffff00,purple:0x800080,teal:0x008080,silver:0xc0c0c0,maroon:0x800000,aqua:0x00ffff,lime:0x00ff00,transparent:-1};
function color(v){v=String(v).toLowerCase().trim();if(v in colors)return colors[v];if(/^#[0-9a-f]{3}$/.test(v))return parseInt(v.slice(1).split('').map(c=>c+c).join(''),16);if(/^#[0-9a-f]{6}$/.test(v))return parseInt(v.slice(1),16);if(/^#[0-9a-f]{8}$/.test(v))return v.endsWith('00')?-1:parseInt(v.slice(1,7),16);if(/^#[0-9a-f]{4}$/.test(v))return v.endsWith('0')?-1:parseInt(v.slice(1,4).split('').map(c=>c+c).join(''),16);const m=/^rgba?\(\s*(\d+)\s*(?:,|\s)\s*(\d+)\s*(?:,|\s)\s*(\d+)(?:\s*(?:,|\/)\s*([\d.]+%?))?\s*\)$/.exec(v);if(m&&m[4]!==undefined&&parseFloat(m[4])===0)return -1;if(m&&m.slice(1,4).every(x=>+x<=255))return (+m[1]<<16)+(+m[2]<<8)+ +m[3];return null}
function cascade(n,rules,parents,parent){
 const s={fg:parent.fg,bg:parent.bg,scale:parent.scale,bold:parent.bold,italic:parent.italic,code:parent.code,hidden:parent.hidden,block:BLOCK.has(n.tag),pre:n.tag==='pre'||parent.pre, css:Object.create(null),vars:Object.assign(Object.create(null),parent.vars||{}),background:-1,align:parent.align||'left',fontPx:parent.fontPx||16};
 if(/^h[1-6]$/.test(n.tag)){s.bold=true;s.scale=/^h[12]$/.test(n.tag)?2:1}
 if(['b','strong','th','button'].includes(n.tag))s.bold=true;if(['i','em'].includes(n.tag))s.italic=true;if(['code','pre'].includes(n.tag))s.code=true;
 if(n.tag==='a')s.fg=0x126184;if(n.tag==='button'){s.bg=0xe3e8ea;s.fg=0x17242b}
 let best=new Map();function apply(ds,sp,order){for(const d of ds){let w=(d.important?10000000000:0)+sp*10000+order,prev=best.get(d.key);if(!prev||w>=prev.w)best.set(d.key,{w,v:d.value})}}
 for(const r of rules)if(matches(n,r.sel,parents))apply(r.decl,r.sel.spec,r.order);apply(declarations(n.attrs.style),1000,9999);
 for(const [k,{v}] of best){if(k.startsWith("--"))s.vars[k]=v}for(const [k,entry] of best){if(k.startsWith("--"))continue;let v=resolveVars(entry.v,s.vars);if(v===null)continue;s.css[k]=v;let val=v.toLowerCase();if(k==='color'){let c=color(v);if(c!==null)s.fg=c}
  if(k==='background-color'||k==='background'){let c=color(v);if(c!==null&&c>=0)s.bg=s.background=c}
  if(k==='font-size'){let num=parseFloat(v);if(Number.isFinite(num)){if(/rem|em$/.test(v))num*=16;if(/pt$/.test(v))num*=1.333;s.scale=num>=24?2:1}}
  if(k==='font-weight')s.bold=val==='bold'||Number(val)>=600;
  if(k==='font-style')s.italic=val==='italic'||val==='oblique';
  if(k==='display'){if(val==='none')s.hidden=true;if(['block','flex','grid','table','list-item','flow-root'].includes(val))s.block=true;if(['inline','inline-block','inline-flex'].includes(val))s.block=false};if(k==='text-align')s.align=val
  if(k==='white-space'&&val==='pre')s.pre=true
 }
 if(n.attrs.hidden!==undefined||/(?:^|\s)(?:sr-only|visually-hidden|screen-reader-only)(?:\s|$)/i.test(n.attrs.class||'')||(n.tag==='input'&&n.attrs.type==='hidden')||s.css.visibility==='hidden'||(s.css.opacity==='0'&&s.css['pointer-events']==='none'&&['absolute','fixed'].includes(s.css.position))||(s.css['clip-path']||'').includes('inset(50%')||(n.attrs.popover!==undefined&&n.attrs['data-trash-open']===undefined))s.hidden=true;return s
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
