'use strict';
// AST-based dependency map. Inspired by Aider's repo-map approach, implemented independently.
function graph(ast){
 const names=new Set(ast.functions.map(f=>f.name));
 function deps(f){let calls=new Set(),arrays=new Set();function visit(x){if(!x||typeof x!=='object')return;if(x.k==='call'&&names.has(x.name))calls.add(x.name);if(x.k==='arr'||x.k==='astore')arrays.add(x.name);if(x.k==='memop')arrays.add(x.array);if(Array.isArray(x))x.forEach(visit);else for(const [k,v] of Object.entries(x))if(k!=='t'&&k!=='span')visit(v)}visit(f.body);return {calls:[...calls].sort(),arrays:[...arrays].sort()}}
 const rows=ast.functions.map(f=>({name:f.name,sig:f.name+'('+f.params.map((p,i)=>p+(f.localTypes[i]==='f64'?':f64':'')).join(',')+')'+(f.retType==='f64'?':f64':''),...deps(f),span:f.span}));
 return {arrays:ast.arrays.map(a=>a.name+'['+a.size+']'),rows,run:deps(ast.run)}
}
function map(g){return {a:g.arrays,f:g.rows.map(x=>x.sig+(x.calls.length?'>'+x.calls.join(','):'')+(x.arrays.length?'@'+x.arrays.join(','):'')),run:g.run}}
function pick(g,src,targets,depth=1){
 if(!Array.isArray(targets)||targets.length<1||targets.length>16||!targets.every(x=>typeof x==='string'))throw Error('Targets: 1..16 function names');
 if(!Number.isInteger(depth)||depth<0||depth>4)throw Error('Depth: 0..4');
 const by=new Map(g.rows.map(x=>[x.name,x])),visited=new Set(),queue=targets.map(x=>[x,0]);for(const x of targets)if(!by.has(x))throw Error('Unknown target '+x);
 for(let i=0;i<queue.length;i++){const [n,d]=queue[i];if(visited.has(n))continue;if(visited.size>=64)throw Error('Dependency cap; request narrower context');visited.add(n);if(d<depth)for(const c of by.get(n).calls)queue.push([c,d+1])}
 const starts=[0];for(let i=0;i<src.length;i++)if(src[i]==='\n')starts.push(i+1);
 const at=([l,c])=>starts[l-1]+c-1;
 const selected=g.rows.filter(x=>visited.has(x.name)),code=selected.map(x=>src.slice(at(x.span.start),at(x.span.end))).join('\n');
 const arrays=new Set(selected.flatMap(x=>x.arrays));return {a:g.arrays.filter(x=>arrays.has(x.split('[')[0])),f:selected.map(x=>x.sig),s:code,missing:[...new Set(selected.flatMap(x=>x.calls).filter(x=>!visited.has(x)))]}
}
// Rank function names and dependency neighbors by explicit query terms. This is lexical,
// not a model; never pretend the selection is complete. Unmatched requests return the map.
function select(g,q){
 if(typeof q!=='string'||q.length>2000)throw Error('Query must be text <= 2000 chars');
 const words=[...new Set(q.toLowerCase().match(/[a-z0-9_]+/g)||[])].filter(t=>t.length>1);
 let scores=g.rows.map(x=>{
  const n=x.name.toLowerCase(),parts=n.split('_');let score=0;
  for(const w of words){if(w===n)score+=12;else if(parts.includes(w))score+=6;else if(n.includes(w)&&w.length>=3)score+=3; if(x.calls.some(c=>c.toLowerCase()===w))score+=1}
  return [x.name,score]
 }).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 return scores.slice(0,Math.min(3,scores.filter(x=>x[1]>=scores[0][1]*.65).length)).map(x=>x[0])
}
function context(g,src,q,depth=1){const targets=select(g,q);return targets.length?{targets,...pick(g,src,targets,depth)}:{targets:[],reason:'No matching symbols. Select function names using map.',...map(g)}}
module.exports={graph,map,pick,select,context};
