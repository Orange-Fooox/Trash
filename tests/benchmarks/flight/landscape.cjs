'use strict';
// Shared offline assets. No photographs, frame files or outside resources.
const fs=require('node:fs'),path=require('node:path');
let seed=1021003;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const grid=Float32Array.from({length:1024*1024},random);
const clamp=t=>Math.min(1,Math.max(0,t)),mix=(a,b,t)=>a+(b-a)*t;
const blend=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
function noise(x,y){
 const i=Math.floor(x),j=Math.floor(y),a=(j&1023)<<10,b=((j+1)&1023)<<10,k=i&1023,l=(i+1)&1023;
 let f=x-i,g=y-j;f*=f*(3-2*f);g*=g*(3-2*g);
 return mix(mix(grid[a+k],grid[a+l],f),mix(grid[b+k],grid[b+l],f),g)
}
function fract(x,y,n=6){
 let v=0,weight=.51;
 for(let i=0;i<n;i++){v+=weight*noise(x,y);const xx=x*1.73-y*1.09;y=y*1.73+x*1.09;x=xx;weight*=.51}
 return v
}
function rgb(c,grain=1.15){
 const g=(random()+random()-1)*grain;
 return Math.max(0,Math.min(255,c[0]+g+.5))|Math.max(0,Math.min(255,c[1]+g+.5))<<8|Math.max(0,Math.min(255,c[2]+g+.5))<<16|0xff000000
}
const sun=1330,sy=345;
function sky(){
 const data=new Int32Array(1920*1080);
 for(let y=0;y<1080;y++)for(let x=0;x<1920;x++){
  const h=clamp(y/545),r=Math.hypot(x-sun,y-sy);
  let c=h<.54?blend([31,83,116],[154,182,191],h/.54):blend([154,182,191],[255,190,128],(h-.54)/.46);
  const f=fract(x/420+3,y/65-.00011*x+12,7);
  const mask=clamp((f-.47)*5)*clamp((540-y)/155);
  c=blend(c,blend([254,205,155],[105,117,150],clamp((f-.48)*4.1)),.68*mask);
  c=blend(c,[255,193,130],clamp(.97*Math.exp(-r*r/440000))*.82);
  c=blend(c,[255,238,176],Math.min(1,1.10*Math.exp(-r/210)+.28*Math.exp(-r/550)));
  c=blend(c,[255,255,230],clamp(.52*Math.exp(-Math.max(0,r-60)/29)+clamp(62-r)));
  data[y*1920+x]=rgb(c)
 }
 return data
}
const layers=[
 // horizontal speed in quarter-pixels/frame, crop top, base profile, peak relief, depth, roughness, rock, sunlit rock, shade snow, sunlight, fog, snow height
 [0,0,[],0,0,0],
 [1,210,[[0,460],[310,345],[500,475],[870,435],[980,495],[1220,480],[1410,505],[1650,380],[1910,416],[2300,365]],340,137,.55,[90,98,133],[246,159,107],[174,167,178],[255,222,162],.58,510],
 [2,95,[[0,400],[160,295],[265,350],[444,181],[546,290],[605,270],[875,509],[1090,470],[1430,625],[1830,365],[1995,390],[2090,265],[2300,441]],500,268,1.05,[42,63,99],[174,99,71],[139,155,180],[255,202,145],.2,435],
 [4,325,[[0,495],[310,440],[580,590],[865,595],[1240,745],[1510,655],[1710,600],[1850,625],[2130,440],[2240,480],[2620,348]],450,206,.96,[32,62,87],[137,85,61],[113,142,163],[255,183,116],.22,430],
 [8,499,[[0,520],[405,615],[670,705],[1030,755],[1260,850],[1750,783],[1940,670],[2220,610],[2480,723],[2890,685],[3270,564]],359,113,.65,[25,59,78],[55,69,75],[125,144,139],[222,179,125],.15,270],
 [16,684,[[0,776],[490,860],[970,970],[1340,975],[1780,853],[2070,848],[2460,707],[2690,824],[3130,856],[3690,1010],[4100,840],[4520,779]],287,77,.44,[14,40,55],[29,50,60],[76,81,94],[90,94,90],.09,200],
 [32,802,[[0,976],[400,950],[1020,1120],[1700,1150],[2150,1040],[2570,996],[2990,1010],[3500,1170],[3970,1090],[4450,1140],[5150,1010],[5680,987],[6100,1120],[6950,1020]],255,44,.45,[9,26,37],[13,36,40],[45,51,62],[64,74,72],.02,150]
];
function profile(points,x){
 let i=1;while(i<points.length-1&&points[i][0]<x)i++;
 const [x0,a]=points[i-1],[x1,b]=points[i];return mix(a,b,clamp((x-x0)/(x1-x0)))
}
function mountain(j,w,top,data){
 const [speed,,points,drop,steps,rough,rock,light,shade,snow,haze,line]=layers[j];
 const H=1080-top,ground=new Float32Array((steps+1)*w),outline=new Float32Array(w).fill(1500);
 for(let z=0;z<=steps;z++){
  const u=z/steps;
  for(let x=0;x<w;x++){
   const f=fract(x/203+5*j,17*j+u*1.7,7),warp=(f-.5)*rough;
   const xx=x+warp*79+u*174;
   const fault=1-Math.abs(fract(xx/87+17*j,u*1.23,6)-.5)*2;
   const peak=profile(points,xx);
   const y=peak+u*drop+warp*(j>3?66:149)+rough*((fault-.8)*(j>3?15:58)+(fract(xx/34,u*8.5,5)-.5)*(j>3?6:18));
   ground[z*w+x]=y;outline[x]=Math.min(outline[x],y);
  }
 }
 const fog=[255,181,124];
 for(let x=0;x<w;x++){
  const sunlight=Math.exp(-Math.pow((x-speed*75-sun)/620,2));
  const skyTint=blend([165,177,187],fog,sunlight*.88);
  let last=H,lastColor;
  for(let z=steps;z>=0;z--){
   const k=z*w+x,y=Math.max(0,Math.floor(ground[k]-top));if(y>=last&&z!==steps)continue;
   const slope=(ground[k+(x+1<w?1:0)]-ground[k-(x?1:0)])*.5;
   const g=(ground[Math.min(steps,z+1)*w+x]-ground[Math.max(z-1,0)*w+x])*.5;
   const norm=Math.sqrt(1+slope*slope+.3*g*g);
   const face=(x>sun+speed*75?-slope:slope)/norm;
   const l=clamp((face-.04)*1.6+.03);
   const sunlit=clamp(.02+.98*l);
   const h=ground[k],frost=clamp(.65+(line-h)*.009+(1/norm-.49)*1.37+(noise(x/5,z/3)-.5)*.45);
   const rockFace=blend(rock,light,sunlit);
   let c=blend(rockFace,blend(shade,snow,clamp((l+.075)*1.2)),frost);
   const mist=(j>=4?.22:1)*clamp((h-(j===2?320:j===3?595:700))/395)*.56;
   const air=clamp(haze+mist+sunlight*(j<4?.17:.09));
   c=blend(c,skyTint,air);
   if(z===steps)lastColor=c;
   for(let yy=last-1;yy>=y;yy--){
    const a=clamp((yy-y)/(last-y));
    const dust=(j>=4?.18:1)*clamp((yy+top-540)/290)*clamp(1-(j-3)*.27);
    const m=dust*clamp((fract(x/360,(yy+top)/53+12*j,4)-.32)*2.6)*.73;
    data[yy*w+x]=rgb(blend(blend(c,lastColor,a),blend([225,207,191],[255,205,145],sunlight),m),4)
   }
   lastColor=c;last=Math.min(y,last)
  }
 }
 if(j>=4){
  // Each conifer has its own crown, irregular tiers and a lit rim.
  const max=[0,0,0,0,13,40,151][j];
  for(let row=0;row<10;row++)for(let x=0;x<w;x+=.3+random()*max*.2){
   const root=outline[x|0]-top+row*max*.18+random()*max*.24;
   const height=max*(.24+random()*.82)*(1+row*.046);
   const tr=blend(rock,[5,19,28],.14+row*.065);
   const air=clamp(.27-j*.033+.13*Math.exp(-Math.pow((x-speed*75-sun)/440,2))-.006*row);
   const c=blend(tr,[155,153,139],air);
   const lean=random()*.06-.03;
   for(let y=0;y<height;y++){
    const yy=Math.floor(root-height+y);if(yy<0||yy>=H)continue;
    const f=y/height,wide=height*.14*Math.pow(f,.76)*(.6+random()*.38+.2*Math.sin(y*.7));
    const left=(x-wide+lean*y)|0,right=(x+wide*.78+lean*y)|0;
    for(let i=Math.max(0,left);i<=Math.min(w-1,right);i++){
     if(Math.abs(x-i)>wide*.5&&random()<.16)continue;
     const old=data[yy*w+i];
     const fade=old?clamp((yy-root+row*max*.18)/(max*1.6)):0;
     data[yy*w+i]=rgb(blend(c,[old&255,(old>>>8)&255,(old>>>16)&255],fade),2)
    }
   }
  }
  if(j<6){
   // Fade the lower slope into valley mist, varying the height across each ridge.
   for(let x=0;x<w;x++){
    const sunward=Math.exp(-Math.pow((x-speed*75-sun)/590,2));
    const fogColor=blend([129,160,177],[244,169,108],sunward*.65);
    for(let y=0;y<H;y++){
     const i=y*w+x,v=data[i];if(!v)continue;
     const d=y+top-outline[x];
     const wisp=fract(x/280+13*j,(y+top)/54,5);
     const depth=clamp((d+16)/(j===4?233:269));
     const air=depth*(.18+.6*wisp)*(j===4?1:.78);
     const forest=blend([v&255,(v>>>8)&255,(v>>>16)&255],j===4?[19,41,57]:[9,26,39],clamp(d/(max*1.8))*.86);
     data[i]=rgb(blend(forest,fogColor,air),4)
    }
   }
  }
 }
}
function generate(take){
 for(let j=0;j<layers.length;j++){
  const [speed,top]=layers[j],w=j===0?1920:1920+speed*150+2;
  const data=j===0?sky():new Int32Array(w*(1080-top));
  if(j)mountain(j,w,top,data);
  if(data.length>2360000)throw Error('Layer exceeds texture arena: '+data.length);
  take({speed,top,w,data},j)
 }
}
function build(dir){
 fs.mkdirSync(dir,{recursive:true});
 const meta=[];
 generate(({speed,top,w,data},j)=>{
  fs.writeFileSync(path.join(dir,'layer'+j+'.bin'),Buffer.from(data.buffer));
  meta.push({speed,top,w})
 });
 fs.writeFileSync(path.join(dir,'layers.json'),JSON.stringify(meta))
}
module.exports={build};
if(require.main===module)build(process.argv[2]);
