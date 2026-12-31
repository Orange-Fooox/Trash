(async()=>{
const $=id=>document.getElementById(id),canvas=$('view'),panel=$('panel'),desc=$('description');
const cfg=__LAYOUT__,key=new Set(),vals=[1,2,3,5,6,7,8,9],names={1:'Трава',2:'Земля',3:'Камень',5:'Дерево',6:'Листва',7:'Кирпич',8:'Окно',9:'Асфальт'},swatches={1:'#629847',2:'#986945',3:'#8a8c8c',5:'#82613a',6:'#4c793d',7:'#ae6553',8:'#83b4b6',9:'#4c5656'};
const dirs=[[0,-1,0],[0,1,0],[0,0,-1],[0,0,1],[-1,0,0],[1,0,0]],corners=[
 [[0,0,1],[0,0,0],[1,0,0],[1,0,1]],[[0,1,0],[0,1,1],[1,1,1],[1,1,0]],
 [[1,0,0],[0,0,0],[0,1,0],[1,1,0]],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],
 [[0,0,0],[0,0,1],[0,1,1],[0,1,0]],[[1,0,1],[1,0,0],[1,1,0],[1,1,1]]];
const faceLight=[.62,1,.78,.86,.72,.91],tileId=TRASHCITY_ART.tileId;
const material=makeGreedyMaterial(TRASHCITY_ART.makeAtlas({DataTexture,RGBAFormat,UnsignedByteType,NearestFilter,SRGBColorSpace}));
let view,scene,camera,rt,scheduler,settings,hud,polish,water,packReport=null,inventoryOpen=false,selectedSlot=0,gameMode=1,inventoryKey='',detail=null,detailMesh=null,detailEnabled=false,detailDirty=true,mode='terrain',ready=false,active=false,ticking=false,saveBusy=false,selected=1,yaw=0,pitch=-.1,acc=0,last=0,fps=0,frames=0,fpsTime=0,frame=0,focusKey='',editCount=0,lastAction='',errors=[],target=null,spawn=null;
const cache=new Map(),reads=new Map(),meshes=new Set(),dirtySaves=new Set();
const chunkKey=(x,z)=>x+','+z,sectionKey=(x,z,y)=>x+','+z+','+y;
const call=(f,...a)=>{let r=rt.call(f,...a);if(r.steps>50000)throw Error('Fuel '+f);return r.value};
const player=()=>[call('player_x')/1024,call('player_y')/1024,call('player_z')/1024];
function say(t){$('toast').textContent=t;$('toast').style.opacity='1';clearTimeout(say.timer);say.timer=setTimeout(()=>$('toast').style.opacity='0',1800)}
const catalog=Object.keys(TRASHCITY_ART.BLOCKS).map(Number).filter(v=>v!==4);
let hotSlots=Array(9).fill(null),inventorySlots=Array(27).fill(null);
function readItem(i){const id=call('gp_slot_item',i),count=call('gp_slot_count',i);if(!id||!count||!TRASHCITY_ART.BLOCKS[id])return null;return {id,name:TRASHCITY_ART.BLOCKS[id].label,tile:TRASHCITY_ART.tileId(id,1),...(gameMode===0?{count}:{})}}
function saveInventory(){if(gameMode!==0||!rt)return;try{localStorage.setItem(inventoryKey,JSON.stringify(Array.from({length:36},(_,i)=>[call('gp_slot_item',i),call('gp_slot_count',i)])))}catch(e){say('Инвентарь не сохранён: '+e.message)}}
function initInventory(){call('gp_init');call('gp_set_mode',gameMode);selectedSlot=0;selected=0;if(gameMode===1){catalog.forEach((id,i)=>call('gp_slot_set',i,id,64,0,0))}else{try{const v=JSON.parse(localStorage.getItem(inventoryKey)||'[]');if(Array.isArray(v)&&v.length===36&&v.every(a=>Array.isArray(a)&&a.length===2&&Number.isInteger(a[0])&&Number.isInteger(a[1])&&a[0]>=0&&a[0]<=15&&a[0]!==4&&a[1]>=0&&a[1]<=64))v.forEach(([id,n],i)=>call('gp_slot_set',i,id,n,0,0))}catch(e){say('Не удалось прочитать инвентарь')}}syncInventory();}
function syncInventory(){if(!rt)return;hotSlots=Array.from({length:9},(_,i)=>readItem(i));inventorySlots=Array.from({length:27},(_,i)=>readItem(i+9));hud.setSlots(hotSlots);hud.setInventory(inventorySlots);selected=hotSlots[selectedSlot]?.id||0;hud.setSelected(selectedSlot,false);}
function setRunning(v){active=v;hud?.setActive(v);if(!v)key.clear()}
function selectSlot(i){selectedSlot=i;selected=hotSlots[i]?.id||0;return true}
function transfer({from,to}){const a=from.index+(from.zone==='hotbar'?0:9),b=to.index+(to.zone==='hotbar'?0:9);if(call('gp_transfer',a,b)!==0)return false;syncInventory();saveInventory();return true}
function toggleInv(open){inventoryOpen=open;active=!open;key.clear();if(open){try{document.exitPointerLock?.()}catch{}}else if(matchMedia('(pointer:fine)').matches){try{canvas.requestPointerLock?.()?.catch?.(()=>{})}catch{}}return true}
function touchAction(a,pressed){const k={forward:'KeyW',back:'KeyS',left:'KeyA',right:'KeyD',jump:'Space'}[a];if(k){pressed?key.add(k):key.delete(k)}else if(pressed&&a==='break')action(false);else if(pressed&&a==='place')action(true)}
function block(x,y,z){if(y<0||y>=128)return 0;const c=cache.get(chunkKey(x>>4,z>>4)),a=c?.data.get(y>>4);return a?.[(y&15)*256+(z&15)*16+(x&15)]||0;}
function queueRead(c,y){if(y<0||y>=8)return;const k=sectionKey(c.x,c.z,y);reads.set(k,{c,y,start:0,data:new Uint16Array(4096)});}
function queueMesh(c,y){if(c?.data.has(y))meshes.add(sectionKey(c.x,c.z,y));}
function neighbors(c,y){for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]])queueMesh(cache.get(chunkKey(c.x+dx,c.z+dz)),y);queueMesh(c,y-1);queueMesh(c,y+1)}
function removeChunk(c){detailDirty=true;for(const [sy,m] of c.mesh){scene.remove(m);m.geometry.dispose();neighbors(c,sy)}for(const y of c.data.keys()){reads.delete(sectionKey(c.x,c.z,y));meshes.delete(sectionKey(c.x,c.z,y))}cache.delete(chunkKey(c.x,c.z));}
function syncSlots(){
 for(const c of cache.values())if(!scheduler.isReady(c.x,c.z))removeChunk(c);
 for(const sl of scheduler.slots){if(!sl?.ready)continue;const k=chunkKey(sl.x,sl.z);if(!cache.has(k)){const c={x:sl.x,z:sl.z,data:new Map(),mesh:new Map()};cache.set(k,c);for(const y of sl.nonempty||[])queueRead(c,y);}}
}
function readAndMesh(maxCalls=8,maxMs=6){
 const st=performance.now(),p=ready?player():[spawn.x,0,spawn.z],cx=Math.floor(p[0]/16),cz=Math.floor(p[2]/16);
 const distance=q=>(q.c.x-cx)**2+(q.c.z-cz)**2;
 let a=[...reads.values()].sort((a,b)=>distance(a)-distance(b)||a.y-b.y),count=0;
 for(const q of a){
  while(q.start<4096&&count<maxCalls&&performance.now()-st<maxMs){
   if(!scheduler.isReady(q.c.x,q.c.z))break;
   if(call('stream_export',q.c.x,q.c.z,q.y,q.start,512)!==512)throw Error('read');
   q.data.set(new Int32Array(rt.exports.memory.buffer,cfg.dumpOffset+q.start*4,512),q.start);q.start+=512;count++;
  }
  if(q.start===4096){q.c.data.set(q.y,q.data);if(detail?.required.some(([x,y,z])=>(x>>4)===q.c.x&&(z>>4)===q.c.z&&(y>>4)===q.y))detailDirty=true;reads.delete(sectionKey(q.c.x,q.c.z,q.y));queueMesh(q.c,q.y);neighbors(q.c,q.y)}
  if(count>=maxCalls||performance.now()-st>=maxMs)break;
 }
 if(meshes.size&&performance.now()-st<maxMs){
  let [id,...rest]=[...meshes].sort((one,two)=>{let a=one.split(',').map(Number),b=two.split(',').map(Number);return (a[0]-cx)**2+(a[1]-cz)**2-(b[0]-cx)**2-(b[1]-cz)**2});
  meshes.delete(id);const [x,z,y]=id.split(',').map(Number),c=cache.get(chunkKey(x,z));if(c?.data.has(y))remesh(c,y);
 }
}
function remesh(c,y){let prev=c.mesh.get(y);if(prev){scene.remove(prev);prev.geometry.dispose();c.mesh.delete(y)}
 const visualBlock=(x,y,z)=>detail?detail.renderBlock(block,detailEnabled,x,y,z):block(x,y,z);const data=greedySection(visualBlock,[c.x*16,y*16,c.z*16],dirs,corners,tileId,faceLight);
 if(data.indices.length){const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(data.positions,3));g.setAttribute('normal',new Float32BufferAttribute(data.normals,3));g.setAttribute('uv',new Float32BufferAttribute(data.uv,2));g.setAttribute('color',new Float32BufferAttribute(data.colors,3));g.setAttribute('atlasTile',new Float32BufferAttribute(data.tiles,1));g.setIndex(data.indices);g.computeBoundingSphere();let m=new Mesh(g,material);scene.add(m);c.mesh.set(y,m)}
}
function updateDetail(){
 if(!detail||!detailDirty)return;detailDirty=false;
 const available=mode==='city'&&detail.required.every(([x,y,z])=>cache.get(chunkKey(x>>4,z>>4))?.data.has(y>>4));
 const next=!!available&&detail.intact((x,y,z)=>call('stream_get',x,y,z));
 if(next===detailEnabled)return;
 detailEnabled=next;
 // Apply coarse suppression/reappearance and neighbor meshes in this call
 // before showing/hiding visual overlay. Physics/rays always use WASM.
 for(const k of detail.sectionKeys){const [x,z,y]=k.split(',').map(Number),c=cache.get(chunkKey(x,z));if(c?.data.has(y)){meshes.delete(k);remesh(c,y)}}
 detailMesh.group.visible=next;
}
function focus(x,z){const cx=Math.floor(x/16),cz=Math.floor(z/16),r=settings.get().distanceChunks,k=[cx,cz,r].join(',');if(k!==focusKey){focusKey=k;scheduler.focus(cx,cz,r);}}
function pump(){
 if(!scheduler||ticking||saveBusy)return;
 if(!scheduler.job&&dirtySaves.size){const k=dirtySaves.values().next().value,[x,z]=k.split(',').map(Number);if(!scheduler.isReady(x,z)){dirtySaves.delete(k);return;}saveBusy=true;scheduler.flushDirty(x,z,{maxCalls:4,maxMs:6}).then(()=>dirtySaves.delete(k)).catch(e=>{errors.push(String(e));say('Не удалось сохранить изменение: '+e.message)}).finally(()=>saveBusy=false);return;}
 ticking=true;scheduler.tick({maxCalls:8,maxMs:6}).catch(fail).finally(()=>ticking=false);
}
const outline=new LineSegments(new EdgesGeometry(new BoxGeometry(1.005,1.005,1.005)),new LineBasicMaterial({color:0xf6f1d4,depthTest:true}));outline.visible=false;
function aim(){const cp=Math.cos(pitch),dx=-Math.sin(yaw)*cp,dy=Math.sin(pitch),dz=-Math.cos(yaw)*cp;const v=call('ray_cast',Math.round(dx*1024),Math.round(dy*1024),Math.round(dz*1024));if(v>0){target=[call('ray_field',1),call('ray_field',2),call('ray_field',3)];outline.position.set(target[0]+.5,target[1]+.5,target[2]+.5);outline.visible=true;return target}target=null;outline.visible=false;return null}
function action(place){if(!active||!ready||inventoryOpen||place&&!selected)return;polish?.triggerSwing(place?"place":"break");let t=aim();if(!t)return;if(place)t=[call('ray_field',4),call('ray_field',5),call('ray_field',6)];const r=call(place?'gp_world_place':'gp_world_break',selectedSlot);if(r<0){say(r===-4?'Инвентарь заполнен':'Здесь нельзя изменить блок');return}const [x,y,z]=t,c=cache.get(chunkKey(x>>4,z>>4));if(c){const section=c.data.get(y>>4);if(section)section[(y&15)*256+(z&15)*16+(x&15)]=call('stream_get',x,y,z);queueRead(c,y>>4)}syncInventory();saveInventory();detailDirty=true;updateDetail();dirtySaves.add(chunkKey(x>>4,z>>4));editCount++;lastAction=place?'place':'break';say(place?'Поставлено: '+(TRASHCITY_ART.BLOCKS[selected]?.label||'Блок'):'Блок убран')}
function step(){const turn=(key.has('ArrowLeft')?1:0)-(key.has('ArrowRight')?1:0),tilt=(key.has('ArrowUp')?1:0)-(key.has('ArrowDown')?1:0);yaw+=turn*.035;pitch=Math.max(-1.54,Math.min(1.54,pitch+tilt*.026));const f=(key.has('KeyW')?1:0)-(key.has('KeyS')?1:0),s=(key.has('KeyD')?1:0)-(key.has('KeyA')?1:0),speed=73/Math.max(1,Math.hypot(f,s));const dx=Math.round((-Math.sin(yaw)*f+Math.cos(yaw)*s)*speed),dz=Math.round((-Math.cos(yaw)*f-Math.sin(yaw)*s)*speed);if(call('player_flying'))call('player_fly_step',dx,dz,(key.has('Space')?100:0)-(key.has('ShiftLeft')||key.has('ShiftRight')?100:0));else call('player_step',dx,dz,key.has('Space')?1:0)}
function fail(e){if(errors.includes(String(e)))return;errors.push(String(e));console.error(e);desc.textContent='Ошибка: '+e.message;panel.classList.remove('hide');$('splash').classList.add('hide');setRunning(false);}
let map=globalThis.TRASH_CITY_DATA||null,provider=globalThis.TRASH_MAP_PROVIDER||rasterProvider(map);
async function startWorld(next,nextMode=gameMode){
 if(ticking||saveBusy||scheduler?.job||dirtySaves.size){say('Подожди завершения текущей операции');return;}
 setRunning(false);ready=false;worldModeCleanup();mode=next;gameMode=nextMode;$('modeStatus').textContent=gameMode===1?'Творческий режим':'Выживание: инвентарь и добыча; здоровье и голод пока не реализованы';document.querySelector('.brand small').textContent=mode==='city'?'ЕКАТЕРИНБУРГ · © OPENSTREETMAP CONTRIBUTORS':'STREAMING LAB · WASM';
 rt=await Trash.createRuntime(Uint8Array.from(atob('__WASM__'),c=>c.charCodeAt(0)));
 const seed=mode==='city'?20261216:1234;const worldID=mode==='city'?(map?.rawWorldSha256||'custom-map').slice(0,16):'terrain';inventoryKey='trashcraft-0.8-inventory:'+worldID+':'+gameMode;initInventory();
 scheduler=new TrashStreaming.StreamScheduler(rt,cfg,new TrashStreaming.IndexedDBStorage('trashcraft-stream-client-0.8:'+worldID+':'+gameMode),{seed,baseProvider:mode==='city'?provider:null});
 let pos=mode==='city'?(map?.spawn||globalThis.TRASH_MAP_SPAWN):null;if(pos&&!Array.isArray(pos))throw Error('Неверная точка старта');
 spawn=pos?{x:pos[0],y:pos[1],z:pos[2]}:{x:0,y:null,z:0};yaw=mode==='city'?Math.PI/2:0;pitch=mode==='city'?.16:-.1;focusKey='';editCount=0;lastAction='';focus(spawn.x,spawn.z);desc.textContent='Подгружаю ближайшие чанки…';$('start').disabled=true;
}
function worldModeCleanup(){detailEnabled=false;detailDirty=true;if(detailMesh)detailMesh.group.visible=false;for(const c of cache.values())removeChunk(c);reads.clear();meshes.clear();dirtySaves.clear();target=null;outline.visible=false}
function animate(t){
 requestAnimationFrame(animate);const d=last?Math.min(.1,(t-last)/1000):0;last=t;
 if(!scheduler)return;
 if(ready&&active){acc+=d;let n=0;while(acc>=1/60&&n++<5){step();acc-=1/60}const p=player();focus(p[0],p[2]);camera.position.set(p[0],p[1]+1.6,p[2]);camera.rotation.set(pitch,yaw,0,'YXZ');aim();}
 pump();syncSlots();readAndMesh();updateDetail();
 if(!ready&&scheduler.isReady(spawn.x>>4,spawn.z>>4)){
  let neighborhood=true;
  if(mode==='city'){const n=Math.min(2,settings.get().distanceChunks),cx=spawn.x>>4,cz=spawn.z>>4;for(let dz=-n;dz<=n;dz++)for(let dx=-n;dx<=n;dx++){let sl=scheduler.slots[((cx+dx)&15)+(((cz+dz)&15)<<4)],c=cache.get(chunkKey(cx+dx,cz+dz));if(!sl?.ready||sl.x!==cx+dx||sl.z!==cz+dz||!c||sl.nonempty.some(y=>!c.data.has(y)||meshes.has(sectionKey(c.x,c.z,y))))neighborhood=false;}}
  if(!neighborhood)return;
  const c=cache.get(chunkKey(spawn.x>>4,spawn.z>>4));
  if(c?.mesh.size){const result=spawn.y==null?call('player_spawn',spawn.x,spawn.z):call('player_spawn_at',spawn.x,spawn.y,spawn.z);if(result!==1){fail(Error('Точка старта недоступна: '+result));return}
   const p=player();camera.position.set(p[0],p[1]+1.6,p[2]);camera.rotation.set(pitch,yaw,0,'YXZ');ready=true;$('splash').classList.add('hide');$('start').disabled=false;$('start').textContent='Играть';$('terrain').disabled=false;$('city').disabled=!provider;desc.textContent=mode==='city'?'Центральный фрагмент Екатеринбурга; за пределами данных — процедурная местность. '+(map?.attribution||''):'Процедурная местность. Мир подгружается по мере движения.';
  }
 }
 for(const c of cache.values())for(const m of c.mesh.values())m.visible=scheduler.wanted.has(chunkKey(c.x,c.z));
 if(ready){polish.update(d,{active,position:player(),selected});polish.hold.visible=!!selected;water.update(d);view.render(scene,camera);frame++;fpsTime+=d;frames++;if(fpsTime>=.5){fps=Math.round(frames/fpsTime);fpsTime=0;frames=0;const p=player();hud.setDebug({fps,drawCalls:view.info.render.calls,triangles:view.info.render.triangles,player:p,mode:'Подгрузка '+scheduler.pending()+' / радиус '+settings.get().distanceChunks});}}
}
try{
 view=new WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance'});view.outputColorSpace=SRGBColorSpace;
 scene=new Scene();scene.background=new Color(0x92b9d1);scene.fog=new Fog(0x92b9d1,48,128);camera=new PerspectiveCamera(74,innerWidth/innerHeight,.05,180);scene.add(new HemisphereLight(0xe5f1ff,0x87966f,1.7));const sun=new DirectionalLight(0xffefd0,1.6);sun.position.set(-40,70,25);scene.add(sun,outline);detail=TRASH_LENIN_DETAIL.prepare(TRASH_DETAIL_DATA);detailMesh=detail.build({BufferGeometry,Float32BufferAttribute,MeshStandardMaterial,Mesh,BoxGeometry,Group});scene.add(detailMesh.group);polish=TRASHCITY_VISUAL.createRig({Group,MeshBasicMaterial,Mesh,BoxGeometry,BufferAttribute},{scene,camera,atlas:material.map,atlasArt:TRASHCITY_ART,selected});water=TRASHCITY_VISUAL.addWaterMotion(material,{tile:16});
 hud=createTrashcraftUI({onSelect:(i)=>selectSlot(i),onInventoryToggle:toggleInv,onTransfer:transfer,onTouchAction:touchAction});hud.setAtlas(material.map);hud.setVitals(null);
 settings=TrashSettings.createRenderSettings({storage:localStorage,caps:{maxDistanceChunks:8,defaultDistanceChunks:4,defaultFpsOverlay:false},onChange:s=>{view.setPixelRatio(Math.min(devicePixelRatio||1,1.5)*s.renderScale);view.setSize(innerWidth,innerHeight,false);camera.far=Math.max(64,s.distanceChunks*16+28);camera.updateProjectionMatrix();scene.fog.near=Math.max(24,s.distanceChunks*16*.75);scene.fog.far=s.distanceChunks*16+24;hud.setDebugVisible(s.fpsOverlay);if(ready){const p=player();focus(p[0],p[2])}}});
 TrashSettings.mountRenderSettings($('renderSettings'),settings);
 window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();view.setSize(innerWidth,innerHeight,false)});
 $('start').onclick=()=>{if(!ready)return;setRunning(true);panel.classList.add('hide');try{if(matchMedia('(pointer:fine)').matches)canvas.requestPointerLock?.()?.catch?.(()=>{})}catch{}};
 $('terrain').onclick=()=>startWorld('terrain').catch(fail);$('city').onclick=()=>startWorld('city').catch(fail);$('modeCreative').onclick=()=>{if(gameMode!==1)startWorld(mode,1).catch(fail)};$('modeSurvival').onclick=()=>{if(gameMode!==0)startWorld(mode,0).catch(fail)};
 document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&active&&!inventoryOpen){setRunning(false);panel.classList.remove('hide')}});
 document.addEventListener('mousemove',e=>{if(active&&document.pointerLockElement===canvas&&Math.abs(e.movementX)<200&&Math.abs(e.movementY)<200){yaw-=e.movementX*.0024;pitch=Math.max(-1.54,Math.min(1.54,pitch-e.movementY*.0024))}});
 canvas.addEventListener('contextmenu',e=>e.preventDefault());canvas.addEventListener('mousedown',e=>{if(active){if(e.button===0)action(false);if(e.button===2)action(true)}});
 document.addEventListener('keydown',e=>{if(e.code==='Escape'){setRunning(false);panel.classList.remove('hide');try{document.exitPointerLock?.()}catch{}return}if(!active)return;if(e.code==='KeyF'&&!e.repeat){const v=call('player_flight_toggle');say(v<0?'Полёт только в творческом режиме':v?'Полёт: Space вверх, Shift вниз':'Полёт отключён');return}key.add(e.code);if(e.code.startsWith('Arrow')||e.code==='Space')e.preventDefault();});
 document.addEventListener('keyup',e=>key.delete(e.code));window.addEventListener('blur',()=>key.clear());
 let touch=null;canvas.addEventListener('touchstart',e=>{if(active&&e.touches.length===1)touch=[e.touches[0].clientX,e.touches[0].clientY]},{passive:true});canvas.addEventListener('touchmove',e=>{if(active&&touch){let p=[e.touches[0].clientX,e.touches[0].clientY];yaw-=(p[0]-touch[0])*.004;pitch=Math.max(-1.54,Math.min(1.54,pitch-(p[1]-touch[1])*.004));touch=p}},{passive:true});
 $('packFile').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;$('packStatus').textContent='Проверяю локальный архив…';try{const pack=await TRASHCRAFT_RESOURCE_PACK.importLocalFile(file,TRASHCITY_ART);packReport=TRASHCRAFT_RESOURCE_PACK.applyToDataTexture(material.map,pack,TRASHCITY_ART);hud.setAtlas(material.map);$('packStatus').textContent='Заменено текстур: '+packReport.imported.length+'; оригинальных оставлено: '+packReport.fallback.length+'. Только локально.'}catch(err){$('packStatus').textContent='Не удалось загрузить: '+err.message}e.target.value='';});
 $('packReset').onclick=()=>{material.map.image.data.set(TRASHCITY_ART.pixels());material.map.needsUpdate=true;hud.setAtlas(material.map);packReport=null;$('packStatus').textContent='Оригинальный набор Trashcraft'};
 window.__trashGame={state:()=>({ready,active,mode,player:ready?player():null,ground:ready?call('player_ground'):0,focus:focusKey,settings:settings.get(),loaded:scheduler?.slots.filter(x=>x?.ready).length,pending:scheduler?.pending(),rendered:[...cache.values()].reduce((n,c)=>n+c.mesh.size,0),renderPending:reads.size+meshes.size,drawCalls:view.info.render.calls,triangles:view.info.render.triangles,fps,frame,editCount,lastAction,peakFuel:scheduler?.stats.peakFuel,errors:errors.slice(),saving:saveBusy||dirtySaves.size>0,gameMode:rt?call('gp_mode'):gameMode,flying:rt?!!call('player_flying'):false,slots:hotSlots.map(x=>x?{...x}:null),survivalComplete:false,detailEnabled,hud:hud.getState(),selected,inventoryOpen,packReport,visual:polish.state(),water:water.state()}),block:(x,y,z)=>call('stream_get',x,y,z)};
 requestAnimationFrame(animate);await startWorld(provider?'city':'terrain');
}catch(e){fail(e)}
})();
