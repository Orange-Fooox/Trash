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
function selectorMatches(n,sel,parents,scope=null){let b={left:768,exhausted:false};return matchInternal(n,sel,parents,scope,b)&&!b.exhausted}
