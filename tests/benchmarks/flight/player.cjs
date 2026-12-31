'use strict';
// Usage: OUT=<run directory> node player.cjs path/to/Flight.html
const fs=require('node:fs'),path=require('node:path');
const source=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const bytes=f=>fs.readFileSync(path.join(process.env.OUT,f+'.wasm')).toString('base64');
const cells=require('../../../compiler').parse(source('flight.trash')).cells;
const worker=[
 'const assert=b=>{if(!b)throw Error("Недостаточно памяти")};assert.equal=(a,b)=>assert(a===b);assert.fail=()=>{throw Error("WASM")};',
 source('landscape.cjs').split('function build(dir)')[0].replace(/^const fs=require.*$/m,''),
 source('eagle.cjs').replace('module.exports=function eagle()', 'function eagle()'),
 source('runtime.cjs').replace(/^const assert=require.*$/m,'').split('module.exports=')[0],
 'const wasm='+JSON.stringify({trash:bytes('trash'),blood:bytes('blood')})+',cells='+cells+';',
 function start(){
  const plates=[],mesh=eagle();
  generate((a,j)=>{
   plates.push(a);const thumb=new Uint8ClampedArray(1920*(1080-a.top)*4);
   const p=new Int32Array(thumb.buffer);
   for(let y=0;y<1080-a.top;y++)p.set(a.data.subarray(y*a.w,y*a.w+1920),y*1920);
   postMessage({j,thumb,top:a.top},[thumb.buffer])
  });
  prepare(plates);
  const apps={};
  for(const k of ['trash','blood']){
   const b=Uint8Array.from(atob(wasm[k]),c=>c.charCodeAt(0));
   apps[k]=engine(k,plates,b,cells,mesh)
  }
  self.onmessage=({data:{f,key,compare}})=>{
   const a=apps[key],ms=a.render(f)[0];
   let equal=null;
   if(compare){
    const other=apps[key==='trash'?'blood':'trash'];other.render(f);
    const x=new Int32Array(a.buffer.buffer,a.buffer.byteOffset,2073600);
    const y=new Int32Array(other.buffer.buffer,other.buffer.byteOffset,2073600);
    equal=true;for(let i=0;i<x.length;i++)if(x[i]!==y[i]){equal=false;break}
   }
   const pixels=new Uint8ClampedArray(a.buffer);
   postMessage({pixels,f,key,ms,equal},[pixels.buffer])
  };
  postMessage({ready:true})
 }.toString(), 'start()'
].join('\n');
function play(){
 const $=q=>document.getElementById(q),ctx=$('film').getContext('2d',{alpha:false});
 const worker=new Worker(URL.createObjectURL(new Blob([$('worker').textContent],{type:'text/javascript'})));
 let active=false,playing=false,busy=false,frame=0,key='trash',t0=0,pending=false,verify=false;
 function send(compare=false){
  if(!active)return;
  if(busy){pending=true;verify=verify||compare;return}
  busy=true;worker.postMessage({f:frame,key,compare})
 }
 function pause(){
  playing=false;$('play').textContent='▶';$('play').setAttribute('aria-label','Смотреть')
 }
 function step(){
  if(!playing)return;
  const n=Math.min(599,Math.floor((performance.now()-t0)*.06));
  if(n!==frame){frame=n;send()}
  if(n>=599)pause();else requestAnimationFrame(step)
 }
 function resume(){
  if(frame>=599)frame=0;
  playing=true;$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Пауза');
  t0=performance.now()-frame/.06;send();requestAnimationFrame(step)
 }
 worker.onerror=()=>{$('info').textContent='Ошибка запуска WASM'};
 worker.onmessage=({data:m})=>{
  if(m.thumb){
   const c=document.createElement('canvas');c.width=1920;c.height=1080-m.top;
   c.getContext('2d').putImageData(new ImageData(m.thumb,1920),0,0);
   ctx.drawImage(c,0,m.top);$('info').textContent='Пейзаж  '+(m.j+1)+' / 7';return
  }
  if(m.ready){
   active=true;document.querySelectorAll('[disabled]').forEach(el=>el.disabled=false);
   resume();return
  }
  busy=false;ctx.putImageData(new ImageData(m.pixels,1920),0,0);
  $('range').value=m.f;$('number').textContent=(m.f+1)+' / 600';
  $('info').textContent=m.equal===null?(m.key==='trash'?'Trash':'Blood')+' · '+m.ms.toFixed(1)+' мс':m.equal?'Пиксели совпали':'Есть отличия';
  if(pending){const v=verify;pending=verify=false;send(v)}
 };
 $('play').onclick=()=>playing?pause():resume();
 $('film').onclick=()=>{if(active)$('play').click()};
 $('range').oninput=e=>{pause();frame=Number(e.target.value);send()};
 $('key').onchange=e=>{key=e.target.value;send()};
 $('test').onclick=()=>{pause();send(true)};
 window.onkeydown=e=>{
  if(!active||e.target.tagName==='SELECT')return;
  if(e.code==='Space'){e.preventDefault();$('play').click()}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   e.preventDefault();pause();frame=Math.max(0,Math.min(599,frame+(e.key==='ArrowLeft'?-1:1)));send()
  }
 }
}
const html='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Орлан над горами</title>'+
'<style>html{background:#090e13;color:#fcf4e6;color-scheme:dark;font:15px system-ui}body{margin:0;display:grid;place-items:center;min-height:100svh}main{width:min(100%,1600px)}canvas{display:block;margin:auto;width:100%;max-height:calc(100svh - 127px);object-fit:contain;cursor:pointer}section{display:flex;align-items:center;gap:14px;padding:0 18px;height:50px}button,select{border:0;cursor:pointer;background:none;font:600 15px system-ui;color:#ffca83;padding:6px 2px}option{background:#0e1920}button:hover{color:white}input{accent-color:#ffbc69;min-width:20px;flex:1}output{font:14px ui-monospace,monospace;color:#d8e0e0}#info{margin-left:auto;color:#b9c8d1}#play{min-width:30px}#number{min-width:9ch;text-align:right}@media(max-width:550px){section{padding:0 10px;gap:9px}button,select,#info{font-size:13px}}</style>'+
'<main><canvas id="film" width="1920" height="1080" aria-label="Орлан над горами"></canvas><section><button disabled id="play" aria-label="Смотреть">▶</button><input type="range" disabled id="range" min="0" max="599" value="0" aria-label="Кадр"><output id="number">0 / 600</output></section>'+
'<section><select id="key" disabled aria-label="Язык"><option value="trash">Trash</option><option value="blood">Blood</option></select><button id="test" disabled>Сверить кадр</button><span id="info">Готовлю пейзаж…</span></section></main>'+
'<script id="worker" type="text/plain">'+worker+'</script><script>('+play.toString()+')()</script></html>';
fs.writeFileSync(process.argv[2],html,{flag:'wx'});
