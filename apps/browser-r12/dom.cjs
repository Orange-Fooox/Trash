'use strict';
const {decodeAttr}=require('./engine.cjs');
const VOID=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW=new Set(['script','style','title','textarea']);
const BLOCK=new Set('html body article aside blockquote div footer form h1 h2 h3 h4 h5 h6 header li main nav ol p pre section table tr ul'.split(' '));
const SKIP=new Set(['head','script','style','title','meta','link','base','option','source','iframe','object','template','noscript']);
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const ENT=require('./html-entities.json');
const C1=[8364,129,8218,402,8222,8230,8224,8225,710,8240,352,8249,338,141,381,143,144,8216,8217,8220,8221,8226,8211,8212,732,8482,353,8250,339,157,382,376];
function text(s,attribute=false){
 return String(s).replace(/&(?:#(?:[xX][0-9a-fA-F]+|[0-9]+);?|[A-Za-z][A-Za-z0-9]{0,31};?)/g,(m,at,source)=>{
  if(m[1]==='#'){const hex=m[2]==='x'||m[2]==='X';let n=parseInt(m.slice(hex?3:2),hex?16:10);if(!n||n>0x10ffff||n>=0xd800&&n<=0xdfff)n=0xfffd;else if(n>=128&&n<160)n=C1[n-128];return String.fromCodePoint(n)}
  const raw=m.slice(1);for(let l=raw.length;l>0;l--){const key=raw.slice(0,l);if(!Object.prototype.hasOwnProperty.call(ENT,key))continue;const next=source[at+l+1]||'';if(attribute&&!key.endsWith(';')&&/[A-Za-z0-9=]/.test(next))return m;return ENT[key]+raw.slice(l)}return m
 })
}
const PSTART=new Set('address article aside blockquote details dialog div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr main menu nav ol p pre search section table ul'.split(' '));
const PSTOP=new Set('html table td th template button select svg math foreignobject'.split(' '));
const SECTION=new Set(['tbody','thead','tfoot']);
const TABLE_CONTEXT=new Set(['table','tbody','thead','tfoot','tr','colgroup']);
const TABLE_TOKENS=new Set('caption col colgroup tbody thead tfoot tr td th style script template'.split(' '));
const RAW_HTML=new Set(['script','style','title','textarea','xmp','iframe','noembed','noframes','noscript']);
const RAW_RCDATA=new Set(['title','textarea']);
const HEADING=new Set(['h1','h2','h3','h4','h5','h6']);
function parseHTML(html){
 html=String(html).replace(/\r\n?/g,'\n').replace(/\u0000/g,'\ufffd');
 let next=1,root={id:next++,tag:'#document',attrs:{},children:[]},stack=[root],pos=0;
 const top=()=>stack.at(-1);
 const scoped=(names,stops=new Set())=>{for(let i=stack.length-1;i>0;i--){let t=stack[i].tag;if(names.has(t))return i;if(stops.has(t))break}return -1};
 const close=(names,stops)=>{let i=scoped(names,stops);if(i>0)stack.length=i;return i};
 const lastTable=()=>scoped(new Set(['table']),new Set(['template','foreignobject']));
 const tableOuter=()=>TABLE_CONTEXT.has(top().tag)?lastTable():-1;
 const append=(tag,attrs={},value='',foster=-1)=>{
  if(next>24000)return null;const x={id:next++,tag,attrs,children:[]};if(tag==='#text')x.text=value;
  if(foster>0){let siblings=stack[foster-1].children,where=siblings.indexOf(stack[foster]);if(where>=0)siblings.splice(where,0,x);else siblings.push(x)}else top().children.push(x);return x
 };
 const push=tag=>{let x=append(tag,Object.create(null));if(x&&stack.length<128)stack.push(x);return x};
 const addText=s=>{if(s)append('#text',{},text(s),/\S/.test(s)?tableOuter():-1)};
 const foreign=()=>{for(let i=stack.length-1;i>0;i--){let t=stack[i].tag;if(t==='foreignobject')return false;if(t==='svg'||t==='math')return true}return false};
 function repair(tag){
  if(PSTART.has(tag))close(new Set(['p']),PSTOP);
  if(tag==='li')close(new Set(['li']),new Set(['ul','ol','table','template','html']));
  if(tag==='dt'||tag==='dd')close(new Set(['dt','dd']),new Set(['dl','table','template','html']));
  if(HEADING.has(tag))close(HEADING,PSTOP);
  if(tag==='a'||tag==='button')close(new Set([tag]),new Set(['html','table','td','th','template']));
  if(tag==='option'||tag==='optgroup'){close(new Set(['option']),new Set(['select','optgroup','datalist','template']));if(tag==='optgroup')close(new Set(['optgroup']),new Set(['select','template']))}
  const t=lastTable();if(t<0)return;
  if(tag==='caption'||tag==='colgroup'||SECTION.has(tag)){stack.length=t+1;return}
  if(tag==='col'){if(top().tag!=='colgroup'){stack.length=t+1;push('colgroup')}return}
  if(tag==='tr'||tag==='td'||tag==='th'){
   let section=-1,row=-1;
   for(let i=stack.length-1;i>t;i--){if(row<0&&stack[i].tag==='tr')row=i;if(SECTION.has(stack[i].tag)){section=i;break}}
   if(section<0){stack.length=t+1;if(!push('tbody'))return;section=stack.length-1;row=-1}
   if(tag==='tr'){stack.length=section+1;return}
   if(row<0){stack.length=section+1;if(!push('tr'))return;row=stack.length-1}
   stack.length=row+1;
  }else if(top().tag==='colgroup'&&tag!=='template')stack.pop()
 }
 while(pos<html.length&&next<=24000){
  let k=html.indexOf('<',pos);if(k<0){addText(html.slice(pos));break}addText(html.slice(pos,k));pos=k;
  if(html.startsWith('<!--',pos)){let end=html.indexOf('-->',pos+4);pos=end<0?html.length:end+3;continue}
  if(html[pos+1]==='!'||html[pos+1]==='?'){let end=html.indexOf('>',pos+2);pos=end<0?html.length:end+1;continue}
  const tagMatch=/^<(\/?)\s*([a-zA-Z][a-zA-Z0-9:_-]*)/.exec(html.slice(pos,pos+128));
  if(!tagMatch){addText('<');pos++;continue}
  const closing=!!tagMatch[1],tag=tagMatch[2].toLowerCase();let i=pos+tagMatch[0].length,attrs=Object.create(null),self=false,closed=false;
  while(i<html.length){
   while(/\s/.test(html[i]||'')&&i<html.length)i++;
   if(html[i]==='>'){i++;closed=true;break}if(html[i]==='/'&&html[i+1]==='>'){i+=2;closed=true;self=true;break}
   let m=/^[^\s=/><"'\u0000]+/.exec(html.slice(i,i+512));if(!m){i++;continue}
   let a=m[0].toLowerCase();i+=m[0].length;while(i<html.length&&/\s/.test(html[i]))i++;
   let v='';if(html[i]==='='){i++;while(i<html.length&&/\s/.test(html[i]))i++;
    if(html[i]==='"'||html[i]==="'"){let q=html[i++],j=html.indexOf(q,i);if(j<0){v=html.slice(i);i=html.length}else{v=html.slice(i,j);i=j+1}}
    else{let j=i;while(i<html.length&&!/[\s>]/.test(html[i]))i++;v=html.slice(i,j);i=j}
   }
   if(a!=='__proto__'&&a!=='constructor'&&a!=='prototype'&&a.length<=64&&Object.keys(attrs).length<64&&!(a in attrs))attrs[a]=text(v.slice(0,8192),true);
  }
  if(!closed){addText(html.slice(pos));break}pos=i;
  if(closing){if(VOID.has(tag))continue;const j=stack.map(n=>n.tag).lastIndexOf(tag);if(j>0)stack.length=j;else if(tag==='p'&&!foreign())append('p',Object.create(null));continue}
  const isForeign=foreign()||tag==='svg'||tag==='math';
  if(!isForeign)repair(tag);
  const foster=!isForeign&&!TABLE_TOKENS.has(tag)?tableOuter():-1;
  const node=append(tag,attrs,'',foster);if(!node)break;
  if(!isForeign&&tag==='plaintext'){if(next<=24000)node.children.push({id:next++,tag:'#text',attrs:{},children:[],text:html.slice(pos)});break}
  if(!isForeign&&RAW_HTML.has(tag)){
   const re=new RegExp('</'+tag+'(?=[\\s/>])[^>]*>','ig');re.lastIndex=pos;let end=re.exec(html);let raw=html.slice(pos,end?end.index:html.length);
   if(tag==='textarea'&&raw.startsWith('\n'))raw=raw.slice(1);
   if(raw&&next<=24000)node.children.push({id:next++,tag:'#text',attrs:{},children:[],text:RAW_RCDATA.has(tag)?text(raw):raw});pos=end?re.lastIndex:html.length;continue
  }
  if(!isForeign&&(tag==='pre'||tag==='listing')&&html[pos]==='\n')pos++;
  if(!VOID.has(tag)&&!(self&&isForeign)&&stack.length<128)stack.push(node)
 }
 return root
}
function visit(root,fn,parent=null){fn(root,parent);for(const child of root.children||[])visit(child,fn,root)}
function content(n){return n.tag==='#text'?n.text||'':(n.children||[]).map(content).join('')}
function gather(root){let out={styles:[],scripts:[],title:'',base:''};function active(n){if(['template','noscript','iframe','object'].includes(n.tag))return;if(n.tag==='base'&&!out.base&&n.attrs.href)out.base=n.attrs.href;if(n.tag==='style')out.styles.push({inline:content(n)});if(n.tag==='link'&&(n.attrs.rel||'').toLowerCase().split(/\s+/).includes('stylesheet')&&n.attrs.href)out.styles.push({src:n.attrs.href});if(n.tag==='script'&&(!n.attrs.type||/^(text\/javascript|application\/javascript|module)$/i.test(n.attrs.type)))out.scripts.push({...((n.attrs.src)?{src:n.attrs.src}:{inline:content(n)}),module:n.attrs.type==='module'});if(n.tag==='title'&&!out.title)out.title=content(n);for(const c of n.children||[])active(c)}active(root);return out}
function mediaMatches(query,viewport){
 const width=typeof viewport==='object'?+(viewport.width||1200):+viewport||1200,height=typeof viewport==='object'?+(viewport.height||700):700;
 const settings=typeof viewport==='object'?viewport:{},unit=(n,u)=>+n*(u==='px'||!u?1:u==='em'||u==='rem'?16:u==='vw'?width/100:u==='vh'?height/100:1);
 const cmp=(a,op,b)=>op==='<'?a<b:op==='<='?a<=b:op==='>'?a>b:op==='>='?a>=b:a===b;
 function feature(raw){let t=raw.trim().toLowerCase();if(!t)return false;
  let m=/^(min|max)-?(width|height)\s*:\s*(-?(?:\d*\.)?\d+)(px|em|rem|vw|vh)?$/.exec(t);if(m){let v=m[2]==='width'?width:height,q=unit(m[3],m[4]);return m[1]==='min'?v>=q:v<=q}
  m=/^(width|height)\s*:\s*(-?(?:\d*\.)?\d+)(px|em|rem|vw|vh)?$/.exec(t);if(m)return (m[1]==='width'?width:height)===unit(m[2],m[3]);
  m=/^(width|height)\s*(<=|>=|<|>|=)\s*(-?(?:\d*\.)?\d+)(px|em|rem|vw|vh)?$/.exec(t);if(m)return cmp(m[1]==='width'?width:height,m[2],unit(m[3],m[4]));
  m=/^(-?(?:\d*\.)?\d+)(px|em|rem|vw|vh)?\s*(<=|>=|<|>|=)\s*(width|height)(?:\s*(<=|>=|<|>|=)\s*(-?(?:\d*\.)?\d+)(px|em|rem|vw|vh)?)?$/.exec(t);if(m){let v=m[4]==='width'?width:height;return cmp(unit(m[1],m[2]),m[3],v)&&(!m[5]||cmp(v,m[5],unit(m[6],m[7])))}
  m=/^(min|max)-aspect-ratio\s*:\s*(\d+)\s*\/\s*(\d+)$/.exec(t);if(m){let x=width/Math.max(1,height),y=+m[2]/+m[3];return m[1]==='min'?x>=y:x<=y}
  m=/^(orientation|prefers-color-scheme|prefers-reduced-motion|prefers-reduced-transparency|prefers-contrast|forced-colors|pointer|any-pointer|hover|any-hover|scripting|display-mode)\s*:\s*([a-z-]+)$/.exec(t);
  if(m){let actual={orientation:width>=height?'landscape':'portrait','prefers-color-scheme':settings.colorScheme||'light','prefers-reduced-motion':settings.reducedMotion?'reduce':'no-preference','prefers-reduced-transparency':'no-preference','prefers-contrast':'no-preference','forced-colors':'none',pointer:'fine','any-pointer':'fine',hover:'hover','any-hover':'hover',scripting:'enabled','display-mode':'browser'};return actual[m[1]]===m[2]}
  return t==='width'||t==='height'||t==='color'||t==='hover'||t==='pointer'
 }
 function branch(q){q=q.trim().toLowerCase();let neg=false;if(q.startsWith('not ')){neg=true;q=q.slice(4).trim()}q=q.replace(/^only\s+/,'');let type=/^(all|screen|print|speech)\b/.exec(q),yes=true;if(type){yes=type[1]==='all'||type[1]==='screen';q=q.slice(type[0].length).trim().replace(/^and\s+/,'')}else if(/^[a-z]/.test(q))yes=false;
  if(q){let matches=[...q.matchAll(/\(([^()]*)\)/g)];if(!matches.length)return false;let rest=q.replace(/\([^()]*\)/g,'');if(!/^\s*(?:(?:and|or)\s*)*$/i.test(rest))return false;let v=matches.map(m=>feature(m[1]));yes=yes&&(/\bor\b/i.test(rest)?v.some(Boolean):v.every(Boolean))}
  return neg?!yes:yes
 }return splitTopLevel(query,',').some(branch)
}
function supportsMatches(raw,viewport){
 let q=raw.trim(),neg=false;if(/^not\s+/i.test(q)){neg=true;q=q.replace(/^not\s+/i,'')}
 let m=/^selector\((.*)\)$/i.exec(q);if(m)return neg?!compileSelector(m[1]):!!compileSelector(m[1]);
 const props=new Set(['display','position','color','background-color','background','width','height','margin','padding','min-width','max-width','min-height','font-size','font-weight','text-align','flex','flex-grow','flex-shrink','flex-basis','flex-wrap','flex-direction','align-items','justify-content','grid-template-columns','gap','column-gap','row-gap','box-sizing','visibility','opacity','overflow','border','border-width','border-color','border-style','line-height','font-family','white-space']);
 // Unknown features intentionally return false; this renderer doesn't advertise APIs it lacks.
 let rows=[...q.matchAll(/\(([a-z-]+)\s*:\s*([^()]*)\)/gi)];if(!rows.length)return false;let rest=q.replace(/\([a-z-]+\s*:\s*[^()]*\)/gi,'');if(!/^\s*(?:(?:and|or)\s*)*$/i.test(rest))return false;let v=rows.map(x=>props.has(x[1].toLowerCase())&&(x[1].toLowerCase()!=='display'||/^(block|inline|inline-block|none|flex|inline-flex|grid|list-item|table|contents|flow-root)$/.test(x[2].trim())));let hit=/\bor\b/i.test(rest)?v.some(Boolean):v.every(Boolean);return neg?!hit:hit
}
function splitRules(css,viewport=1200,depthGuard=0,state={layers:new Map()},layer=null,selectorAdapter=null){
 css=String(css).slice(0,900000);let cleaned='',q='';for(let i=0;i<css.length;i++){let c=css[i];if(c==='\\'){cleaned+=c+(css[++i]||'');continue}if(q){cleaned+=c;if(c===q)q='';continue}if(c==='"'||c==="'"){q=c;cleaned+=c;continue}if(c==='/'&&css[i+1]==='*'){let e=css.indexOf('*/',i+2);if(e<0)break;i=e+1;cleaned+=' ';continue}cleaned+=c}css=cleaned;
 const rules=[];let i=0,order=0;
 const register=n=>{if(!state.layers.has(n))state.layers.set(n,state.layers.size);return n};
 const layerName=n=>register(layer?layer+'.'+n:n);
 while(i<css.length&&rules.length<12000){
  while(i<css.length&&/\s/.test(css[i]))i++;
  let b=i,dep=0,q='',mark='';for(;b<css.length;b++){let c=css[b];if(c==='\\'){b++;continue}if(q){if(c===q)q='';continue}if(c==='"'||c==="'"){q=c;continue}if(c==='('||c==='[')dep++;else if(c===')'||c===']')dep=Math.max(0,dep-1);else if(dep===0&&(c===';'||c==='{')){mark=c;break}}
  if(!mark)break;let selector=css.slice(i,b).trim();
  if(mark===';'){let m=/^@layer\s+(.+)$/i.exec(selector);if(m)for(const name of m[1].split(',').map(s=>s.trim()).filter(s=>/^[\w.-]+$/.test(s)))layerName(name);i=b+1;continue}
  let depth=1,e=b+1;dep=0;q='';for(;e<css.length&&depth;e++){let c=css[e];if(c==='\\'){e++;continue}if(q){if(c===q)q='';continue}if(c==='"'||c==="'"){q=c;continue}if(c==='('||c==='[')dep++;else if(c===')'||c===']')dep=Math.max(0,dep-1);else if(dep===0&&c==='{')depth++;else if(dep===0&&c==='}')depth--}
  if(depth)break;let d=css.slice(b+1,e-1);i=e;
  if(selector.startsWith('@')){
   if(depthGuard<5){let include=false,l=layer;
    if(/^@media\b/i.test(selector))include=mediaMatches(selector.replace(/^@media\s*/i,''),viewport);
    else if(/^@supports\b/i.test(selector))include=supportsMatches(selector.replace(/^@supports\s*/i,''),viewport);
    else if(/^@layer\b/i.test(selector)){include=true;let name=selector.replace(/^@layer\s*/i,'').trim();l=layerName(/^[\w.-]+$/.test(name)?name:'@anonymous-'+state.layers.size)}
    // @container requires actual container dimensions (not viewport). Until that exists don't apply it.
    if(include)for(const r of splitRules(d,viewport,depthGuard+1,state,l,selectorAdapter)){if(rules.length>=12000)break;rules.push({...r,order:order++})}
   }continue
  }
  const decl=declarations(d);if(!decl.length)continue;
  for(const v of splitTopLevel(selector,',')){const a=selectorAdapter?selectorAdapter(v.trim()):{selector:v.trim()};if(!a)continue;const sel=compileSelector(a.selector);if(sel){rules.push({sel,decl,order:order++,layer:layer===null?null:state.layers.get(layer),...(a.kind?{kind:a.kind}:{})});if(rules.length>=12000)break}}
 }return rules
}

function splitTopLevel(s,sep){let out=[],start=0,depth=0,q='';for(let i=0;i<s.length;i++){let c=s[i];if(c==='\\'){i++;continue}if(q){if(c===q)q='';continue}if(c==='"'||c==="'"){q=c;continue}if(c==='('||c==='['||c==='{')depth++;else if(c===')'||c===']'||c==='}')depth=Math.max(0,depth-1);else if(c===sep&&depth===0){out.push(s.slice(start,i));start=i+1}}out.push(s.slice(start));return out}
function cssUnescape(s){return String(s).replace(/\\(?:([0-9a-f]{1,6})\s?|([^\n\r\f]))/gi,(_,hex,c)=>{if(!hex)return c||'';let n=parseInt(hex,16);return String.fromCodePoint(n===0||n>0x10ffff||n>=0xd800&&n<=0xdfff?0xfffd:n)})}
function balancedArgs(raw,at){let d=1,q='';for(let i=at+1;i<raw.length;i++){let c=raw[i];if(c==='\\'){i++;continue}if(q){if(c===q)q='';continue}if(c==='"'||c==="'"){q=c;continue}if(c==='(')d++;if(c===')'&&!--d)return {arg:raw.slice(at+1,i),end:i+1}}return null}
function nthFormula(raw){let s=raw.replace(/\s+/g,'').toLowerCase();if(s==='odd')return [2,1];if(s==='even')return [2,0];if(/^[+-]?\d+$/.test(s))return [0,+s];let m=/^([+-]?\d*)n([+-]\d+)?$/.exec(s);if(!m)return null;return [m[1]==='-'?-1:m[1]==='+'||!m[1]?1:+m[1],+(m[2]||0)]}
function compileSelector(s,level=0,inHas=false){
 if(!s||s.length>760||level>4)return null;
 const compounds=[],combinators=[];let cur='',q='',depth=0,pending=null,bad=false;
 const flush=()=>{if(cur.trim()){if(compounds.length)combinators.push(pending||' ');compounds.push(cur.trim());cur='';pending=null}};
 for(let i=0;i<s.length;i++){const c=s[i];
  if(c==='\\'){let m=/^\\(?:[0-9a-f]{1,6}\s?|[^\n\r\f])/i.exec(s.slice(i));if(!m)return null;cur+=m[0];i+=m[0].length-1;continue}
  if(q){cur+=c;if(c===q)q='';continue}
  if(c==='"'||c==="'"){q=c;cur+=c;continue}if(c==='['||c==='('){depth++;cur+=c;continue}if(c===']'||c===')'){if(--depth<0)return null;cur+=c;continue}
  if(depth===0&&(['>','+','~'].includes(c)||/\s/.test(c))){flush();if(['>','+','~'].includes(c)){if(!compounds.length||pending&&pending!==' ')return null;pending=c}else if(!pending&&compounds.length)pending=' ';continue}
  cur+=c
 }
 if(q||depth!==0)return null;flush();if(pending&&pending!==' '||!compounds.length||compounds.length>24||combinators.length!==compounds.length-1)return null;
 let spec=0,parts=[];const ident=/^(?:[\w\u0080-\uffff-]|\\(?:[0-9a-f]{1,6}\s?|[^\n\r\f]))+/i;
 for(let raw of compounds){const p={tag:null,id:null,classes:[],attributes:[],pseudos:[]};let count=0;
  while(raw&&++count<=40){
   if(raw[0]==='#'||raw[0]==='.'){let m=ident.exec(raw.slice(1));if(!m)return null;const t=cssUnescape(m[0]);if(raw[0]==='#'){if(p.id&&p.id!==t)return null;p.id=t;spec+=1000000}else{p.classes.push(t);spec+=1000}raw=raw.slice(m[0].length+1);continue}
   if(raw[0]==='*'){if(p.tag!==null)return null;p.tag='*';raw=raw.slice(1);continue}
   if(raw[0]==='['){let m=/^\[\s*([\w:-]+)(?:\s*(\^=|\$=|\*=|~=|\|=|=)\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\]\s]+))\s*(i|s)?)?\s*\]/i.exec(raw);if(!m)return null;p.attributes.push({key:cssUnescape(m[1]).toLowerCase(),op:m[2]||null,v:cssUnescape(m[3]??m[4]??m[5]??''),ins:m[6]?.toLowerCase()==='i'});spec+=1000;raw=raw.slice(m[0].length);continue}
   if(raw[0]===':'){
    let m=/^:([\w-]+)/i.exec(raw);if(!m)return null;let name=m[1].toLowerCase(),len=m[0].length;
    if(raw[len]==='('){let a=balancedArgs(raw,len);if(!a)return null;let arg=a.arg.trim();len=a.end;
     if(['is','where','not'].includes(name)){let rows=splitTopLevel(arg,',');if(rows.length>16)return null;let ps=rows.map(x=>compileSelector(x.trim(),level+1,inHas));if(name==='not'&&ps.some(x=>!x))return null;ps=ps.filter(Boolean);if(!ps.length)return null;p.pseudos.push({name,ps});if(name!=='where')spec+=Math.max(...ps.map(x=>x.spec))}
     else if(name==='has'){if(inHas)return null;let rows=splitTopLevel(arg,',');if(rows.length>8)return null;let ps=[];for(let r of rows){r=r.trim();if(!r)return null;let rel=/^[>+~]/.test(r)?r[0]:' ';let sel=compileSelector(':scope '+r,level+1,true),bare=compileSelector(r.replace(/^[>+~]\s*/,''),level+1,true);if(!sel||!bare)return null;ps.push({rel,sel,spec:bare.spec})}p.pseudos.push({name,ps});spec+=Math.max(...ps.map(x=>x.spec))}
     else if(['nth-child','nth-last-child','nth-of-type','nth-last-of-type'].includes(name)){let m=/^(.*?)\s+of\s+(.+)$/i.exec(arg),ab=nthFormula(m?m[1]:arg),of=null;if(!ab||ab.some(n=>!Number.isFinite(n)||Math.abs(n)>1000000))return null;if(m){if(!['nth-child','nth-last-child'].includes(name))return null;let rows=splitTopLevel(m[2],',');if(rows.length>12)return null;of=rows.map(x=>compileSelector(x.trim(),level+1,inHas));if(!of.length||of.some(x=>!x))return null;spec+=Math.max(...of.map(x=>x.spec))}p.pseudos.push({name,ab,of});spec+=1000}
     else if(name==='lang'||name==='dir'){let v=cssUnescape(arg.replace(/^["']|["']$/g,'')).toLowerCase();if(!/^[a-z\d*-]+$/.test(v))return null;p.pseudos.push({name,v});spec+=1000}
     else return null;
    }else{if(!['root','scope','first-child','last-child','only-child','first-of-type','last-of-type','only-of-type','empty','disabled','enabled','checked','link','any-link','visited','hover','focus','focus-visible','focus-within','active','target','required','optional','read-only','read-write','placeholder-shown'].includes(name))return null;p.pseudos.push({name});spec+=1000}
    raw=raw.slice(len);continue
   }
   let m=ident.exec(raw);if(!m||p.tag!==null)return null;p.tag=cssUnescape(m[0]).toLowerCase();spec++;raw=raw.slice(m[0].length)
  }
  if(raw)return null;if(p.tag==='*')p.tag=null;parts.push(p)
 }return {parts,combinators,spec}
}
function siblingElements(n,parents){return (parents.get(n.id)?.children||[]).filter(c=>c.tag!=='#text')}
function selectorBudget(b){if(--b.left<0){b.exhausted=true;return false}return true}
function matchHas(n,queries,parents,b){let examined=0;
 for(const q of queries){let roots;
  if(q.rel==='+'||q.rel==='~'){let siblings=siblingElements(n,parents),i=siblings.indexOf(n);roots=i<0?[]:q.rel==='+'?siblings.slice(i+1,i+2):siblings.slice(i+1)}
  else roots=(n.children||[]).filter(c=>c.tag!=='#text');
  let stack=roots.slice().reverse();while(stack.length){if(++examined>128||!selectorBudget(b)){b.exhausted=true;return false}let x=stack.pop();if(matchInternal(x,q.sel,parents,n,b))return true;if(b.exhausted)return false;let kids=x.children||[];for(let i=kids.length-1;i>=0;i--)if(kids[i].tag!=='#text')stack.push(kids[i])}
 }return false}
function simple(n,p,parents,scope,b){
 if(!n||n.tag==='#text'||!selectorBudget(b)||p.tag&&p.tag!==n.tag||p.id&&n.attrs.id!==p.id||!p.classes.every(c=>(n.attrs.class||'').split(/\s+/).includes(c)))return false;
 for(const a of p.attributes){if(n.attrs[a.key]===undefined)return false;let v=n.attrs[a.key],w=a.v;if(a.ins){v=v.toLowerCase();w=w.toLowerCase()}if(a.op==='='&&v!==w||a.op==='^='&&(!w||!v.startsWith(w))||a.op==='$='&&(!w||!v.endsWith(w))||a.op==='*='&&(!w||!v.includes(w))||a.op==='~='&&(!w||!v.split(/\s+/).includes(w))||a.op==='|='&&v!==w&&!v.startsWith(w+'-'))return false}
 for(const x of p.pseudos){if(!selectorBudget(b))return false;let k=x.name;
  if(k==='root'&&n.tag!=='html'||k==='scope'&&n!==scope||k==='empty'&&n.children.some(c=>c.tag!=='#text'||c.text))return false;
  if(k==='disabled'&&n.attrs.disabled===undefined||k==='enabled'&&(!['button','input','select','textarea','option','fieldset'].includes(n.tag)||n.attrs.disabled!==undefined)||k==='checked'&&n.attrs.checked===undefined&&n.attrs.selected===undefined)return false;
  if(['hover','focus','focus-visible','focus-within','active','visited','target'].includes(k))return false;
  if((k==='link'||k==='any-link')&&(!['a','area'].includes(n.tag)||n.attrs.href===undefined))return false;
  if(k==='required'&&n.attrs.required===undefined||k==='optional'&&(!['input','select','textarea'].includes(n.tag)||n.attrs.required!==undefined))return false;
  if(k==='read-write'&&(!['input','textarea'].includes(n.tag)||n.attrs.readonly!==undefined||n.attrs.disabled!==undefined)&&n.attrs.contenteditable!=='true')return false;
  if(k==='read-only'&&((['input','textarea'].includes(n.tag)&&n.attrs.readonly===undefined&&n.attrs.disabled===undefined)||n.attrs.contenteditable==='true'))return false;
  if(k==='placeholder-shown'&&(!['input','textarea'].includes(n.tag)||!n.attrs.placeholder||n.attrs.value))return false;
  if(k==='lang'||k==='dir'){let a=n,v='';while(a){v=a.attrs[k]||'';if(v)break;a=parents.get(a.id);if(!selectorBudget(b))return false}if(k==='dir'&&!v)v='ltr';v=v.toLowerCase();if(k==='lang'?(x.v==='*'?!v:v!==x.v&&!v.startsWith(x.v+'-')):v!==x.v)return false}
  if(['is','where','not'].includes(k)){let hit=x.ps.some(s=>matchInternal(n,s,parents,scope,b));if(b.exhausted||k==='not'&&hit||k!=='not'&&!hit)return false}
  if(k==='has'&&!matchHas(n,x.ps,parents,b))return false;
  if(/^(?:first|last|only|nth)-/.test(k)&&/(?:child|of-type)$/.test(k)){let sib=siblingElements(n,parents);if(k.endsWith('of-type'))sib=sib.filter(y=>y.tag===n.tag);if(x.of)sib=sib.filter(y=>x.of.some(a=>matchInternal(y,a,parents,scope,b)));let i=sib.indexOf(n)+1;if(!i||b.exhausted)return false;
   if(k.startsWith('first-')&&i!==1||k.startsWith('last-')&&i!==sib.length||k.startsWith('only-')&&sib.length!==1)return false;
   if(k.startsWith('nth-')){if(k.includes('-last-'))i=sib.length-i+1;let [a,c]=x.ab;if(a===0?i!==c:(i-c)/a<0||!Number.isInteger((i-c)/a))return false}
  }
 }return !b.exhausted
}
function matchInternal(n,sel,parents,scope,b){
 function at(x,i){if(!simple(x,sel.parts[i],parents,scope,b))return false;if(i===0)return true;const mode=sel.combinators[i-1];
  if(mode==='>')return at(parents.get(x.id),i-1);
  if(mode==='+'||mode==='~'){let sib=siblingElements(x,parents),j=sib.indexOf(x)-1;for(;j>=0;j--){if(at(sib[j],i-1))return true;if(b.exhausted||mode==='+')break}return false}
  let a=parents.get(x.id);while(a){if(at(a,i-1))return true;if(b.exhausted)return false;a=parents.get(a.id)}return false
 }return !!sel?.parts?.length&&at(n,sel.parts.length-1)
}
function matches(n,sel,parents,scope=null){let b={left:768,exhausted:false};return matchInternal(n,sel,parents,scope,b)&&!b.exhausted}

function declarations(s){let d=[];for(const part of splitTopLevel(String(s||''),';')){let i=part.indexOf(':');if(i<0)continue;let key=part.slice(0,i).trim();if(!key.startsWith('--'))key=key.toLowerCase();let value=part.slice(i+1).trim();let important=/!important\s*$/i.test(value);value=value.replace(/!important\s*$/i,'').trim();if(value.length<=4096&&key.length<=128)d.push({key,value,important})}return d}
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
 let best=new Map();
 function newer(a,b){for(let i=0;i<a.length;i++){if(a[i]!==b[i])return a[i]>b[i]}return true}
 function keys(k){const m=/^(margin|padding)(?:-(inline|block)(?:-(start|end))?)?$/.exec(k);if(!m)return [k];const [_,base,axis,edge]=m;if(!axis)return ['top','right','bottom','left'].map(x=>base+'-'+x);const pair=axis==='inline'?['left','right']:['top','bottom'];return (edge?[pair[edge==='start'?0:1]]:pair).map(x=>base+'-'+x)}
 function apply(ds,sp,order,layer=null,inline=false){let j=0;for(const d of ds){const targets=keys(d.key);let lp=layer===null?(d.important?-1000000:1000000):(d.important?-layer:layer);let w=[+d.important,+inline,lp,sp,order,j++];targets.forEach((key,i)=>{const prev=best.get(key);if(!prev||newer(w,prev.w))best.set(key,{w,v:d.value,i,count:targets.length})})}}
 for(const r of rules)if(matches(n,r.sel,parents))apply(r.decl,r.sel.spec,r.order,r.layer??null);apply(declarations(n.attrs.style),0,0,null,true);
 const own=[...best].filter(([k])=>k.startsWith('--'));const rawVars=Object.assign(Object.create(null),s.vars);for(const [k,{v}] of own)rawVars[k]=v;
 for(const [k,{v}] of own){let expanded=resolveVars(v,rawVars);if(expanded===null||/^(initial|unset|revert|revert-layer)$/i.test(expanded))delete s.vars[k];else if(expanded!=='inherit')s.vars[k]=expanded}
 for(const [k,entry] of best){if(k.startsWith('--'))continue;let v=resolveVars(entry.v,s.vars);if(v===null)continue;if(entry.count>1){const a=splitTopLevel(v.trim(),' ').filter(Boolean);if(!a.length||a.length>entry.count)continue;v=entry.count===2?(a[entry.i]||a[0]):([a[0],a[1]||a[0],a[2]||a[0],a[3]||a[1]||a[0]][entry.i])}s.css[k]=v;let val=v.toLowerCase();if(k==='color'){let c=color(v);if(c!==null)s.fg=c}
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
 const state={layers:new Map()};const rules=styles.flatMap(css=>splitRules(css,1200,0,state)).map((r,i)=>({...r,order:i})),parents=new Map();visit(root,(n,p)=>{if(p)parents.set(n.id,p)});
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
 function node(n,depth){if(depth>128||!n||typeof n!=='object'||!Number.isInteger(n.id)||n.id<1||n.id>1000000||ids.has(n.id)||typeof n.tag!=='string'||!(/^(?:#[a-z]+|[a-z][a-z0-9:_-]*)$/.test(n.tag))||!Array.isArray(n.children)||++count>24000)throw Error('Invalid sandbox DOM');ids.add(n.id);let a=Object.create(null);for(const [k,v] of Object.entries(n.attrs||{})){if(/^[a-zA-Z0-9:_-]{1,64}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k)&&typeof v==='string')a[k]=v.slice(0,8192)}return {id:n.id,tag:n.tag,attrs:a,children:n.children.map(x=>node(x,depth+1)),...(n.tag==='#text'?{text:String(n.text||'').slice(0,262144)}:{}),...(Number.isInteger(n.scope)&&n.scope>=0&&n.scope<=1000000?{scope:n.scope,domParent:Number.isInteger(n.domParent)&&n.domParent>=0&&n.domParent<=1000000?n.domParent:0,domIndex:Number.isInteger(n.domIndex)&&n.domIndex>=0&&n.domIndex<=24000?n.domIndex:0,...(Number.isInteger(n.shadowHost)&&n.shadowHost>0&&n.shadowHost<=1000000?{shadowHost:n.shadowHost}:{}),...(Number.isInteger(n.assignedScope)&&n.assignedScope>0&&n.assignedScope<=1000000?{assignedScope:n.assignedScope}:{})}:{})}}
 return node(root,0)
}
module.exports={parseHTML,gather,flatten,validateTree,escape,content,visit,splitRules,cascade,compileSelector,matches,BLOCK,SKIP,VOID};
