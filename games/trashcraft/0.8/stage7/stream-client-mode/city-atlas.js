/* Trashcraft stage6: original Yekaterinburg-inspired city pixel art.
   No imported art or game assets. Deterministic 16px/1m surface tiles.
   The original stage5 block ID mapping is retained. */
(function(root){
'use strict';
const TILE=16,COUNT=18,WIDTH=TILE*COUNT,HEIGHT=TILE;
const TILES=Object.freeze([
 {index:0,label:'Трава',color:'#688c49'},
 {index:1,label:'Трава / грань',color:'#887044'},
 {index:2,label:'Земля',color:'#88674b'},
 {index:3,label:'Уральский гранит',color:'#8b8984'},
 {index:4,label:'Тёмный камень',color:'#4b4d4d'},
 {index:5,label:'Дерево',color:'#806344'},
 {index:6,label:'Торец дерева',color:'#ad9464'},
 {index:7,label:'Листва',color:'#507247'},
 {index:8,label:'Исторический кирпич',color:'#aa6854'},
 {index:9,label:'Стекло / сталь',color:'#658c99'},
 {index:10,label:'Асфальт',color:'#464d50'},
 {index:11,label:'Служебная плитка',color:'#aeb2aa'},
 {index:12,label:'Бетон',color:'#999b93'},
 {index:13,label:'Светлая штукатурка',color:'#d6c7ab'},
 {index:14,label:'Фальцевая крыша',color:'#69777b'},
 {index:15,label:'Дорожная разметка',color:'#c3b99a'},
 {index:16,label:'Вода',color:'#3f778e'},
 {index:17,label:'Тёмный металл',color:'#303a3d'}
]);
const BLOCKS=Object.freeze({
 1:{label:'Трава',swatch:'#688c49',faces:[2,0,1,1,1,1]},
 2:{label:'Земля',swatch:'#88674b',faces:[2,2,2,2,2,2]},
 3:{label:'Гранит',swatch:'#8b8984',faces:[3,3,3,3,3,3]},
 4:{label:'Тёмный камень',swatch:'#4b4d4d',faces:[4,4,4,4,4,4]},
 5:{label:'Дерево',swatch:'#806344',faces:[6,6,5,5,5,5]},
 6:{label:'Листва',swatch:'#507247',faces:[7,7,7,7,7,7]},
 7:{label:'Кирпич',swatch:'#aa6854',faces:[8,8,8,8,8,8]},
 8:{label:'Окно',swatch:'#658c99',faces:[9,9,9,9,9,9]},
 9:{label:'Асфальт',swatch:'#464d50',faces:[10,10,10,10,10,10]},
 10:{label:'Бетон',swatch:'#999b93',faces:[12,12,12,12,12,12]},
 11:{label:'Светлый камень',swatch:'#d6c7ab',faces:[13,13,13,13,13,13]},
 12:{label:'Крыша',swatch:'#69777b',faces:[12,14,14,14,14,14]},
 13:{label:'Разметка',swatch:'#c3b99a',faces:[10,15,10,10,10,10]},
 14:{label:'Вода',swatch:'#3f778e',faces:[16,16,16,16,16,16]},
 15:{label:'Тёмный металл',swatch:'#303a3d',faces:[17,17,17,17,17,17]}
});
const mod=(n,m)=>((n%m)+m)%m;
function hash(x,y,k){
 // periodic coordinates; deterministic even when called out of tile range
 let a=(Math.imul(mod(x,16)+31,374761393)^Math.imul(mod(y,16)+47,668265263)^Math.imul(k+3,1274126177))|0;
 a=Math.imul(a^(a>>>13),1274126177);
 return ((a^(a>>>16))>>>0)/4294967296;
}
function rgb(base,n){return base.map(v=>Math.max(0,Math.min(255,Math.round(v+n))))}
function grain(x,y,k,amp){return (hash(x,y,k)-.5)*amp;}
function pixel(k,x,y){
 x=mod(x,TILE);y=mod(y,TILE);
 let base,n=grain(x,y,k,12),r=hash(x,y,k);
 switch(k){
 case 0: { // meadow: clustered foliage, no neon green
  const patch=hash(Math.floor(x/2)*2,Math.floor(y/2)*2,k+41);
  base=patch>.58?[113,148,75]:patch<.25?[78,110,56]:[96,130,61];
  n+=r>.92?12:0; break;
 }
 case 1: {
  base=[132,102,66];
  const edge=13+Math.floor(hash(Math.floor(x/2)*2,0,k+71)*2);
  if(y>=edge){base=[94,131,62];n+=5;}
  else if(y<edge-1&&r>.9)n-=18;
  break;
 }
 case 2: {
  base=r>.92?[108,86,67]:[132,102,74];n+=grain(x,y,k+7,9);break;
 }
 case 3: { // granite paving natural subdued pink-gray mineral mix
  base=r<.10?[112,105,100]:r>.90?[167,162,153]:[136,130,123];
  // broad periodic 2x2 mineral flecks, not baked shadows
  n+=grain(x&14,y&14,k+19,10); break;
 }
 case 4: {base=[71,76,75];n+=r>.94?22:r<.05?-14:0;break;}
 case 5: { // weathered wood grain flowing vertically
  base=[128,96,62];n+=grain(x,0,k+13,18);if(x%4===0)n-=8;
  if(r>.97)n+=16;break;
 }
 case 6: { // stylized end rings
  let a=Math.max(Math.abs(x-7.5),Math.abs(y-7.5));
  base=[168,137,88];n+=(Math.floor(a)%3===0?-18:9);break;
 }
 case 7: {
  const patch=hash(x&14,y&14,k+17);
  base=patch>.68?[104,139,78]:patch<.22?[58,88,51]:[78,111,61];n+=r<.12?-10:0;break;
 }
 case 8: { // pre-revolution brickwork: 4 two-pixel-grout rows offset half
  const row=Math.floor(y/4),shift=(row&1)*4;
  const seam=mod(x+shift,8);
  if(y%4===0||seam===0){base=[106,103,92];n*=.4;}
  else {
   const tint=hash(Math.floor(mod(x+shift,16)/8)*8,row,k+33);
   base=tint>.66?[155,79,61]:tint<.33?[184,111,85]:[170,93,72];
   if(y%4===3)n+=7;if(seam===7)n-=5;
  }break;
 }
 case 9: { // framed sky-facing glazing, every block is 1 m panel
  if(x===0||y===0||x===15||y===15){base=[53,68,73];n*=.6;}
  else if(x===1||y===14){base=[100,139,151];n*=.3;}
  else{
   base=[84,121,136];n*=.3;
   if(mod(x-y,16)===3||mod(x-y,16)===4)n+=20;
   else if(y>10)n+=7;else if(y<4)n-=8;
  }break;
 }
 case 10:{ // asphalt aggregate, neutral low contrast
  base=[67,72,74];n=grain(x,y,k,13);
  if(r>.96)n+=19;if(r<.035)n-=15;break;
 }
 case 11:{base=[162,170,161];n*=.6;if(x===0||y===0)n-=16;break;}
 case 12:{ // precast concrete, faint capillary flecks
  base=[151,151,142];n=grain(x,y,k,14);
  if(r>.96)n-=20;else if(r<.02)n+=11;
  n+=grain(x&12,y&12,k+13,7);break;
 }
 case 13:{ // historical pale lime plaster and sandstone variation
  base=[213,200,176];n=grain(x,y,k,8)+grain(x&12,y&12,k+13,9);
  if(r>.965)n-=12;break;
 }
 case 14:{ // graphite standing-seam roof, narrow seams aligned across blocks
  base=[94,109,113];n=grain(x,y,k,8);
  if(x%8===0)n-=28;else if(x%8===1)n+=16;
  n+=grain(x,0,k+21,7);break;
 }
 case 15:{ // 16cm road stripe width at 1m scale
  base=pixel(10,x,y);n=0;
  if(x===7||x===8||x===9){
   base=[218,207,175];n=grain(x,y,k,12);if(r>.94)n-=25;
  }break;
 }
 case 16:{ // calm Iset water, opaque visual tile by current renderer
  base=[57,110,135];n=grain(x,y,k,6);
  const rip=mod(y+Math.round(1.6*Math.sin(2*Math.PI*x/16)),8);
  if(rip===2||rip===3)n+=12;
  else if(rip===6)n-=7;break;
 }
 case 17:{ // powdercoat architectural steel
  base=[46,57,62];n=grain(x,y,k,6);
  if(x===0||y===0)n-=12;
  if(x===1||y===15)n+=9;
  if(x===2&&y===2||x===13&&y===13)n+=25;break;
 }
 default:base=[160,170,160];n=0;break;
 }
 return rgb(base,n);
}
function pixels(){
 const a=new Uint8Array(WIDTH*HEIGHT*4);
 for(let k=0;k<COUNT;k++)for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
  const p=4*(y*WIDTH+k*TILE+x),c=pixel(k,x,y);
  a[p]=c[0];a[p+1]=c[1];a[p+2]=c[2];a[p+3]=255;
 }
 return a;
}
function tileId(v,d){const q=BLOCKS[v];return q&&d>=0&&d<6?q.faces[d]:11;}
function uv(tile,u,v){return [(tile*TILE+.1+u*(TILE-.2))/WIDTH,(.1+v*(TILE-.2))/HEIGHT];}
function makeAtlas(THREE){
 const t=new THREE.DataTexture(pixels(),WIDTH,HEIGHT,THREE.RGBAFormat,THREE.UnsignedByteType);
 t.magFilter=THREE.NearestFilter;t.minFilter=THREE.NearestFilter;t.generateMipmaps=false;
 t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t;
}
const api={TILE,COUNT,WIDTH,HEIGHT,TILES,BLOCKS,pixel,pixels,tileId,uv,makeAtlas};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.TRASHCITY_ART=api;
})(typeof globalThis!=='undefined'?globalThis:this);

