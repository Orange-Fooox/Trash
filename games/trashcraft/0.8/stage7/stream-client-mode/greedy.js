function greedySection(block,origin,dirs,corners,tileId,faceLight){
 const positions=[],normals=[],uv=[],colors=[],tiles=[],indices=[];
 let unitFaces=0,quads=0;
 for(let d=0;d<6;d++){
  const n=dirs[d],c=corners[d],axis=n.findIndex(x=>x!==0),U=c[1].map((x,i)=>x-c[0][i]),V=c[3].map((x,i)=>x-c[0][i]),uAxis=U.findIndex(x=>x!==0),vAxis=V.findIndex(x=>x!==0);
  const mask=new Int16Array(256),p=origin.slice();
  for(let plane=0;plane<16;plane++){
   mask.fill(-1);p[axis]=origin[axis]+plane;
   for(let j=0;j<16;j++)for(let i=0;i<16;i++){
    p[uAxis]=origin[uAxis]+i;p[vAxis]=origin[vAxis]+j;
    const v=block(...p);if(v&&!block(p[0]+n[0],p[1]+n[1],p[2]+n[2])){mask[i+16*j]=tileId(v,d);unitFaces++}
   }
   for(let j=0;j<16;j++)for(let i=0;i<16;i++){
    const tile=mask[i+16*j];if(tile<0)continue;
    let w=1,h=1;while(i+w<16&&mask[i+w+16*j]===tile)w++;
    outer:while(j+h<16){for(let k=0;k<w;k++)if(mask[i+k+16*(j+h)]!==tile)break outer;h++}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)mask[i+x+16*(j+y)]=-1;
    const a=origin.slice();a[axis]+=plane;a[uAxis]+=i+(U[uAxis]<0?w-1:0);a[vAxis]+=j+(V[vAxis]<0?h-1:0);
    for(let k=0;k<3;k++)a[k]+=c[0][k];
    const base=positions.length/3;
    for(const [u,v] of [[0,0],[w,0],[w,h],[0,h]]){
     positions.push(...a.map((x,k)=>x+U[k]*u+V[k]*v));normals.push(...n);uv.push(u,v);tiles.push(tile);colors.push(faceLight[d],faceLight[d],faceLight[d]);
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);quads++;
   }
  }
 }
 return {positions,normals,uv,colors,tiles,indices,unitFaces,quads};
}
function makeGreedyMaterial(atlasTexture){
 const m=new MeshLambertMaterial({map:atlasTexture,vertexColors:true});
 m.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float atlasTile; varying float vAtlasTile; varying vec3 vVoxelPosition; varying vec3 vVoxelNormal;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nvAtlasTile=atlasTile; vVoxelPosition=position; vVoxelNormal=normal;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vAtlasTile; varying vec3 vVoxelPosition; varying vec3 vVoxelNormal;')
   .replace('#include <map_fragment>',`#ifdef USE_MAP
     vec2 repeatUv=fract(vMapUv);
     vec2 atlasUv=vec2((vAtlasTile*16.0+0.1+repeatUv.x*15.8)/288.0,(0.1+repeatUv.y*15.8)/16.0);
     vec4 sampledDiffuseColor=texture2D(map,atlasUv);
     diffuseColor*=sampledDiffuseColor;
    #endif`)
   .replace('#include <color_fragment>',`#include <color_fragment>
     ivec3 bp=ivec3(floor(vVoxelPosition-vVoxelNormal*0.001));
     uint a=(uint(bp.x+17)*374761393u)^(uint(bp.z+29)*668265263u)^(uint(bp.y+1)*1274126177u);
     a=(a^(a>>13u))*1274126177u;
     float blockShade=float(a^(a>>16u))/4294967296.0;
     diffuseColor.rgb*=0.93+0.07*blockShade;`);
 };
 m.customProgramCacheKey=()=> 'stage6-greedy-repeat-atlas-shade-v1';
 return m;
}


