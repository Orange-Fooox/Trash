'use strict';
const D=require('./dom.cjs'),{escape}=D;
const CH=8,LINE=19,MAX_RUNS=24000,MAX_Y=120000;
const px=(v,base,em=16,rem=16)=>{if(v===undefined||v===null)return null;v=String(v).trim().toLowerCase();if(v==='0')return 0;let m=/^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|rem|em|%|pt|vw)?$/.exec(v);if(!m)return null;let x=Number(m[1]);switch(m[2]){case'rem':x*=rem;break;case'em':x*=em;break;case'%':case'vw':x*=base/100;break;case'pt':x*=1.333;break}return Math.max(-20000,Math.min(20000,x))};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const groupTags=new Set(['#document','html','body','main','nav','section','article','header','footer','aside','div','ul','ol','li','p','pre','blockquote','table','thead','tbody','tr','td','th','form','fieldset','h1','h2','h3','h4','h5','h6','details','summary']);
const specials=new Set(['img','svg','input','button','select','textarea','hr','br']);
function boxSides(css,key,w,f,rem){let a=String(css[key]||'').trim().split(/\s+/).filter(Boolean);let vals=a.map(x=>px(x,w,f,rem)||0);let [t=0,r=t,b=t,l=r]=vals.length===3?[vals[0],vals[1],vals[2],vals[1]]:vals;return [px(css[key+'-top'],w,f,rem)??t,px(css[key+'-right'],w,f,rem)??r,px(css[key+'-bottom'],w,f,rem)??b,px(css[key+'-left'],w,f,rem)??l]}
function cssColor(v,fallback){v=String(v||'').toLowerCase().trim();if(v==='currentcolor')return fallback;if(v==='transparent')return -1;let m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);if(m)return parseInt(m[1].length===3?m[1].replace(/./g,c=>c+c):m[1],16);m=/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?\s*\)$/.exec(v);if(m)return m[4]!==undefined&&parseFloat(m[4])===0?-1:(clamp(+m[1],0,255)<<16)+(clamp(+m[2],0,255)<<8)+clamp(+m[3],0,255);return ({black:0,white:0xffffff,red:0xff0000,green:0x008000,blue:0x0000ff,gray:0x808080,grey:0x808080})[v]??fallback}
function borderBox(css,w,f,rem,fg){const keys=['top','right','bottom','left'],styles=['none','hidden','solid','dotted','dashed','double','groove','ridge','inset','outset'];let out=[],parts=(key,i)=>{let a=String(css[key]||'').match(/rgba?\([^)]*\)|[^\s]+/g)||[];return [a[0],a[1]??a[0],a[2]??a[0],a[3]??a[1]??a[0]][i]},find=(raw,fn)=>String(raw||'').match(/rgba?\([^)]*\)|[^\s]+/g)?.find(fn),len=v=>({thin:1,medium:3,thick:5})[v]??px(v,w,f,rem);for(let i=0;i<4;i++){let side=keys[i],raw=css['border-'+side]??css.border,style=css['border-'+side+'-style']??parts('border-style',i)??find(raw,x=>styles.includes(x))??'none',sw=css['border-'+side+'-width']??parts('border-width',i)??find(raw,x=>len(x)!==null),color=css['border-'+side+'-color']??parts('border-color',i)??find(raw,x=>!styles.includes(x)&&len(x)===null);out.push({width:['none','hidden'].includes(style)?0:Math.max(0,len(sw)??3),color:cssColor(color,fg),style})}return out}
function radiusBox(css,w,f,rem){let raw=String(css['border-radius']||'0').split('/')[0].trim().split(/\s+/),corners=[raw[0],raw[1]||raw[0],raw[2]||raw[0],raw[3]||raw[1]||raw[0]],keys=['top-left','top-right','bottom-right','bottom-left'];return corners.map((v,i)=>Math.max(0,px(css['border-'+keys[i]+'-radius']??v,w,f,rem)??0))}
function widthEstimate(text,f){let v=0;for(const c of text){const n=c.codePointAt(0);v+=c===' '?0.30:/[ilI.,:;!|']/u.test(c)?0.31:/[mwMW@%]/u.test(c)?0.83:n>=0x2e80?1:0.55}return Math.max(1,v*f)}
function stylesheetRules(styles,width=1200){let out=[];const state={layers:new Map()};for(const sheet of styles){const css=String(sheet).slice(0,900000).replace(/@charset\s+[^;]+;/gi,'').replace(/:root\b/g,'html');out.push(...D.splitRules(css,width,0,state));if(out.length>40000)break}return out.slice(0,40000).map((r,i)=>({...r,order:i}))}
function indexRules(rules){const idx=new Map();for(const r of rules){const p=r.sel.parts.at(-1),k=p.id?'#'+p.id:p.classes.length?'.'+p.classes[0]:p.tag||'*';if(!idx.has(k))idx.set(k,[]);idx.get(k).push(r)}return n=>{let keys=['*',n.tag];if(n.attrs.id)keys.push('#'+n.attrs.id);for(const c of String(n.attrs.class||'').split(/\s+/))if(c)keys.push('.'+c);return keys.flatMap(k=>idx.get(k)||[])}}
function gridTracks(template,avail,gap,f,rem){let split=s=>{let out=[],cur='',d=0;for(const c of String(s||'')){if(c==='(')d++;if(c===')')d--;if(/\s/.test(c)&&!d){if(cur.trim())out.push(cur.trim());cur=''}else cur+=c}if(cur.trim())out.push(cur.trim());return out};let tokens=[];for(let t of split(template)){let r=/^repeat\(\s*(\d+)\s*,([\s\S]+)\)$/i.exec(t);if(r){let n=clamp(+r[1],1,12),a=split(r[2]);for(let i=0;i<n&&tokens.length<12;i++)tokens.push(...a.slice(0,12-tokens.length))}else if(tokens.length<12)tokens.push(t)}if(!tokens.length)tokens=['1fr'];let space=Math.max(1,avail-gap*(tokens.length-1)),tracks=tokens.map(t=>{let r=/^minmax\((.*?),(.*)\)$/.exec(t);let min=r?Math.max(0,px(r[1].trim(),avail,f,rem)||0):0,v=r?r[2].trim():t;let fr=/^(\d*\.?\d+)fr$/.exec(v);if(fr)return {min,weight:Math.max(.001,+fr[1])};let x=px(v,avail,f,rem);if(x!==null)return {min:Math.max(min,x),weight:0};return {min,weight:1}});let fixed=tracks.reduce((a,b)=>a+b.min,0),weights=tracks.reduce((a,b)=>a+b.weight,0),left=Math.max(0,space-fixed);return tracks.map(t=>Math.max(24,t.min+(weights?left*t.weight/weights:0)))}
function layoutDocument(root,styles,title,engine,viewport,images={}){
 const W=clamp(Math.floor(viewport||800),300,2000),rules=stylesheetRules(styles,W),findRules=indexRules(rules),parents=new Map(),nodesById=new Map(),computed=new Map(),runs=[],backgroundRequests=new Map();let bodyBG=-1,rem=16;
 const collapsed=new Set();D.visit(root,(n,p)=>{nodesById.set(n.id,n);if(p)parents.set(n.id,p);if((n.tag==='button'||n.tag==='summary'||n.attrs.role==='button')&&n.attrs['aria-expanded']==='false'&&n.attrs['aria-controls']&&p?.children.some(x=>x.attrs.id===n.attrs['aria-controls']))collapsed.add(n.attrs['aria-controls'])});
 const def={fg:0x1a2730,bg:-1,scale:1,bold:false,italic:false,code:false,hidden:false,pre:false,align:'left',fontPx:16,css:{},block:false};
 function calculate(n,parent=def){if(n.tag==='#text'){computed.set(n.id,parent);return}const s=D.cascade(n,findRules(n),parents,parent);if(n.tag==='dialog'&&n.attrs.open===undefined||collapsed.has(n.attrs.id))s.hidden=true;
  let raw=s.css['font-size'],f=px(raw,parent.fontPx,parent.fontPx,rem);if(f!==null)s.fontPx=clamp(f,9,56);else if(/^h[1-6]$/.test(n.tag))s.fontPx=([30,24,20,18,16,15])[Number(n.tag[1])-1];else s.fontPx=parent.fontPx;
  if(n.tag==='html'&&raw)rem=s.fontPx;let line=s.css['line-height'];s.lineFactor=line==='normal'?1.42:line&&/^\d*\.?\d+$/.test(line)?Math.max(.1,+line):line?null:parent.lineFactor;s.linePx=s.lineFactor!=null?s.lineFactor*s.fontPx:px(line,s.fontPx,s.fontPx,rem)??parent.linePx??Math.ceil(s.fontPx*1.42);
  s.scale=s.fontPx>=25?2:1;s.block=groupTags.has(n.tag)||s.block;
  if(s.css.display==='inline'||s.css.display==='inline-block'||s.css.display==='contents')s.block=false;
  if(s.css.visibility==='hidden')s.hidden=true;
  if((n.tag==='body'||n.tag==='html')&&s.background>=0)bodyBG=s.background;computed.set(n.id,s);
  for(const c of n.children)calculate(c,s)
 }calculate(root);
 function hrefOf(n,link){return n.tag==='a'?(n.attrs.href||link):link}
 function inlineMarkup(n,link='',eid=0){
  const s=computed.get(n.id)||def;if(s.hidden||D.SKIP.has(n.tag))return '';
  if(n.tag==='br')return '<br>';if(atomicInline(n)){let h=hrefOf(n,link),m='<x sty="0" scale="1" fg="'+s.fg+'" bg="'+s.bg+'" node="'+n.id+'"> \ue001 </x>';return h?'<a href="'+escape(h)+'">'+m+'</a>':m}if(inlineRaster(n)){let h=hrefOf(n,link),m='<x sty="0" scale="1" fg="'+s.fg+'" bg="'+s.bg+'" node="'+n.id+'"> \ue000 </x>';return h?'<a href="'+escape(h)+'">'+m+'</a>':m}if(n.tag==='#text'){let t=n.text||'';if(!t)return '';const sty=+s.bold+2*+s.italic+4*+s.code;let m='<x sty="'+sty+'" scale="'+s.scale+'" fg="'+s.fg+'" bg="'+s.bg+'" node="'+eid+'">'+escape(t)+'</x>';return link?'<a href="'+escape(link)+'">'+m+'</a>':m}
  let h=hrefOf(n,link);return n.children.map(c=>inlineMarkup(c,h,n.id)).join('')
 }
 function simpleInline(n){const s=computed.get(n.id)||def;if(s.hidden||D.SKIP.has(n.tag))return true;if(n.tag==='#text')return true;if(n.tag==='br'||inlineRaster(n)||atomicInline(n))return true;if(n.tag==='picture')return !s.block&&n.children.every(simpleInline);if(s.block||specials.has(n.tag)||s.css.position==='absolute')return false;return n.children.every(simpleInline)}
 function styleOf(node){return computed.get(node)||def}
 function backgroundInfo(css){let raw=String(css['background-image']||css.background||'');let m=/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/i.exec(raw);return (m?.[1]??m?.[2]??m?.[3]??'').trim()}
 function add(v){if(runs.length<MAX_RUNS&&Number.isFinite(v.px)&&Number.isFinite(v.py)&&v.py<MAX_Y)runs.push(v)}
function controlType(n){return ['input','button','select','textarea'].includes(n.tag)}
function iconFor(n){if(n.tag!=='button')return null;let found=null;D.visit(n,c=>{if(found||c===n)return;let z=styleOf(c.id),a=images[c.id];if(!z.hidden&&a&&['img','svg'].includes(c.tag)){let aw=px(z.css?.width,W,z.fontPx,rem)??(+c.attrs.width||a.width||16),ah=px(z.css?.height,W,z.fontPx,rem)??(+c.attrs.height||a.height||16);if(aw>0&&ah>0&&aw<=64&&ah<=64)found={iconNode:c.id,iconWidth:Math.round(aw),iconHeight:Math.round(ah)}}});return found}
function atomicInline(n){let z=styleOf(n.id),css=z.css||{};if(z.hidden||['absolute','fixed'].includes(css.position)||['block','flex','grid','table','list-item'].includes(css.display)||n.tag==='#text'||D.SKIP.has(n.tag)||['img','svg','br','hr'].includes(n.tag))return false;return controlType(n)||['inline-block','inline-flex','inline-grid'].includes(css.display)}
function atomicWidth(n,w){let z=styleOf(n.id),c=z.css||{},f=z.fontPx||16,pa=boxSides(c,'padding',w,f,rem),b=borderBox(c,w,f,rem,z.fg),extra=pa[1]+pa[3]+b[1].width+b[3].width,m=boxSides(c,'margin',w,f,rem),ex=px(c.width,w,f,rem),mn=px(c['min-width'],w,f,rem),mx=px(c['max-width'],w,f,rem),asOuter=v=>v===null?null:Math.max(extra,v+(c['box-sizing']==='border-box'?0:extra));let t=n.attrs.type||'',icon=iconFor(n),label=n.attrs.value||D.content(n).trim()||n.attrs['aria-label']||n.attrs.title||'⋯',wanted=controlType(n)?(['checkbox','radio'].includes(t)?20:n.tag==='button'||['submit','button','reset'].includes(t)?Math.max(28,widthEstimate(label,f)+(icon?icon.iconWidth+4:0)+Math.max(18,extra)):n.tag==='select'?Math.min(180,w):Math.min(240,w)):Math.max(20,widthEstimate(D.content(n).trim().slice(0,120),f)+extra);let size=ex===null?wanted:asOuter(ex);if(mx!==null)size=Math.min(size,asOuter(mx));if(mn!==null)size=Math.max(size,asOuter(mn));return {outer:Math.max(1,Math.min(size,w)),total:Math.max(1,Math.min(size,w))+m[1]+m[3]}}
function inlineRaster(n,w=W){const z=computed.get(n.id)||def,css=z.css||{},a=images[n.id];if(!a||!['img','svg'].includes(n.tag)||z.hidden||z.block||['absolute','fixed'].includes(css.position)||css.display==='block')return null;let ww=px(css.width,w,z.fontPx,rem)??(Number(n.attrs.width)||0),hh=px(css.height,w,z.fontPx,rem)??(Number(n.attrs.height)||0);let ratio=a.width>0&&a.height>0?a.height/a.width:1;if(!ww&&hh)ww=hh/ratio;if(!ww)ww=a.width||24;if(!hh)hh=ww*ratio;if(ww<=0||hh<=0||ww>96||hh>96)return null;return {width:Math.round(ww),height:Math.round(hh)}}
function mixedText(markup,x,y,w,s,depth=0){const draw=engine(markup,512),row=[];let pos=0,top=y,h=LINE,lr=null;
 function flush(){if(!row.length)return;const a=s.align==='center'?Math.max(0,(w-pos)/2):['right','end'].includes(s.align)?Math.max(0,w-pos):0;for(const r of row){if(r.atom){for(const q of r.atom)add({...q,px:Math.round(x+a+r.px+q.px),py:Math.round(top+(h-r.height)/2+q.py)})}else add({...r,px:Math.round(x+a+r.px),py:Math.round(top+(h-(r.height||r.hh||LINE))/2)})};row.length=0;top+=h;pos=0;h=LINE;lr=null}
 for(const r of draw.runs){let z=styleOf(r.node),f=z.fontPx||s.fontPx||16,n=nodesById.get(r.node),a=r.text==='\ue000'&&n?inlineRaster(n,w):null;if(lr&&r.y!==lr.y)flush();let atom=null,aw=null,ah=0;if(depth<100&&r.text==='\ue001'&&n&&atomicInline(n)){aw=atomicWidth(n,w);let at=runs.length;ah=box(n,0,0,w,{x:0,y:0,w,h:500,definiteH:false,node:n.id},r.href,depth+1,aw.outer);atom=runs.splice(at);}
   let gap=lr?Math.max(0,r.x-lr.x-lr.text.length*lr.scale)*f*.30:0,ww=atom?aw.total:a?a.width:widthEstimate(r.text,f),hh=atom?ah:a?a.height:(z.linePx||Math.ceil(f*1.42));
   if(row.length&&pos+gap+ww>w){flush();gap=0}
   pos+=gap;row.push(atom?{atom,px:pos,width:ww,height:hh}:a?{kind:'image',px:pos,width:ww,height:hh,node:r.node,href:r.href,text:n.attrs.alt||''}:{...r,kind:'text',px:pos,fontPx:f,ww,hh,family:z.css?.['font-family']||s.css?.['font-family']||''});pos+=ww;h=Math.max(h,hh);lr=r;
 }flush();return top-y
}
 function textFlow(nodes,x,y,w,s,link,eid,depth=0){
  let markup=nodes.map(n=>inlineMarkup(n,link,eid)).join('');if(!markup||!markup.replace(/<[^>]+>/g,'').trim())return 0;if(/[\ue000\ue001]/.test(markup))return mixedText(markup,x,y,w,s,depth);
  // The Trash compiler's WASM renderer performs wrapping and text segmentation.
  let draw=engine(markup,clamp(Math.floor(w/CH),16,512));let rows=new Map();for(const r of draw.runs){if(!rows.has(r.y))rows.set(r.y,[]);rows.get(r.y).push(r)}
  let top=y;for(const arr of rows.values()){
   let pos=0,lastX=0,lastWidth=0,maxH=LINE,staged=[];
   for(const r of arr){let z=styleOf(r.node),f=z.fontPx||s.fontPx||16;let gap=Math.max(0,r.x-lastX-lastWidth)*(f*0.30);pos+=gap;let ww=widthEstimate(r.text,f);staged.push({...r,kind:'text',px:pos,fontPx:f,py:top,ww,hh:f*1.35,family:z.css?.['font-family']||s.css?.['font-family']||''});pos+=ww;lastX=r.x;lastWidth=r.text.length*r.scale;maxH=Math.max(maxH,z.linePx||Math.ceil(f*1.42))}
   let align=s.align==='center'?Math.max(0,(w-pos)/2):s.align==='right'||s.align==='end'?Math.max(0,w-pos):0;
   for(const r of staged)add({...r,px:Math.round(x+align+r.px),py:Math.round(r.py)});
   top+=maxH
  }
  return Math.max(0,top-y)
 }
 function box(n,x,y,w,ctx,link='',depth=0,inlineOuter=null){
  if(depth>100||runs.length>=MAX_RUNS||y>MAX_Y)return 0;
  const s=styleOf(n.id),css=s.css||{},tag=n.tag;if(s.hidden||D.SKIP.has(tag))return 0;
  if(tag==='#text')return textFlow([n],x,y,w,s,link,ctx.node||0,depth);
  link=hrefOf(n,link);const paintIndex=runs.length;
  let f=s.fontPx||16,mar=boxSides(css,'margin',w,f,rem),pad=boxSides(css,'padding',w,f,rem).map(v=>Math.max(0,v)),edges=borderBox(css,w,f,rem,s.fg),bd=edges.map(e=>e.width),horizontal=pad[1]+pad[3]+bd[1]+bd[3],vertical=pad[0]+pad[2]+bd[0]+bd[2],borderSized=css['box-sizing']==='border-box';
  if(css.margin===undefined&&css['margin-top']===undefined&&/^(p|h[1-6])$/.test(tag))mar[0]=Math.round(f*.4);
  if(css.margin===undefined&&css['margin-bottom']===undefined&&/^(p|h[1-6])$/.test(tag))mar[2]=Math.round(f*.4);
  let explicit=px(css.width,w,f,rem),maxw=px(css['max-width'],w,f,rem),minw=px(css['min-width'],w,f,rem);const widthOuter=v=>v===null?null:Math.max(horizontal,v+(borderSized?0:horizontal));let boxW=Math.max(horizontal,explicit===null?w-mar[1]-mar[3]:widthOuter(explicit));if(maxw!==null)boxW=Math.min(boxW,widthOuter(maxw));if(minw!==null)boxW=Math.max(boxW,widthOuter(minw));boxW=clamp(inlineOuter??boxW,1,20000);
  let autoCenter=(css.margin||'').includes('auto')||css['margin-left']==='auto'&&css['margin-right']==='auto';
  if(inlineOuter===null&&autoCenter&&boxW<w)x+=(w-boxW)/2;else x+=mar[3];
  y+=mar[0];const hLength=v=>String(v||'').endsWith('%')&&!ctx.definiteH?null:px(v,ctx.h||500,f,rem),hContent=v=>v===null?null:Math.max(0,v-(borderSized?vertical:0)),givenH=hContent(hLength(css.height));const innerX=x+pad[3]+bd[3],innerY=y+pad[0]+bd[0],innerW=Math.max(1,boxW-horizontal);
  if(tag==='img'||tag==='svg'){
   let a=images[n.id],ww=px(css.width,w,f,rem)??(Number(n.attrs.width)||0),hh=px(css.height,w,f,rem)??(Number(n.attrs.height)||0);
   let ratio=a?.width>0&&a?.height>0?a.height/a.width:.65;if(!ww&&hh)ww=Math.round(hh/ratio);if(!ww)ww=Math.min(innerW,a?.width||300);if(!hh)hh=Math.max(1,Math.round(ww*ratio));
   if(a){if(ww>innerW){hh=Math.round(hh*innerW/ww);ww=innerW}let xx=innerX+(s.align==='center'?Math.max(0,(innerW-ww)/2):0);
    add({kind:'image',px:Math.round(xx),py:Math.round(innerY),width:Math.round(ww),height:Math.round(hh),node:n.id,href:link,text:n.attrs.alt||''});return mar[0]+vertical+hh+mar[2]}
   const alt=n.attrs.alt||'';if(alt)add({kind:'text',px:innerX,py:innerY,text:alt,fontPx:f,style:0,fg:s.fg,bg:s.bg,href:link,node:n.id,ww:widthEstimate(alt,f),hh:f*1.4});return alt?LINE+mar[0]+mar[2]:0
  }
  if(tag==='br')return LINE;if(tag==='hr'){add({kind:'rule',px:innerX,py:innerY,width:innerW,height:1,node:n.id});return 10}
  if(['input','button','select','textarea'].includes(tag)){
   const type=n.attrs.type||'',button=tag==='button'||['submit','button','reset'].includes(type),select=tag==='select',value=button?(n.attrs.value||D.content(n).trim()||n.attrs['aria-label']||n.attrs.title||'⋯'):(n.attrs.value||''),placeholder=n.attrs.placeholder||'';
   const options=select?n.children.filter(c=>c.tag==='option').map(c=>({value:c.attrs.value||D.content(c).trim(),label:D.content(c).trim()})).slice(0,300):[];
   const icon=iconFor(n),wa=atomicWidth(n,w),ww=Math.max(1,Math.min(inlineOuter??(explicit!==null?boxW:wa.outer),w)),minH=hContent(hLength(css['min-height']))??0,defaultH=['checkbox','radio'].includes(type)?20:tag==='textarea'?76:Math.max(26,s.linePx||LINE),hh=Math.max(1,vertical+Math.max(minH,givenH??defaultH));
   let owner=parents.get(n.id);while(owner&&owner.tag!=='form')owner=parents.get(owner.id);let attrForm=n.attrs.form&&[...nodesById.values()].find(x=>x.tag==='form'&&x.attrs.id===n.attrs.form);const formId=n.attrs.form!==undefined?(attrForm?.id||0):(owner?.id||0);add({kind:button?'button':select?'select':tag==='textarea'?'textarea':'input',px:x,py:y,width:ww,height:hh,node:n.id,href:link,text:value,placeholder,options,disabled:n.attrs.disabled!==undefined,inputType:type,formId,checked:n.attrs.checked!==undefined,name:n.attrs.name||'',fg:s.fg,bg:s.bg,fontPx:f,style:0,...(icon||{})});
   return mar[0]+hh+mar[2]
  }
  const scope=(['relative','absolute','fixed'].includes(css.position)||tag==='html'||tag==='body')?{x:innerX,y:innerY,w:innerW,h:givenH??ctx.h??500,definiteH:givenH!==null||tag==='html'&&ctx.definiteH===true,node:n.id}:ctx;
  let cy=innerY,flow=[],children=n.children.filter(c=>!(styleOf(c.id).hidden||D.SKIP.has(c.tag)));if(tag==='details'&&n.attrs.open===undefined)children=children.filter(c=>c.tag==='summary');
  function flush(){if(flow.length){cy+=textFlow(flow,innerX,cy,innerW,s,link,n.id,depth);flow=[]}}
  let dynamic=css.display==='flex'&&css['flex-direction']!=='column'||css.display==='grid';
  let flexKids=children.filter(c=>c.tag!=='#text'&&styleOf(c.id).css?.position!=='absolute');
function tableRows(n){let rows=[];function gather(t){for(const c of t.children){if(styleOf(c.id).hidden)continue;if(c.tag==='tr')rows.push(c);else if(['thead','tbody','tfoot'].includes(c.tag))gather(c)}}gather(n);return rows}
const tableList=tag==='table'?tableRows(n):[];
if(tableList.length){let rowCells=tableList.map(r=>r.children.filter(c=>['td','th'].includes(c.tag)&&!styleOf(c.id).hidden)),span=c=>clamp(parseInt(c.attrs.colspan||'1',10)||1,1,32),count=Math.min(32,Math.max(1,...rowCells.map(a=>a.reduce((n,c)=>n+span(c),0))));const spacing=String(css['border-collapse']||'')==='collapse'?0:px(String(css['border-spacing']||'2px').split(/\s+/)[0],innerW,f,rem)??2,available=Math.max(1,innerW-(count-1)*spacing),sizes=Array(count).fill(32),fixed=Array(count).fill(false);
for(const cells of rowCells){let col=0;for(const c of cells){const sp=span(c);if(col>=count)break;let z=styleOf(c.id),cw=px(z.css?.width,innerW,z.fontPx,rem)??px(c.attrs.width,innerW,z.fontPx,rem),want=Math.min(360,Math.max(32,widthEstimate(D.content(c).trim().slice(0,130),z.fontPx||f)+16));if(sp===1&&cw!==null){sizes[col]=Math.max(sizes[col],cw);fixed[col]=true}else{for(let j=0;j<sp&&col+j<count;j++)if(!fixed[col+j])sizes[col+j]=Math.max(sizes[col+j],want/sp)}col+=sp}}
let sum=sizes.reduce((a,b)=>a+b,0),extras=available-sum,free=sizes.map((v,i)=>fixed[i]?0:1).reduce((a,b)=>a+b,0);if(extras>=0&&free)sizes.forEach((v,i)=>{if(!fixed[i])sizes[i]+=extras/free});else if(extras<0)sizes=sizes.map(v=>Math.max(24,v*available/sum));for(const caption of children.filter(c=>c.tag==='caption'))cy+=box(caption,innerX,cy,innerW,scope,link,depth+1);for(let i=0;i<rowCells.length;i++){let x=innerX,col=0,maxh=0;for(const c of rowCells[i]){if(col>=count)break;let sp=Math.min(span(c),count-col),cw=sizes.slice(col,col+sp).reduce((a,b)=>a+b,0)+(sp-1)*spacing;maxh=Math.max(maxh,box(c,Math.round(x),cy,cw,scope,link,depth+1));col+=sp;x+=cw+spacing}cy+=maxh+spacing}}
else if(dynamic&&flexKids.length>1){
    if(css.display==='flex'){
      const gap=px(css.gap,innerW,f,rem)??(px(css['column-gap'],innerW,f,rem)??4);
      function natural(c,depth=0){const z=styleOf(c.id),cc=z.css||{},zz=z.fontPx||f;
        const specified=px(cc['flex-basis'],innerW,zz,rem)??px(cc.width,innerW,zz,rem)??(c.tag==='img'||c.tag==='svg'?Number(c.attrs.width)||images[c.id]?.width:null);
        if(specified!==null&&specified!==undefined)return clamp(specified,24,innerW);
        const pad=boxSides(cc,'padding',innerW,zz,rem);let text=D.content(c).trim().slice(0,160);
        if(depth<3&&cc.display==='flex'&&cc['flex-direction']!=='column'){let kids=c.children.filter(x=>x.tag!=='#text'&&!styleOf(x.id).hidden&&!D.SKIP.has(x.tag));return clamp(kids.reduce((a,x)=>a+natural(x,depth+1)+gap,0),30,innerW)}
        if(depth<2&&c.children.length>1&&text.length>80)return Math.min(innerW,Math.max(180,Math.round(widthEstimate(text,zz)*.45)));
        return clamp(Math.max(c.tag==='button'?70:52,widthEstimate(text,zz)+pad[1]+pad[3]+18),24,innerW)
      }
      let widths=flexKids.map(c=>natural(c)),grow=flexKids.map(c=>{const q=styleOf(c.id).css||{};let n=parseFloat(q['flex-grow']??q.flex);return Number.isFinite(n)&&n>0?n:0});
      let avail=Math.max(1,innerW-(flexKids.length-1)*gap),sum=widths.reduce((a,b)=>a+b,0),g=grow.reduce((a,b)=>a+b,0);
      if(sum>avail){if(css['flex-wrap']!=='wrap'){widths=widths.map(n=>Math.max(28,n*avail/sum))}}
      else if(g>0){widths=widths.map((n,i)=>n+(avail-sum)*grow[i]/g)}
      let real=widths.reduce((a,b)=>a+b,0)+(widths.length-1)*gap,extra=Math.max(0,innerW-real),jg=css['justify-content'],space=gap,xx=innerX;
      if(jg==='center')xx+=extra/2;else if(jg==='end'||jg==='flex-end')xx+=extra;else if(jg==='space-between'&&widths.length>1)space+=extra/(widths.length-1);else if(jg==='space-around'){space+=extra/widths.length;xx+=extra/widths.length/2}
      let hh=0;for(let i=0;i<flexKids.length;i++){if(css['flex-wrap']==='wrap'&&i>0&&xx+widths[i]>innerX+innerW){cy+=hh+gap;xx=innerX;hh=0}hh=Math.max(hh,box(flexKids[i],Math.round(xx),cy,Math.max(28,widths[i]),scope,link,depth+1));xx+=widths[i]+space}cy+=hh
    }else{
let gap=px(css['column-gap']??css.gap,innerW,f,rem)??8,rowGap=px(css['row-gap']??css.gap,innerW,f,rem)??gap,tracks=gridTracks(css['grid-template-columns'],innerW,gap,f,rem),k=tracks.length,col=0,h=0;
for(const c of flexKids){const spec=String(styleOf(c.id).css?.['grid-column']||''),m=/(?:^|\/)\s*span\s+(\d+)/i.exec(spec),pos=/^(\d+)\s*(?:\/|$)/.exec(spec),end=/^\d+\s*\/\s*(\d+)$/.exec(spec);let start=pos?clamp(+pos[1]-1,0,k-1):col,span=m?clamp(+m[1],1,k):end&&pos?clamp(+end[1]- +pos[1],1,k):1;if(start<col||start+span>k){cy+=h+rowGap;col=0;h=0;start=pos?clamp(+pos[1]-1,0,k-1):0}span=Math.min(span,k-start);let xx=innerX+tracks.slice(0,start).reduce((a,b)=>a+b,0)+start*gap,cw=tracks.slice(start,start+span).reduce((a,b)=>a+b,0)+(span-1)*gap;h=Math.max(h,box(c,Math.round(xx),cy,cw,scope,link,depth+1));col=start+span;}cy+=h
    }
  } else for(const c of children){
    const z=styleOf(c.id),cc=z.css||{};
    if(cc.position==='absolute'||cc.position==='fixed'){flush();let cw=px(cc.width,scope.w,z.fontPx,rem)??Math.min(scope.w,200),left=px(cc.left,scope.w,z.fontPx,rem),right=px(cc.right,scope.w,z.fontPx,rem),top=px(cc.top,scope.h,z.fontPx,rem),bottom=px(cc.bottom,scope.h,z.fontPx,rem);
     let xx=scope.x+(left??(right!==null?scope.w-right-cw:0)),yy=scope.y+(top??(bottom!==null?scope.h-bottom-(px(cc.height,scope.h,z.fontPx,rem)||40):0));
     box(c,xx,yy,Math.max(40,cw),scope,link,depth+1);continue}
    if(simpleInline(c)){flow.push(c);continue}
    flush();cy+=box(c,innerX,cy,innerW,scope,link,depth+1)
  }
  flush();
  const bodyH=Math.max(hContent(hLength(css['min-height']))??0,Math.min(hContent(hLength(css['max-height']))??Infinity,givenH??(cy-innerY)));const hh=Math.max(0,vertical+bodyH),radius=radiusBox(css,boxW,f,rem);if(s.background>=0&&hh>0&&!['#document','html','body'].includes(tag)&&runs.length<MAX_RUNS)runs.splice(paintIndex,0,{kind:'rect',px:Math.round(x),py:Math.round(y),width:Math.round(boxW),height:Math.round(hh),fill:s.background,radius,node:n.id});const bg=backgroundInfo(css);if(bg&&hh>0&&boxW>0&&boxW*hh<=16000000&&bg.length<2000000){let key='bg:'+bg;if(images[key]){let at=paintIndex+(s.background>=0&&!['#document','html','body'].includes(tag)?1:0);runs.splice(at,0,{kind:'background-image',assetKey:key,node:n.id,px:Math.round(x),py:Math.round(y),width:Math.round(boxW),height:Math.round(hh),bgSize:css['background-size']||'auto',bgPosition:css['background-position']||'0% 0%',bgRepeat:css['background-repeat']||'repeat'})}else if(backgroundRequests.size<16)backgroundRequests.set(key,bg)}
  if(bd.some(v=>v>0)&&hh>0&&!['#document','html','body'].includes(tag)&&runs.length<MAX_RUNS){let j=paintIndex;while(j<runs.length&&runs[j].node===n.id&&['rect','background-image'].includes(runs[j].kind))j++;runs.splice(j,0,{kind:'border',node:n.id,px:Math.round(x),py:Math.round(y),width:Math.round(boxW),height:Math.round(hh),radius,widths:bd,colors:edges.map(e=>e.color),styles:edges.map(e=>e.style)})}return Math.max(0,mar[0]+vertical+bodyH+mar[2])
 }
 let h=box(root,20,16,W-40,{x:20,y:16,w:W-40,h:700,definiteH:true,node:root.id});
 return {title,heightPx:Math.min(MAX_Y,Math.max(250,h+40,...runs.map(r=>r.py+(r.height||r.hh||LINE)+30))),runs,backgroundRequests:[...backgroundRequests].map(([key,url])=>({key,url})),background:bodyBG,ruleCount:rules.length,truncated:runs.length>=MAX_RUNS}
}
module.exports={layoutDocument,px,stylesheetRules};
