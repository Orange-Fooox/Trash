'use strict';
const assert=require('node:assert/strict');
function prepare(layers){
 let bottom=1080;
 for(let i=layers.length-1;i>=0;i--){
  const a=layers[i],all=a.data;
  const flags=new Uint8Array(1080);
  let start=bottom,cover=bottom;
  for(let y=bottom-1;y>=a.top;y--){
   const row=all.subarray((y-a.top)*a.w,(y-a.top+1)*a.w);
   if(!row.includes(0))flags[y]=2;
   else if(row.some(v=>v))flags[y]=1;
   if(flags[y])start=y;
   if(cover===y+1&&flags[y]===2)cover=y
  }
  // Run-length encode transparent / mixed / solid blocks once for both renderers.
  const spans=[];
  for(let y=start;y<bottom;y++){
   if(!flags[y])continue;
   const src=(y-start)*a.w,base=(y-a.top)*a.w;
   let lo=0,prev=0;
   for(let x=0;x<a.w;x+=64){
    const block=all.subarray(base+x,base+Math.min(x+64,a.w));
    const type=!block.includes(0)?2:block.some(v=>v)?1:0;
    if(type===prev)continue;
    if(prev)spans.push(y,src,prev-1,lo,x);
    lo=x;prev=type
   }
   if(prev)spans.push(y,src,prev-1,lo,a.w)
  }
  a.spans=Int32Array.from(spans);a.start=start;a.end=bottom;
  a.data=all.subarray((start-a.top)*a.w,(bottom-a.top)*a.w);
  assert(a.data.length<=2360000);bottom=cover
 }
 assert.equal(bottom,0);return layers
}
function engine(lang,layers,bytes,cells,mesh){
 const trig=Int32Array.from({length:4096},(_,i)=>Math.round(1024*Math.sin(2*Math.PI*i/4096)));
 const e=new WebAssembly.Instance(new WebAssembly.Module(bytes),{trash:{text:assert.fail,number:assert.fail}}).exports;
 e.__wasm_call_ctors?.();
 const blood=lang==='blood',ptr=blood?e.blood_alloc(cells*4,16):0;
 if(blood)assert(ptr>0);
 const m=new Int32Array(e.memory.buffer,ptr,cells);
 m.set(trig,4450000);m.set(mesh.palette,4456000);m.set(mesh.vertices,4600000);m.set(mesh.faces,4700000);
 const buffer=new Uint8Array(m.buffer,ptr,1920*1080*4);
 const fn=n=>blood?e[n].bind(null,ptr,cells):e[n];
 const [strip,wipe,pose,project,tri,resolve]=['strip','wipe','pose','project','tri','resolve'].map(fn);
 const count=mesh.vertices.length/4,total=mesh.faces.length/4;
 return {bytes:bytes.length,buffer,render(f,check=false){
  const t=performance.now();
  for(const {data,spans:s,speed} of layers){
   m.set(data,2073600);
   for(let i=0;i<s.length;i+=5)strip(f,speed,s[i],s[i+1],s[i+2],s[i+3],s[i+4])
  }
  const mountain=performance.now();
  pose(f);
  for(let i=0;i<2304000;i+=38400)wipe(i);
  for(let i=0;i<count;i+=128)project(i,Math.min(128,count-i));
  if(check){
   let bounds=[1920,1200,0,0];
   for(let i=4500000;i<4500000+3*count;i+=3){
    for(let k=0;k<2;k++){
     bounds[k]=Math.min(bounds[k],m[i+k]);bounds[k+2]=Math.max(bounds[k+2],m[i+k])
    }
   }
   assert(bounds[0]>=0&&bounds[1]>=0&&bounds[2]<1920&&bounds[3]<1200);
   assert(m[4455013]>=480&&m[4455013]<=1440&&m[4455014]>=300&&m[4455014]<=780)
  }
  const raster=performance.now();
  for(let i=0;i<total;i++){
   let row=0;do{row=tri(i,row)}while(row)
  }
  const aa=performance.now();
  for(let y=0;y<600;y++)resolve(y);
  const done=performance.now();
  return [done-t,mountain-t,raster-mountain,aa-raster,done-aa]
 }}
}
module.exports={prepare,engine};
