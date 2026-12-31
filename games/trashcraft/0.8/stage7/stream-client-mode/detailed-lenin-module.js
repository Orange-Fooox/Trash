/* Original visual-only landmark. Load detailed-lenin.json as data.
 * Caller owns lifecycle. NEVER use renderBlock for physics/edit/raycast/save.
 * On intact availability transition, dirty/re-render affected sections and
 * their six adjacent sections BEFORE rendering; otherwise show coarse only.
 */
(function(root){
'use strict';
const dirs=[[0,-1,0],[0,1,0],[0,0,-1],[0,0,1],[-1,0,0],[1,0,0]];
const corners=[[[0,0,1],[0,0,0],[1,0,0],[1,0,1]],[[0,1,0],[0,1,1],[1,1,1],[1,1,0]],[[1,0,0],[0,0,0],[0,1,0],[1,1,0]],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],[[1,0,1],[1,0,0],[1,1,0],[1,1,1]]];
const palette=[[.37,.30,.23],[.45,.36,.28],[.30,.245,.19]];
const key=(x,y,z)=>x+','+y+','+z;
function prepare(data){
 if(!data||data.schema!=='trashcraft-original-landmark-visual-1'||data.metersPerVoxel!==.1||data.voxelCount!==7040||data.coarseFigureCells.length!==37||data.pedestalCapCells.length!==9||data.origin.join(',')!=='-371.5,15.2,199.5')throw Error('Invalid exact detail metadata');
 const raw=Uint8Array.from(atob(data.dataBase64),c=>c.charCodeAt(0)), signed=new Int8Array(raw.buffer);if(raw.length!==data.voxelCount*4)throw Error('Detail voxel byte count');
 const cells=new Map(),coarse=new Set();for(let q of data.coarseFigureCells){if(q[3]!==15)throw Error('Invalid owner');coarse.add(key(...q.slice(0,3)));}
 if(coarse.size!==37)throw Error('Duplicated owner');for(let i=0;i<signed.length;i+=4){let x=signed[i],y=signed[i+1],z=signed[i+2],mat=signed[i+3];if(y<0||y>=60||mat<1||mat>3||cells.has(key(x,y,z)))throw Error('Invalid detail voxel');cells.set(key(x,y,z),[x,y,z,mat]);}
 const positions=[],normals=[],colors=[],indices=[];
 for(const [x,y,z,m] of cells.values())for(let d=0;d<6;d++){
  let n=dirs[d];if(cells.has(key(x+n[0],y+n[1],z+n[2])))continue;
  let i=positions.length/3;
  for(let c of corners[d]){positions.push((x+c[0])*.1,(y+c[1])*.1,(z+c[2])*.1);normals.push(...n);colors.push(...palette[m-1]);}
  indices.push(i,i+1,i+2,i,i+2,i+3);
 }
 if(indices.length!==9052*3)throw Error('Unexpected detailed geometry');
 const required=[...data.coarseFigureCells,...data.pedestalCapCells];
 function intact(block){return required.every(([x,y,z,id])=>block(x,y,z)===id);}
 function renderBlock(block,enabled,x,y,z){const b=block(x,y,z);return enabled&&b===15&&coarse.has(key(x,y,z))?0:b;}
 // Affected chunks and Y sections, plus adjacent sections (hidden owners affect their faces).
 const sectionKeys=new Set();for(const [x,y,z] of data.coarseFigureCells){const sx=Math.floor(x/16),sy=Math.floor(y/16),sz=Math.floor(z/16);
  for(const [dx,dy,dz] of [[0,0,0],...dirs])if(sy+dy>=0&&sy+dy<8)sectionKeys.add(key(sx+dx,sz+dz,sy+dy));}
 function build(THREE){
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeBoundingSphere();
  const bronze=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,metalness:.28,roughness:.67});const figure=new THREE.Mesh(g,bronze);figure.position.set(...data.origin);
  const cap=new THREE.Mesh(new THREE.BoxGeometry(...data.cap.size),new THREE.MeshStandardMaterial({color:0x85827d,roughness:.88,metalness:0}));cap.position.set(...data.cap.center);
  const group=new THREE.Group();group.name='Original detailed Lenin visual only';group.add(figure,cap);group.visible=false;
  return {group,dispose(){g.dispose();bronze.dispose();cap.geometry.dispose();cap.material.dispose();}};
 }
 return {intact,renderBlock,build,sectionKeys:[...sectionKeys],positions,normals,colors,indices,required};
}
root.TRASH_LENIN_DETAIL={prepare};
if(typeof module!=='undefined')module.exports={prepare};
})(globalThis);
