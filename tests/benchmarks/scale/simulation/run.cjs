'use strict';
const {build,compare,stats}=require('../build.cjs'),assert=require('node:assert/strict');
const N=100000,steps=4,seed=92417,rounds=11,warmups=3;
let state=173429;
const random=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0};
const values=(a,b)=>Int32Array.from({length:N},()=>a+random()%(b-a));
const initial={px:values(64,32704),py:values(64,16320),vx:values(-8,9),vy:values(-8,9)};
initial.px[0]=initial.px[1]=64;initial.py[0]=initial.py[1]=64;
initial.px[2]=32703;initial.py[2]=16319;initial.vx[2]=initial.vy[2]=15;
const tx=19000,ty=7850;
function reference({px,py,vx,vy}){
 // Independent sweep on x instead of the grid used by the two WASM modules.
 const fx=new Int32Array(N),fy=new Int32Array(N);
 const sorted=Array.from({length:N},(_,i)=>i).sort((i,j)=>px[i]-px[j]);
 let hits=0;
 for(let a=0;a<N;a++){
  const i=sorted[a];
  for(let b=a+1;b<N;b++){
   const j=sorted[b],dx=px[i]-px[j];if(dx<=-24)break;
   const dy=py[i]-py[j],r=dx*dx+dy*dy;
   if(r>=576)continue;
   const k=(576-r)/1024,x=r?Math.trunc(dx*k):i<j?6:-6,y=Math.trunc(dy*k);
   fx[i]+=x;fx[j]-=x;fy[i]+=y;fy[j]-=y;hits++
  }
 }
 const axis=(p,v,f,target,limit)=>{
  const next=p.slice(),speed=v.slice();
  for(let i=0;i<N;i++){
   const delta=Math.trunc(v[i]*.875)+f[i]+(p[i]<target?2:-2);
   const vel=Math.max(-16,Math.min(16,delta)),pos=p[i]+vel;
   next[i]=Math.max(64,Math.min(limit,pos));
   speed[i]=next[i]===pos?vel:-vel
  }
  return [next,speed]
 };
 const [x,u]=axis(px,vx,fx,tx,32703),[y,v]=axis(py,vy,fy,ty,16319);
 return {hits,arrays:{px:x,py:y,vx:u,vy:v,fx,fy}}
}
function world(){
 const height=new Int32Array(16384),vox=new Int32Array(1048576),histogram=[0,0,0,0,0,0];
 function hash(x,z,key){
  const v=(Math.imul(x,374761393)+Math.imul(z,668265263))^key;
  return Math.imul(v^(v>>13),1274126177)>>12&255
 }
 function value(x,z,key){
  const X=Math.floor(x/32),Z=Math.floor(z/32),u=x/32-X,v=z/32-Z;
  return Math.floor((hash(X,Z,key)*(1-u)+hash(X+1,Z,key)*u)*(1-v)+
   (hash(X,Z+1,key)*(1-u)+hash(X+1,Z+1,key)*u)*v)
 }
 for(let z=0;z<128;z++)for(let x=0;x<128;x++){
  const i=z*128+x,h=8+(value(x,z,seed)>>3)+(value(3*x,3*z,seed+17)>>4)+(value(9*x,9*z,seed+23)>>5);
  height[i]=h;
  for(let y=0;y<64;y++){
   const block=y>h?(y>29?0:4):y<h-3?1:y<h||h<=29?2:h>=42?5:3;
   vox[i*64+y]=block;histogram[block]++
  }
 }
 assert(histogram.every(n=>n>0));return {vox,height,histogram}
}
const refs=[],map=world();
for(let tick=0;tick<steps;tick++)refs.push(reference(tick?refs.at(-1).arrays:initial));
function run({m,f}){
 for(const [k,a] of Object.entries(initial))m[k].set(a);
 let grid=0,contacts=0,update=0;
 const batch=(fn,size,...args)=>{
  let sum=0;
  for(let i=0;i<N;i+=size)sum+=fn(i,Math.min(size,N-i),...args);
  return sum
 };
 for(const ref of refs){
  const t=performance.now();
  for(let i=0;i<131072;i+=32768)f.reset(i);
  batch(f.insert,1024);
  const a=performance.now(),hits=batch(f.contacts,32),b=performance.now();
  batch(f.integrate,512,tx,ty);
  const c=performance.now();grid+=a-t;contacts+=b-a;update+=c-b;
  assert.equal(hits,ref.hits);
  for(const [name,data] of Object.entries(ref.arrays))compare(m[name],data,name)
 }
 m.height.fill(-1);m.vox.fill(-1);
 const t=performance.now();
 for(let i=0;i<16384;i+=128)f.terrain(i,seed);
 for(let i=0;i<16384;i+=64)f.blocks(i);
 const world=performance.now()-t;
 compare(m.height,map.height,'height');compare(m.vox,map.vox,'voxel');
 return {grid:grid/steps,contacts:contacts/steps,update:update/steps,tick:(grid+contacts+update)/steps,world}
}
module.exports={N,steps,seed,initial,tx,ty,refs,map};
if(require.main===module){
const engines=build('simulation','world.trash','insert',process.argv.includes('--generate'),{noFill:true});
const samples={trash:[],blood:[],control:[]},languages=Object.keys(samples);
for(let i=-warmups;i<rounds;i++)for(let j=0;j<3;j++){
 const lang=languages[(i+warmups+j)%3];
 const result=run(engines[lang]);if(i>=0)samples[lang].push(result)
}
console.log(JSON.stringify({...engines.report,N,steps,warmups,rounds,hits:refs.map(r=>r.hits),seed,
 histogram:map.histogram,trash:stats(samples.trash),blood:stats(samples.blood),control:stats(samples.control)},null,2))
}
