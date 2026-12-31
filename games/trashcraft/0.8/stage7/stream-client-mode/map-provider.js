// Optional map hook: one signed chunk's full 32768 material IDs in section order.
function rasterProvider(data){
 if(!data)return null;
 const raw=data.tiles||data.chunks||[data],tiles=[];
 for(const t of raw){
  const width=t.width??256,depth=t.depth??256,height=t.height??128,nx=width/16,nz=depth/16;
  const cx=t.originChunkX??((t.tx??0)*16),cz=t.originChunkZ??((t.tz??0)*16);
  if(!Number.isInteger(nx)||nx<1||!Number.isInteger(nz)||nz<1||height!==128||!Number.isInteger(cx)||!Number.isInteger(cz)||!Array.isArray(t.sections))throw Error('Неподдерживаемая разметка карты');
  const table=new Map();for(const section of t.sections){if(!Number.isInteger(section.id)||section.id<0||section.id>=nx*nz*8||typeof section.rle!=='string'||table.has(section.id))throw Error('Неверная секция карты');table.set(section.id,section.rle)}
  tiles.push({cx,cz,nx,nz,table});
 }
 return async(cx,cz)=>{
  const t=tiles.find(t=>cx>=t.cx&&cx<t.cx+t.nx&&cz>=t.cz&&cz<t.cz+t.nz);if(!t)return null;
  let out=new Uint16Array(32768),base=(cx-t.cx)+(cz-t.cz)*t.nx;
  for(let sy=0;sy<8;sy++){
   let rle=t.table.get(base+t.nx*t.nz*sy);if(rle==null)continue;
   let bytes=Uint8Array.from(atob(rle),c=>c.charCodeAt(0)),dv=new DataView(bytes.buffer),pos=0;
   if(bytes.length%4)throw Error('RLE секция: длина');
   for(let i=0;i<bytes.length;i+=4){let v=dv.getUint16(i,true),n=dv.getUint16(i+2,true);if(n<1||pos+n>4096)throw Error('RLE секция: диапазон');out.fill(v,sy*4096+pos,sy*4096+pos+n);pos+=n}
   if(pos!==4096)throw Error('RLE секция: неполная');
  }
  return out;
 };
}
