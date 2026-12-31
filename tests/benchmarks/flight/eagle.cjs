'use strict';
// Rest pose: X along the span, Y up and Z towards the beak.
// Mesh units are quarter pixels at a scale of 1. No animation in the asset.
module.exports=function eagle(){
 const vertices=[],faces=[],palette=[];
 const pi=Math.PI,sin=Math.sin,cos=Math.cos;
 function ramp(stops,n){
  const offset=palette.length;
  for(let i=0;i<n;i++){
   const k=i*(stops.length-1)/(n-1),j=Math.min(stops.length-2,k|0);
   const [r,g,b]=stops[j].map((v,h)=>Math.round(v+(k-j)*(stops[j+1][h]-v)));
   palette.push(r|(g<<8)|(b<<16)|0xff000000)
  }
  return t=>offset+Math.round(Math.min(1,Math.max(0,t))*(n-1))
 }
 const quill=ramp([[12,17,28],[26,28,40],[52,44,51],[89,66,62],[159,107,70],[254,195,120]],64);
 const mantle=ramp([[21,19,29],[49,34,36],[92,55,42],[150,85,46],[227,153,76],[255,228,156]],64);
 const white=ramp([[65,59,66],[135,131,139],[218,208,175],[255,241,198],[255,255,240]],64);
 const gold=ramp([[58,23,8],[150,68,15],[244,153,30],[255,216,70],[255,253,194]],48);
 function point(x,y,z,side=0){
  vertices.push(Math.round(x*4),Math.round(y*4),Math.round(z*4),side);
  return vertices.length/4-1
 }
 function quad(a,b,c,d,col){faces.push(a,b,c,col,a,c,d,col)}
 function feather(side,root,tip,width,paint,tone,bow=2,bend=0,wing=side,light=.15){
  const [x,y,z]=root,[ex,ey,ez]=tip,dx=ex-x,dz=ez-z,len=Math.hypot(dx,dz);
  let last;
  for(const t of [0,.24,.53,.77,.91,.977,1]){
   const bulge=sin(t*pi),w=width*(t===1?.015:t>.97?.45:t>.90?.76:.66+.38*bulge);
   const row=[];
   for(const a of [-1,-.055,.03,.87,1]){
    const span=w*a+bend*bulge;
    row.push(point(side*(x+dx*t-dz*span/len),y+(ey-y)*t+bow*bulge-Math.abs(a)*width*.19,z+dz*t+dx*span/len,wing))
   }
   if(last){
    const lit=tone+.055*bulge-.05*t+(t===1?light*.85:0);
    for(let k=0;k<4;k++)quad(last[k],last[k+1],row[k+1],row[k],paint(lit+[-.044,.123,.023,light][k]))
   }
   last=row
  }
 }
 // Body and head are tapered cross sections. Each ring carries a smooth falloff
 // from the cool underside to the warm highlight along the nape.
 function form(rings,paint,base,amount,n=24){
  let prev;
  for(const [z,x,y,w,h] of rings){
   const row=[];
   for(let j=0;j<n;j++){
    const a=2*pi*j/n;row.push(point(x+w*cos(a),y+h*sin(a),z))
   }
   if(prev)for(let j=0;j<n;j++){
    const a=2*pi*(j+.5)/n,k=(j+1)%n;
    const value=base+amount*(.5+.42*sin(a)+.22*cos(a));
    quad(prev[j],prev[k],row[k],row[j],paint(value))
   }
   prev=row
  }
 }
 for(let j=-6;j<=6;j++){
  const f=j/6,r=Math.abs(f);
  feather(Math.sign(j)||1,[r*9,0,-35],[r*54,-11+5*r,-152+16*r*r],8.1,white,.55-.23*r,5,0,0,.19)
 }
 for(const s of [-1,1]){
  // Long secondary feathers follow the swept inner wing.
  for(let j=0;j<16;j++){
   const f=j/15,dx=12+f*170,z=26+22*f-13*sin(f*pi);
   feather(s,[dx,6+f*5,z],[dx+2+f*33,-7+5*f,-64-13*sin(pi*f)+3*cos(j*1.4)],11,quill,.25+.095*sin(j*3.7)+.08*f,4,-6)
  }
  // Slotted primaries. The outermost fingers fan out around the wrist.
  const tips=[[211,-69],[234,-67],[253,-63],[274,-58],[293,-51],[312,-40],[330,-25],[342,-6],[346,15],[337,36],[317,52],[291,60],[268,64]];
  for(let j=0;j<tips.length;j++){
   const [tx,tz]=tips[j],f=j/12;
   feather(s,[150+f*57,7+f*5,-1+44*f],[tx,-7+16*f+Math.sin(f*pi)*2,tz],11+f*2,quill,.22+.05*sin(j*1.5)+.16*f,4,6)
  }
  for(let layer=0;layer<3;layer++){
   const count=[19,22,25][layer];
   for(let j=0;j<count;j++){
    const f=j/(count-1),x=13+f*188,wrist=f*f*f;
    const z=35+20*f-11*sin(f*pi);
    const reach=[82,59,37][layer];
    feather(s,[x,12+layer*2,z],[x+12+f*(54-7*layer),3+layer*4+9*f,z-reach+reach*wrist*.84+2*Math.sin(j*3)],10-layer,mantle,.24+layer*.072+.047*cos(j*7.9)+.118*wrist,5,1,s,.145)
   }
  }
  // Golden leading edge and scapular feathers.
  for(let j=0;j<19;j++){
   const f=j/18,x=12+f*184,z=38+20*f-11*sin(f*pi);
   feather(s,[x,14+2*f,z],[x+31+10*f,17+2*f,z-14+16*f*f],9,mantle,.46+.045*cos(j*1.4)+.16*f*f,5,2,s,.32)
  }
 }
 form([[-89,0,1,1,1],[-72,0,1,15,11],[-33,0,1,25,19],[9,0,1,30,24],[39,0,3,24,21],[62,0,8,16,16],[78,0,8,2,4]],mantle,.01,.39);
 for(const s of [-1,1])for(let i=0;i<4;i++)for(let j=0;j<5;j++){
  const x=2+j*5,z=36-i*21,y=27-i*1.8-j*j*.39;
  feather(s,[x,y,z],[x+(j/4)*8,y-6,z-39+(j/4)*12],6.5,mantle,.26+.04*cos(i+j)+.036*j,2,0,0,.16)
 }
 form([[35,0,10,12,11],[48,0,11,20,16],[66,1,13,19,18],[82,4,15,18,17],[94,8,14,14,14],[100,10,11,9,10],[103,11,10,1,1]],white,.15,.74);
 for(const s of [-1,1])for(let j=0;j<=6;j++){
  const a=j*pi/12,x=18*sin(a),y=12+17*cos(a);
  feather(s,[x+1,y,70],[x*1.28,y-3,23+sin(j*5)*4],4.8,white,.69-j*.052,2,1,0,.104)
 }
 form([[90,10,12,7,6],[99,12,12,10,9],[108,15,12,8.5,8],[115,18,10,5,6.5],[118,19,6,2.5,6],[119,19,1,.5,1]],gold,.04,.78,14);
 for(const s of [-1,1]){
  const x=6+16*s;
  form([[83,x,17,1,1],[87,x,17,2.8,3.7],[91,x,17,1,1]],quill,.01,.12,10);
  form([[85,x+s*2,17,1,1],[87,x+s*2,17,1.5,2],[89,x+s*2,17,.3,.3]],gold,.16,.73,8);
  form([[86,x+s*3,17,.4,.4],[87,x+s*3,17,.7,1.3],[88,x+s*3,17,.4,.4]],quill,.02,.06,8)
 }
 if(vertices.length>100000||faces.length>200000||palette.length>256)throw Error('mesh too large');
 return {vertices:Int32Array.from(vertices),faces:Int32Array.from(faces),palette:Int32Array.from(palette)}
};
