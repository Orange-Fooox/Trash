/* Trashcraft original first-person block/hand animation and water atlas motion.
   Independent module, no Mojang assets, no gameplay/physics/mesh mutation. */
(function(root){'use strict';
const SWING_DUR={break:.32,place:.25};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const FACE_D=[5,4,1,0,3,2]; // BoxGeometry +X,-X,+Y,-Y,+Z,-Z to engine dirs
function check(t,name){if(!t)throw Error('Trashcraft visual polish: '+name);}
function createRig(THREE,{scene,camera,atlas,atlasArt,selected=1}){
 check(scene&&camera&&atlas&&atlasArt,'missing scene/camera/atlas');
 const rig=new THREE.Group();rig.name='Trashcraft cosmetic first-person';rig.renderOrder=1000;
 // Camera-local visual only. World scene/camera selection remains unchanged.
 // Ensure a parentless camera participates in scene traversal; do not detach existing parents.
 if(!camera.parent)scene.add(camera);
 camera.add(rig);
 const handMat=new THREE.MeshBasicMaterial({color:0xb78564,depthTest:false,depthWrite:false,vertexColors:true});
 const sleeveMat=new THREE.MeshBasicMaterial({color:0x465d62,depthTest:false,depthWrite:false,vertexColors:true});
 const heldMat=new THREE.MeshBasicMaterial({map:atlas,depthTest:false,depthWrite:false,vertexColors:true});
 function shadeGeo(g, shades){
  let out=new Float32Array(g.attributes.position.count*3);
  for(let i=0;i<6;i++){let x=shades[i];for(let j=0;j<4;j++)out.fill(x,(4*i+j)*3,(4*i+j)*3+3)}
  g.setAttribute('color',new THREE.BufferAttribute(out,3));return g;
 }
 const arm= new THREE.Group();arm.name='Cosmetic arm';rig.add(arm);
 const sleeve=new THREE.Mesh(shadeGeo(new THREE.BoxGeometry(.21,.36,.20),[.84,.70,1,.60,.88,.77]),sleeveMat);
 sleeve.position.set(.08,-.16,.10);sleeve.renderOrder=1001;sleeve.frustumCulled=false;arm.add(sleeve);
 const hand=new THREE.Mesh(shadeGeo(new THREE.BoxGeometry(.205,.23,.205),[.86,.76,1,.60,.90,.79]),handMat);
 hand.position.set(.025,.075,-.015);hand.renderOrder=1002;hand.frustumCulled=false;arm.add(hand);
 const hold=new THREE.Mesh(shadeGeo(new THREE.BoxGeometry(.25,.25,.25),[.82,.73,1,.60,.88,.79]),heldMat);
 hold.position.set(-.058,.235,-.035);hold.rotation.set(.12,-.28,.12);hold.renderOrder=1003;hold.frustumCulled=false;arm.add(hold);
 // UV buffer keeps one held block with real selected tile face mapping.
 const srcUV=Array.from(hold.geometry.attributes.uv.array);
 let current=-1,phase=0,walk=0,elapsed=0,swing=1,swingKind='break',lastPos=null,disposed=false,visible=false;
 function setSelected(v){
  v=Number(v);
  if(!Number.isInteger(v)||!atlasArt.BLOCKS[v])v=1;
  if(v===current)return;
  const u=hold.geometry.attributes.uv;
  for(let f=0;f<6;f++){
   const tile=atlasArt.tileId(v,FACE_D[f]);
   for(let j=0;j<4;j++){
    let i=f*4+j,[a,b]=atlasArt.uv(tile,srcUV[2*i],srcUV[2*i+1]);u.setXY(i,a,b);
   }
  }
  u.needsUpdate=true;current=v;
 }
 function triggerSwing(kind='break'){if(disposed)return;swingKind=kind==='place'?'place':'break';swing=0;}
 function update(dt,{active=true,position=null,selected=current}={}){
  if(disposed)return;dt=clamp(Number(dt)||0,0,.10);elapsed+=dt;rig.visible=visible=!!active;
  setSelected(selected);
  if(!active){lastPos=null;walk=0;swing=1;return;}
  let travel=0;
  if(Array.isArray(position)&&position.length>=3&&position.every(Number.isFinite)){
   if(lastPos)travel=Math.hypot(position[0]-lastPos[0],position[2]-lastPos[2]);
   lastPos=position.slice(0,3);
  }
  // A teleport or world reset cannot produce an excessive animation step.
  const speed=dt>0&&travel<1.5?travel/dt:0;
  const target=clamp(speed/3.3,0,1);walk+=(target-walk)*(1-Math.exp(-dt*12));
  phase+=dt*(3.8+walk*7.4);
  swing=clamp(swing+dt/SWING_DUR[swingKind],0,1);
  const arc=Math.sin(Math.PI*swing),pulse=arc*arc;
  const place=swingKind==='place';
  const side=Math.sin(phase)*.022*walk, bob=Math.cos(phase*2)*.024*walk;
  const breathe=Math.sin(elapsed*2.1)*.006;
  // Constant fraction of view under fixed 74-degree perspective. No camera bob.
  const anchor=Math.min(.33,Math.max(.12,.36*camera.aspect));
  rig.position.set(anchor+side-(place?.06:.13)*pulse,-.31+bob+breathe+(place?.04:.08)*arc,-.64+(place?.04:.12)*pulse);
  arm.rotation.set(-.34+(place?-.47:-1.06)*arc,.18+(place?-.10:-.43)*pulse,-.28+side*2+(place?.13:.44)*arc);
 }
 function state(){return {selected:current,swing,swingKind,walk,phase,visible,position:rig.position.toArray(),rotation:[arm.rotation.x,arm.rotation.y,arm.rotation.z]};}
 function dispose(){
  if(disposed)return;disposed=true;camera.remove(rig);for(const x of [sleeve,hand,hold])x.geometry.dispose();
  for(const m of [sleeveMat,handMat,heldMat])m.dispose();
  // Atlas belongs to world renderer. Do not dispose it; do not remove shared camera.
 }
 setSelected(selected);update(0,{active:false,selected});
 return {group:rig,arm,hold,setSelected,triggerSwing,update,state,dispose};
}
function addWaterMotion(material,{tile=16}={}){
 check(material&&Number.isInteger(tile),'missing greedy material / tile');
 const previous=material.onBeforeCompile,oldKey=material.customProgramCacheKey;
 const uni={value:0};let installed=false,patched=false,disposed=false,error=null;
 const hook=function(shader,renderer){
  previous?.call(this,shader,renderer);
  const needle='vec2 repeatUv=fract(vMapUv);';
  if(!shader.fragmentShader.includes(needle)){error='greedy repeatUv hook absent';return;}
  shader.uniforms=shader.uniforms||{};shader.uniforms.uTrashWaterTime=uni;
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float uTrashWaterTime;')
   .replace(needle,needle+'\nif(abs(vAtlasTile-'+tile.toFixed(1)+')<0.25){\n  float wx=floor(mod(uTrashWaterTime*1.7,16.0))/16.0;\n  float wy=floor(mod(uTrashWaterTime*.8,16.0))/16.0;\n  repeatUv=fract(repeatUv+vec2(wx,wy));\n}');
  patched=true;
 };
 material.onBeforeCompile=hook;material.customProgramCacheKey=function(){return String(oldKey?.call(this)||'')+'|trash-water-motion-v1-tile'+tile};
 material.needsUpdate=true;installed=true;
 return {update(dt){if(!disposed)uni.value=(uni.value+clamp(Number(dt)||0,0,.10))%1600;},state(){return {installed,patched,time:uni.value,error}},dispose(){if(disposed)return;disposed=true;if(material.onBeforeCompile===hook){material.onBeforeCompile=previous;material.customProgramCacheKey=oldKey;material.needsUpdate=true;}}};
}
const api={createRig,addWaterMotion};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TRASHCITY_VISUAL=api;
})(typeof globalThis!=='undefined'?globalThis:this);

