'use strict';
const D=require('./dom.cjs'),{escape}=D;
const CH=8,LINE=19,MAX_RUNS=24000,MAX_Y=120000;
const px=(v,base,em=16,rem=16)=>{if(v===undefined||v===null)return null;v=String(v).trim().toLowerCase();if(v==='0')return 0;let m=/^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|rem|em|%|pt|vw)?$/.exec(v);if(!m)return null;let x=Number(m[1]);switch(m[2]){case'rem':x*=rem;break;case'em':x*=em;break;case'%':case'vw':x*=base/100;break;case'pt':x*=1.333;break}return Math.max(-20000,Math.min(20000,x))};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const groupTags=new Set(['#document','html','body','main','nav','section','article','header','footer','aside','div','ul','ol','li','p','pre','blockquote','table','thead','tbody','tr','td','th','form','fieldset','h1','h2','h3','h4','h5','h6','details','summary']);
const specials=new Set(['img','svg','input','button','select','textarea','hr','br']);
function boxSides(css,key,w,f,rem){let a=String(css[key]||'').trim().split(/\s+/).filter(Boolean);let vals=a.map(x=>px(x,w,f,rem)||0);let [t=0,r=t,b=t,l=r]=vals.length===3?[vals[0],vals[1],vals[2],vals[1]]:vals;return [px(css[key+'-top'],w,f,rem)??t,px(css[key+'-right'],w,f,rem)??r,px(css[key+'-bottom'],w,f,rem)??b,px(css[key+'-left'],w,f,rem)??l]}
function widthEstimate(text,f){let v=0;for(const c of text){const n=c.codePointAt(0);v+=c===' '?0.30:/[ilI.,:;!|']/u.test(c)?0.31:/[mwMW@%]/u.test(c)?0.83:n>=0x2e80?1:0.55}return Math.max(1,v*f)}
function stylesheetRules(styles,width=1200){let out=[];for(const sheet of styles){const css=String(sheet).slice(0,900000).replace(/@charset\s+[^;]+;/gi,'').replace(/:root\b/g,'html');out.push(...D.splitRules(css,width));if(out.length>40000)break}return out.slice(0,40000).map((r,i)=>({...r,order:i}))}
function indexRules(rules){const idx=new Map();for(const r of rules){const p=r.sel.parts.at(-1),k=p.id?'#'+p.id:p.classes.length?'.'+p.classes[0]:p.tag||'*';if(!idx.has(k))idx.set(k,[]);idx.get(k).push(r)}return n=>{let keys=['*',n.tag];if(n.attrs.id)keys.push('#'+n.attrs.id);for(const c of String(n.attrs.class||'').split(/\s+/))if(c)keys.push('.'+c);return keys.flatMap(k=>idx.get(k)||[])}}
function layoutDocument(root,styles,title,engine,viewport,images={}){
 const W=clamp(Math.floor(viewport||800),300,2000),rules=stylesheetRules(styles,W),findRules=indexRules(rules),parents=new Map(),computed=new Map(),runs=[];let bodyBG=-1,rem=16;
 const collapsed=new Set();D.visit(root,(n,p)=>{if(p)parents.set(n.id,p);if((n.tag==='button'||n.tag==='summary'||n.attrs.role==='button')&&n.attrs['aria-expanded']==='false'&&n.attrs['aria-controls']&&p?.children.some(x=>x.attrs.id===n.attrs['aria-controls']))collapsed.add(n.attrs['aria-controls'])});
 const def={fg:0x1a2730,bg:-1,scale:1,bold:false,italic:false,code:false,hidden:false,pre:false,align:'left',fontPx:16,css:{},block:false};
 function calculate(n,parent=def){if(n.tag==='#text'){computed.set(n.id,parent);return}const s=D.cascade(n,findRules(n),parents,parent);if(n.tag==='dialog'&&n.attrs.open===undefined||collapsed.has(n.attrs.id))s.hidden=true;
  let raw=s.css['font-size'],f=px(raw,parent.fontPx,parent.fontPx,rem);if(f!==null)s.fontPx=clamp(f,9,56);else if(/^h[1-6]$/.test(n.tag))s.fontPx=([30,24,20,18,16,15])[Number(n.tag[1])-1];else s.fontPx=parent.fontPx;
  if(n.tag==='html'&&raw)rem=s.fontPx;
  s.scale=s.fontPx>=25?2:1;s.block=groupTags.has(n.tag)||s.block;
  if(s.css.display==='inline'||s.css.display==='inline-block'||s.css.display==='contents')s.block=false;
  if(s.css.visibility==='hidden')s.hidden=true;
  if((n.tag==='body'||n.tag==='html')&&s.background>=0)bodyBG=s.background;computed.set(n.id,s);
  for(const c of n.children)calculate(c,s)
 }calculate(root);
 function hrefOf(n,link){return n.tag==='a'?(n.attrs.href||link):link}
 function inlineMarkup(n,link='',eid=0){
  const s=computed.get(n.id)||def;if(s.hidden||D.SKIP.has(n.tag))return '';
  if(n.tag==='#text'){let t=n.text||'';if(!t)return '';const sty=+s.bold+2*+s.italic+4*+s.code;let m='<x sty="'+sty+'" scale="'+s.scale+'" fg="'+s.fg+'" bg="'+s.bg+'" node="'+eid+'">'+escape(t)+'</x>';return link?'<a href="'+escape(link)+'">'+m+'</a>':m}
  let h=hrefOf(n,link);return n.children.map(c=>inlineMarkup(c,h,n.id)).join('')
 }
 function simpleInline(n){const s=computed.get(n.id)||def;if(s.hidden||D.SKIP.has(n.tag))return true;if(n.tag==='#text')return true;if(n.tag==='picture')return false;if(s.block||specials.has(n.tag)||s.css.position==='absolute')return false;return n.children.every(simpleInline)}
 function styleOf(node){return computed.get(node)||def}
 function add(v){if(runs.length<MAX_RUNS&&Number.isFinite(v.px)&&Number.isFinite(v.py)&&v.py<MAX_Y)runs.push(v)}
 function textFlow(nodes,x,y,w,s,link,eid){
  let markup=nodes.map(n=>inlineMarkup(n,link,eid)).join('');if(!markup||!markup.replace(/<[^>]+>/g,'').trim())return 0;
  // The Trash compiler's WASM renderer performs wrapping and text segmentation.
  let draw=engine(markup,clamp(Math.floor(w/CH),16,512));let rows=new Map();for(const r of draw.runs){if(!rows.has(r.y))rows.set(r.y,[]);rows.get(r.y).push(r)}
  let top=y;for(const arr of rows.values()){
   let pos=0,lastX=0,lastWidth=0,maxH=LINE,staged=[];
   for(const r of arr){let z=styleOf(r.node),f=z.fontPx||s.fontPx||16;let gap=Math.max(0,r.x-lastX-lastWidth)*(f*0.30);pos+=gap;let ww=widthEstimate(r.text,f);staged.push({...r,kind:'text',px:pos,fontPx:f,py:top,ww,hh:f*1.35,family:z.css?.['font-family']||s.css?.['font-family']||''});pos+=ww;lastX=r.x;lastWidth=r.text.length*r.scale;maxH=Math.max(maxH,Math.ceil(f*1.42))}
   let align=s.align==='center'?Math.max(0,(w-pos)/2):s.align==='right'||s.align==='end'?Math.max(0,w-pos):0;
   for(const r of staged)add({...r,px:Math.round(x+align+r.px),py:Math.round(r.py)});
   top+=maxH
  }
  return Math.max(0,top-y)
 }
 function box(n,x,y,w,ctx,link='',depth=0){
  if(depth>100||runs.length>=MAX_RUNS||y>MAX_Y)return 0;
  const s=styleOf(n.id),css=s.css||{},tag=n.tag;if(s.hidden||D.SKIP.has(tag))return 0;
  if(tag==='#text')return textFlow([n],x,y,w,s,link,ctx.node||0);
  link=hrefOf(n,link);const paintIndex=runs.length;
  let f=s.fontPx||16,mar=boxSides(css,'margin',w,f,rem),pad=boxSides(css,'padding',w,f,rem);
  if(css.margin===undefined&&css['margin-top']===undefined&&/^(p|h[1-6])$/.test(tag))mar[0]=Math.round(f*.4);
  if(css.margin===undefined&&css['margin-bottom']===undefined&&/^(p|h[1-6])$/.test(tag))mar[2]=Math.round(f*.4);
  let explicit=px(css.width,w,f,rem),maxw=px(css['max-width'],w,f,rem);
  let boxW=clamp(explicit??(w-mar[1]-mar[3]),30,w+Math.max(0,mar[1]+mar[3]));if(maxw!==null)boxW=Math.min(boxW,maxw);
  let autoCenter=(css.margin||'').includes('auto')||css['margin-left']==='auto'&&css['margin-right']==='auto';
  if(autoCenter&&boxW<w)x+=(w-boxW)/2;else x+=mar[3];
  y+=mar[0];const givenH=String(css.height||'').endsWith('%')&&!ctx.definiteH?null:px(css.height,ctx.h||500,f,rem);
  const innerX=x+pad[3],innerY=y+pad[0],innerW=Math.max(16,boxW-pad[1]-pad[3]);
  if(tag==='img'||tag==='svg'){
   let a=images[n.id],ww=px(css.width,w,f,rem)??(Number(n.attrs.width)||0),hh=px(css.height,w,f,rem)??(Number(n.attrs.height)||0);
   let ratio=a?.width>0&&a?.height>0?a.height/a.width:.65;if(!ww&&hh)ww=Math.round(hh/ratio);if(!ww)ww=Math.min(innerW,a?.width||300);if(!hh)hh=Math.max(1,Math.round(ww*ratio));
   if(a){if(ww>innerW){hh=Math.round(hh*innerW/ww);ww=innerW}let xx=innerX+(s.align==='center'?Math.max(0,(innerW-ww)/2):0);
    add({kind:'image',px:Math.round(xx),py:Math.round(innerY),width:Math.round(ww),height:Math.round(hh),node:n.id,href:link,text:n.attrs.alt||''});return mar[0]+pad[0]+hh+pad[2]+mar[2]}
   const alt=n.attrs.alt||'';if(alt)add({kind:'text',px:innerX,py:innerY,text:alt,fontPx:f,style:0,fg:s.fg,bg:s.bg,href:link,node:n.id,ww:widthEstimate(alt,f),hh:f*1.4});return alt?LINE+mar[0]+mar[2]:0
  }
  if(tag==='br')return LINE;if(tag==='hr'){add({kind:'rule',px:innerX,py:innerY,width:innerW,height:1,node:n.id});return 10}
  if(['input','button','select','textarea'].includes(tag)){
   const type=n.attrs.type||'',button=tag==='button'||['submit','button','reset'].includes(type),select=tag==='select',value=button?(n.attrs.value||D.content(n).trim()||n.attrs['aria-label']||n.attrs.title||'⋯'):(n.attrs.value||''),placeholder=n.attrs.placeholder||'';
   const options=select?n.children.filter(c=>c.tag==='option').map(c=>({value:c.attrs.value||D.content(c).trim(),label:D.content(c).trim()})).slice(0,300):[];
   const ww=clamp(px(css.width,w,f,rem)??(button?Math.max(75,widthEstimate(value,f)+22):Math.min(380,innerW)),40,innerW),hh=clamp(px(css.height,w,f,rem)??(tag==='textarea'?76:32),26,160);
   add({kind:button?'button':select?'select':tag==='textarea'?'textarea':'input',px:innerX,py:innerY,width:ww,height:hh,node:n.id,href:link,text:value,placeholder,options,disabled:n.attrs.disabled!==undefined,inputType:type,fg:s.fg,bg:s.bg,fontPx:f,style:0});
   return mar[0]+pad[0]+hh+pad[2]+mar[2]+4
  }
  const scope=(['relative','absolute','fixed'].includes(css.position)||tag==='html'||tag==='body')?{x:innerX,y:innerY,w:innerW,h:givenH??ctx.h??500,definiteH:givenH!==null||tag==='html'&&ctx.definiteH===true,node:n.id}:ctx;
  let cy=innerY,flow=[],children=n.children.filter(c=>!(styleOf(c.id).hidden||D.SKIP.has(c.tag)));if(tag==='details'&&n.attrs.open===undefined)children=children.filter(c=>c.tag==='summary');
  function flush(){if(flow.length){cy+=textFlow(flow,innerX,cy,innerW,s,link,n.id);flow=[]}}
  let dynamic=css.display==='flex'&&css['flex-direction']!=='column'||css.display==='grid';
  let flexKids=children.filter(c=>c.tag!=='#text'&&styleOf(c.id).css?.position!=='absolute');
  if(dynamic&&flexKids.length>1){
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
      let k=Number(/repeat\(\s*(\d+)/.exec(css['grid-template-columns']||'')?.[1]||0);if(!k)k=Math.max(1,Math.min(4,(css['grid-template-columns']||'').trim().split(/\s+/).length));k=clamp(k,1,12);
      let gap=px(css.gap,innerW,f,rem)??8,cellW=Math.max(30,(innerW-(k-1)*gap)/k);
      for(let i=0;i<flexKids.length;i+=k){let h=0;for(let j=0;j<Math.min(k,flexKids.length-i);j++)h=Math.max(h,box(flexKids[i+j],innerX+j*(cellW+gap),cy,cellW,scope,link,depth+1));cy+=h+gap}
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
  const bodyH=Math.max(cy-innerY,givenH??0,(String(css['min-height']||'').endsWith('%')&&!ctx.definiteH?0:px(css['min-height'],ctx.h||500,f,rem)??0));const hh=Math.max(0,pad[0]+bodyH+pad[2]);if(s.background>=0&&hh>0&&!['#document','html','body'].includes(tag)&&runs.length<MAX_RUNS)runs.splice(paintIndex,0,{kind:'rect',px:Math.round(x),py:Math.round(y),width:Math.round(boxW),height:Math.round(hh),fill:s.background,node:n.id});
  return Math.max(0,mar[0]+pad[0]+bodyH+pad[2]+mar[2])
 }
 let h=box(root,20,16,W-40,{x:20,y:16,w:W-40,h:700,definiteH:true,node:root.id});
 return {title,heightPx:Math.min(MAX_Y,Math.max(250,h+40,...runs.map(r=>r.py+(r.height||r.hh||LINE)+30))),runs,background:bodyBG,ruleCount:rules.length,truncated:runs.length>=MAX_RUNS}
}
module.exports={layoutDocument,px,stylesheetRules};
