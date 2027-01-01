'use strict';
// AST-based dependency map. Inspired by Aider's repo-map approach, implemented independently.
function graph(ast){
 const names=new Set(ast.functions.map(f=>f.name));
 function deps(f){let calls=new Set(),arrays=new Set();function visit(x){if(!x||typeof x!=='object')return;if(x.k==='call'&&names.has(x.name))calls.add(x.name);if(x.k==='arr'||x.k==='astore')arrays.add(x.name);if(x.k==='memop'){arrays.add(x.array);if(x.other)arrays.add(x.other.name)}if(Array.isArray(x))x.forEach(visit);else for(const [k,v] of Object.entries(x))if(k!=='t'&&k!=='span')visit(v)}visit(f.body);return {calls:[...calls].sort(),arrays:[...arrays].sort()}}
 const rows=ast.functions.map(f=>({name:f.name,sig:f.name+'('+f.params.map((p,i)=>p+(['f32','f64'].includes(f.localTypes[i])?':'+f.localTypes[i]:'')).join(',')+')'+(['f32','f64'].includes(f.retType)?':'+f.retType:''),...deps(f),span:f.span}));
 return {arrays:ast.arrays.map(a=>a.name+'['+a.size+']'),rows,run:deps(ast.run)}
}
function map(g){return {a:[...g.arrays],f:g.rows.map(x=>x.sig+(x.calls.length?'>'+x.calls.join(','):'')+(x.arrays.length?'@'+x.arrays.join(','):'')),run:{calls:[...g.run.calls],arrays:[...g.run.arrays]}}}
function pick(g,src,targets,depth=1){
 if(!Array.isArray(targets)||targets.length<1||targets.length>16||!targets.every(x=>typeof x==='string'))throw Error('Targets: 1..16 function names');
 if(!Number.isInteger(depth)||depth<0||depth>4)throw Error('Depth: 0..4');
 const by=new Map(g.rows.map(x=>[x.name,x])),visited=new Set(),queue=targets.map(x=>[x,0]);for(const x of targets)if(!by.has(x))throw Error('Unknown target '+x);
 for(let i=0;i<queue.length;i++){const [n,d]=queue[i];if(visited.has(n))continue;if(visited.size>=64)throw new RangeError('Dependency cap; request narrower context');visited.add(n);if(d<depth)for(const c of by.get(n).calls)queue.push([c,d+1])}
 const starts=[0];for(let i=0;i<src.length;i++)if(src[i]==='\n')starts.push(i+1);
 const at=([l,c])=>starts[l-1]+c-1;
 const selected=g.rows.filter(x=>visited.has(x.name)),code=selected.map(x=>src.slice(at(x.span.start),at(x.span.end))).join('\n');
 const arrays=new Set(selected.flatMap(x=>x.arrays));return {a:g.arrays.filter(x=>arrays.has(x.split('[')[0])),f:selected.map(x=>x.sig),s:code,missing:[...new Set(selected.flatMap(x=>x.calls).filter(x=>!visited.has(x)))]}
}
// Rank function names and dependency neighbors by explicit query terms. This is lexical,
// not a model; never pretend the selection is complete. Unmatched requests return the map.
function select(g,q){
 if(typeof q!=='string'||q.length>2000)throw Error('Query must be text <= 2000 chars');
 const lower=q.toLowerCase(),tokens=[...new Set(lower.match(/[\p{L}\p{N}_]+/gu)||[])];
 // One-letter names are common in compact programs. Only give those exact
 // hits when asked for one symbol, not every article in a sentence.
 const words=tokens.filter(w=>w.length>1||tokens.length===1);
 const scores=[];
 for(const row of g.rows){
  const n=row.name.toLowerCase();
  const parts=row.name.replace(/(\p{Ll})(\p{Lu})/gu,'$1_$2').toLowerCase().split('_');
  let score=0;
  for(const w of words){
   if(w===n)score+=12;
   else if(parts.includes(w))score+=6;
   else if(n.includes(w)&&w.length>=3)score+=3;
   else if(n.length>=2&&/\p{Script=Han}/u.test(n)&&w.includes(n))score+=6;
   if(row.calls.some(c=>c.toLowerCase()===w))score++;
   if(row.arrays.some(a=>a.toLowerCase()===w))score+=2
  }
  if(score)scores.push([row.name,score])
 }
 scores.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 return scores.slice(0,3).filter(x=>x[1]>=scores[0][1]*.65).map(x=>x[0])
}
function context(g,src,q,depth=1){const targets=select(g,q);return targets.length?{targets,...pick(g,src,targets,depth)}:{targets:[],reason:'No matching symbols. Select function names using map.',...map(g)}}
module.exports={graph,map,pick,select,context};
