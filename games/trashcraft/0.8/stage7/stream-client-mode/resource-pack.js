/* Local-only user-supplied ZIP/JAR block texture importer.
   No bundled third-party assets, network requests, sounds, models, or script execution. */
(function(root){'use strict';
const MAX_ARCHIVE=64*1024*1024,MAX_ENTRY=8*1024*1024,MAX_TOTAL=24*1024*1024,MAX_ENTRIES=24000;
const NAMES=Object.freeze({
 0:['grass_block_top','grass_top'],1:['grass_block_side','grass_side'],2:['dirt'],3:['granite','stone'],4:['bedrock'],
 5:['oak_log','log_oak'],6:['oak_log_top','log_oak_top'],7:['oak_leaves','leaves_oak'],8:['bricks','brick'],9:['glass'],
 10:['black_concrete','gray_concrete','concrete_gray'],11:['smooth_stone','stone'],12:['gray_concrete','concrete_gray'],
 13:['sandstone','white_terracotta','sandstone_normal'],14:['weathered_copper','oxidized_copper','gray_wool'],
 16:['water_still','water'],17:['iron_block','black_concrete']
}); // custom road marking 15 deliberately retains project-original art.
const bad=m=>{throw Error('Texture pack: '+m)};
const u16=(d,p)=>d.getUint16(p,true),u32=(d,p)=>d.getUint32(p,true);
function crc32(b){let c=0xffffffff;for(let x of b){c^=x;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function pathSafe(s){return s.length<=512&&s.length>0&&!s.includes('\\')&&!s.startsWith('/')&&!s.includes(':')&&!s.includes('\0')&&!s.split('/').some(x=>x==='..'||x==='.') }
function parseZip(buffer){
 const bytes=new Uint8Array(buffer),d=new DataView(buffer);if(bytes.length<22||bytes.length>MAX_ARCHIVE)bad('размер архива превышает предел 64 МБ');
 let e=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(d,i)===0x06054b50&&i+22+u16(d,i+20)===bytes.length){e=i;break;}if(e<0)bad('не найден конец ZIP');
 const count=u16(d,e+10),size=u32(d,e+12),start=u32(d,e+16);
 if(u16(d,e+4)||u16(d,e+6)||u16(d,e+8)!==count||count===65535||size===0xffffffff||start===0xffffffff)bad('ZIP64 или многотомный архив не поддерживается');
 if(count>MAX_ENTRIES||start+size>e||start>bytes.length)bad('недопустимый каталог файлов');
 const index=new Map,decoder=new TextDecoder('utf-8',{fatal:true});let p=start;
 for(let i=0;i<count;i++){
  if(p+46>start+size||u32(d,p)!==0x02014b50)bad('повреждён центральный каталог');
  const flags=u16(d,p+8),method=u16(d,p+10),crc=u32(d,p+16),compressed=u32(d,p+20),length=u32(d,p+24),nl=u16(d,p+28),xl=u16(d,p+30),cl=u16(d,p+32),disk=u16(d,p+34),local=u32(d,p+42);
  let q=p+46+nl+xl+cl;if(q>start+size)bad('повреждена запись ZIP');
  let name;try{name=decoder.decode(bytes.subarray(p+46,p+46+nl));}catch{p=q;continue;}
  // Never unpack arbitrary directories or scripts. Index PNG only in allowed block path.
  if(pathSafe(name)&&/^assets\/[^/]+\/textures\/(?:block|blocks)\/[^/]+\.png$/i.test(name)){
   if(index.has(name))bad('дублирующее имя текстуры');
   index.set(name,{name,flags,method,crc,compressed,length,local,disk});
  }p=q;
 }
 if(p!==start+size)bad('несовпадение размера каталога');
 return {bytes,d,index,start};
}
async function inflateBounded(input,expected){
 if(typeof DecompressionStream==='undefined')bad('браузер не поддерживает DEFLATE');
 const reader=new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
 const chunks=[];let total=0;try{while(true){const q=await reader.read();if(q.done)break;total+=q.value.length;if(total>expected||total>MAX_ENTRY){await reader.cancel();bad('распакованный размер превышает предел');}chunks.push(q.value);}}finally{reader.releaseLock();}
 if(total!==expected)bad('не совпадает размер распакованного файла');
 const out=new Uint8Array(total);let p=0;for(let q of chunks){out.set(q,p);p+=q.length;}return out;
}
async function readZipEntry(zip,entry){
 if(entry.flags&1||entry.flags&0x40||entry.flags&0x2000)bad('зашифрованные файлы не поддерживаются');
 if(entry.disk||![0,8].includes(entry.method)||entry.length>MAX_ENTRY||entry.compressed>MAX_ENTRY||entry.length===0)bad('неподдерживаемый метод или размер файла');
 const {d,bytes,start}=zip,p=entry.local;if(p+30>start||u32(d,p)!==0x04034b50)bad('повреждён локальный заголовок');
 const fl=u16(d,p+6),method=u16(d,p+8),nl=u16(d,p+26),xl=u16(d,p+28),pos=p+30+nl+xl;
 if(fl!==entry.flags||method!==entry.method||pos+entry.compressed>start)bad('расхождение заголовков ZIP');
 let name;try{name=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(p+30,p+30+nl))}catch{bad('неверное имя файла')}
 if(name!==entry.name)bad('расхождение имени ZIP');
 const raw=bytes.subarray(pos,pos+entry.compressed);
 const out=entry.method===0?raw.slice():await inflateBounded(raw,entry.length);
 if(out.length!==entry.length||crc32(out)!==entry.crc)bad('контрольная сумма PNG не совпала');
 return out;
}
function pngSize(bytes){
 if(bytes.length<24||![137,80,78,71,13,10,26,10].every((v,i)=>v===bytes[i])||String.fromCharCode(...bytes.subarray(12,16))!=='IHDR')bad('ожидается PNG');
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),w=d.getUint32(16),h=d.getUint32(20);
 if(w<1||h<1||w>1024||h>4096||w*h>4194304||h%w!==0)bad('нужна квадратная PNG или вертикальная полоса кадров (до 1024×4096)');
 return {w,h};
}
async function decodePNG(bytes,tileSize){
 const {w,h}=pngSize(bytes);
 if(typeof createImageBitmap!=='function')bad('PNG декодер браузера недоступен');
 const bmp=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
 try{
  if(bmp.width!==w||bmp.height!==h)bad('несовпадение размеров PNG');
  const c=typeof OffscreenCanvas==='function'?new OffscreenCanvas(tileSize,tileSize):document.createElement('canvas');
  c.width=tileSize;c.height=tileSize;const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)bad('Canvas недоступен');
  ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,tileSize,tileSize);ctx.drawImage(bmp,0,0,w,w,0,0,tileSize,tileSize);
  return {data:ctx.getImageData(0,0,tileSize,tileSize).data,multiframe:h!==w,sourceSize:[w,h]};
 }finally{bmp.close();}
}
function resolve(index,names){
 for(const name of names)for(const dir of ['block','blocks'])for(const ns of ['minecraft']){const p='assets/'+ns+'/textures/'+dir+'/'+name+'.png';if(index.has(p))return index.get(p);}
 return null;
}
async function importLocalFile(file,art,{decode=decodePNG}={}){
 if(!file||typeof file.arrayBuffer!=='function'||typeof file.size!=='number'||file.size<22||file.size>MAX_ARCHIVE)bad('выберите локальный ZIP/JAR до 64 МБ');
 if(file.name&&!/\.(zip|jar)$/i.test(file.name))bad('поддерживаются только ZIP/JAR');
 if(!art||art.TILE!==16||art.COUNT!==18||typeof art.pixels!=='function')bad('атлас Trashcraft несовместим');
 const zip=parseZip(await file.arrayBuffer()),result=art.pixels(),report={source:file.name||'local archive',imported:[],fallback:[],skipped:[],unsupported:['models','entities','audio/music','scripts','animations beyond first PNG frame','custom road marking'],network:false,persistent:false};
 const decoded=new Map;let total=0;
 for(const [key,names] of Object.entries(NAMES)){
  const idx=Number(key),entry=resolve(zip.index,names);
  if(!entry){report.fallback.push({tile:idx,reason:'missing'});continue;}
  try{
   let tex=decoded.get(entry.name);
   if(!tex){if(total+entry.length>MAX_TOTAL)bad('лимит выбранных PNG 24 МБ');total+=entry.length;let b=await readZipEntry(zip,entry);pngSize(b);tex=await decode(b,art.TILE);if(!tex||tex.data.length!==art.TILE*art.TILE*4)bad('неверный формат декодера');decoded.set(entry.name,tex);}
   // Source image top-left convention -> atlas lower-left row. World stays opaque.
   for(let y=0;y<art.TILE;y++)for(let x=0;x<art.TILE;x++){
    const src=4*((art.TILE-1-y)*art.TILE+x),dst=4*(y*art.WIDTH+idx*art.TILE+x),a=tex.data[src+3]/255;
    for(let c=0;c<3;c++)result[dst+c]=Math.round(tex.data[src+c]*a+result[dst+c]*(1-a));result[dst+3]=255;
   }
   report.imported.push({tile:idx,path:entry.name,sourceSize:tex.sourceSize,animatedFirstFrameOnly:!!tex.multiframe});
  }catch(e){report.fallback.push({tile:idx,reason:String(e.message||e)});report.skipped.push(entry.name);}
 }
 report.fallback.push({tile:15,reason:'project-specific marking'});return {pixels:result,report};
}
function applyToDataTexture(texture,pack,art){
 if(!texture||!pack||!pack.pixels||texture.image.width!==art.WIDTH||texture.image.height!==art.HEIGHT||pack.pixels.length!==art.WIDTH*art.HEIGHT*4)bad('несовместимый DataTexture');
 texture.image.data.set(pack.pixels);texture.needsUpdate=true;return pack.report;
}
const api={NAMES,MAX_ARCHIVE,MAX_ENTRY,parseZip,readZipEntry,pngSize,crc32,importLocalFile,applyToDataTexture};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TRASHCRAFT_RESOURCE_PACK=api;
})(typeof globalThis!=='undefined'?globalThis:this);

