function splitTopLevel(s,sep){let out=[],start=0,depth=0,q='';for(let i=0;i<s.length;i++){let c=s[i];if(q){if(c===q&&s[i-1]!=='\\')q='';continue}if(c==='"'||c==="'"){q=c;continue}if(c==='('||c==='[')depth++;else if(c===')'||c===']')depth=Math.max(0,depth-1);else if(c===sep&&depth===0){out.push(s.slice(start,i));start=i+1}}out.push(s.slice(start));return out}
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
function selectorMatches(n,sel,parents){let i=sel.parts.length-1;if(!simple(n,sel.parts[i],parents))return false;while(i>0){let mode=sel.combinators[i-1];i--;if(mode==='+'||mode==='~'){let par=parents.get(n.id),siblings=par?.children.filter(x=>x.tag!=='#text')||[],j=siblings.indexOf(n)-1;n=null;for(;j>=0;j--){if(simple(siblings[j],sel.parts[i],parents)){n=siblings[j];break}if(mode==='+')break}if(!n)return false}else{n=parents.get(n.id);if(mode==='>'){if(!simple(n,sel.parts[i],parents))return false}else{while(n&&!simple(n,sel.parts[i],parents))n=parents.get(n.id);if(!n)return false}}}return true}

