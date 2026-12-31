/* Trashcraft HUD: DOM presentation only. Item authority remains in game's backend. */
(function(global){
'use strict';
function createTrashcraftUI(options={}){
 const host=options.host||document.body,root=document.createElement('div');root.className='tc-ui';root.dataset.debug='off';
 root.innerHTML=`<div class="tc-crosshair" aria-hidden="true"></div><div class="tc-debug" hidden></div>
 <div class="tc-vitals" hidden><div class="tc-health" aria-label="Здоровье"></div><div class="tc-hunger" aria-label="Голод"></div></div>
 <div class="tc-selected-name" aria-live="polite"></div><div class="tc-hotbar" role="group" aria-label="Быстрый доступ"></div>
 <button type="button" class="tc-mobile-inventory" aria-label="Открыть инвентарь">▦</button>
 <div class="tc-touch-move" role="group" aria-label="Движение"><button data-tc-action="forward" aria-label="Вперёд">▴</button><button data-tc-action="left" aria-label="Влево">‹</button><button data-tc-action="back" aria-label="Назад">▾</button><button data-tc-action="right" aria-label="Вправо">›</button></div>
 <div class="tc-touch-action" role="group" aria-label="Действия"><button data-tc-action="jump">Прыжок</button><button data-tc-action="break">Ломать</button><button data-tc-action="place">Ставить</button></div>
 <div class="tc-backdrop" hidden><section class="tc-inventory" role="dialog" aria-modal="true" aria-label="Инвентарь" tabindex="-1">
 <header class="tc-inv-header"><h2>Инвентарь</h2><button class="tc-close" type="button" aria-label="Закрыть инвентарь">×</button></header>
 <div class="tc-inv-body"><div class="tc-inv-grid" role="group" aria-label="Предметы"></div><div class="tc-inv-divider">Быстрый доступ</div><div class="tc-inv-hotbar" role="group" aria-label="Быстрый доступ инвентаря"></div><p class="tc-hint" aria-live="polite">Выбери предмет, затем ячейку для перемещения.</p></div>
 </section></div>`;
 host.append(root);const $=s=>root.querySelector(s);
 let selected=0,slots=Array(9).fill(null),inventory=[],opened=false,active=false,debug=false,pending=null,atlas=null,hideTimer=0,disposed=false,oldFocus=null;
 const listeners=[];function on(target,event,handler,opts){target.addEventListener(event,handler,opts);listeners.push(()=>target.removeEventListener(event,handler,opts))}
 function dataItem(v){return v&&Number.isInteger(v.id)&&v.id>0?{id:v.id,name:String(v.name||'Предмет'),count:Number.isFinite(v.count)?Math.max(0,Math.floor(v.count)):null,tile:Number.isInteger(v.tile)?v.tile:null}:null}
 function makeIcon(item){const c=document.createElement('canvas');c.width=c.height=16;c.className='tc-icon';c.setAttribute('aria-hidden','true');
 if(!item||!atlas||!Number.isInteger(item.tile)||item.tile<0||16*(item.tile+1)>atlas.width)return c;
 const ctx=c.getContext('2d'),data=new Uint8ClampedArray(16*16*4);
 for(let y=0;y<16;y++){const o=(y*atlas.width+16*item.tile)*4;data.set(atlas.data.subarray(o,o+64),y*64)}
 ctx.putImageData(new ImageData(data,16,16),0,0);return c}
 function createSlot(zone,index,item,showNumber){const b=document.createElement('button');b.type='button';b.className='tc-slot';b.dataset.zone=zone;b.dataset.index=index;
 b.classList.toggle('tc-slot-selected',zone!=='inventory'&&index===selected);b.classList.toggle('tc-slot-pending',pending?.zone===zone&&pending?.index===index);
 if(showNumber){const n=document.createElement('span');n.className='tc-slot-number';n.textContent=index+1;b.append(n)}
 if(item){b.title=item.name;b.setAttribute('aria-label',item.name+(item.count===null?'':', '+item.count)+'; ячейка '+(index+1));b.append(makeIcon(item));if(item.count!==null&&item.count!==1){const n=document.createElement('span');n.className='tc-slot-count';n.textContent=item.count;b.append(n)}}else{b.title='Пусто';b.setAttribute('aria-label','Пустая ячейка '+(index+1))}
 b.setAttribute('aria-pressed',String(zone!=='inventory'&&index===selected));return b}
 function render(){const bar=$('.tc-hotbar'),ib=$('.tc-inv-hotbar'),grid=$('.tc-inv-grid');bar.replaceChildren(...slots.map((v,i)=>createSlot('hotbar',i,v,true)));ib.replaceChildren(...slots.map((v,i)=>createSlot('hotbar',i,v,true)));const count=Math.max(27,Math.ceil(inventory.length/9)*9);grid.replaceChildren(...Array.from({length:count},(_,i)=>createSlot('inventory',i,inventory[i]||null,false)))}
 function notifySelection(){clearTimeout(hideTimer);const el=$('.tc-selected-name');el.textContent=slots[selected]?.name||'';el.classList.toggle('tc-name-visible',!!slots[selected]);hideTimer=setTimeout(()=>el.classList.remove('tc-name-visible'),1400)}
 function requestSelect(i){if(i<0||i>=9||disposed)return false;const accepted=options.onSelect?.(i,slots[i]||null);if(accepted===true){setSelected(i);return true}return false}
 function setSelected(i,announce=true){if(!Number.isInteger(i)||i<0||i>=9)throw Error('Hotbar index 0–8 required');selected=i;render();if(announce)notifySelection()}
 function setSlots(values){if(!Array.isArray(values)||values.length!==9)throw Error('Exactly nine authoritative slots required');slots=values.map(dataItem);render()}
 function setInventory(values){if(!Array.isArray(values))throw Error('Inventory array required');inventory=values.map(dataItem);render()}
 function setAtlas(texture){const img=texture?.image||texture;if(!img||!img.data||img.width%16||img.height!==16||img.data.length!==img.width*img.height*4)throw Error('Original RGBA 16px tile strip required');atlas=img;render()}
 function setActive(v){active=!!v;root.classList.toggle('tc-inactive',!active&&!opened);if(!active&&opened)setInventoryOpen(false)}
 function setInventoryOpen(v){v=!!v;if(v===opened)return true;if(options.onInventoryToggle&&options.onInventoryToggle(v)===false)return false;opened=v;pending=null;$('.tc-backdrop').hidden=!opened;root.classList.toggle('tc-inventory-open',opened);root.classList.toggle('tc-inactive',!active&&!opened);render();if(opened){oldFocus=document.activeElement;$('.tc-inventory').focus();$('.tc-hint').textContent='Выбери предмет, затем ячейку для перемещения.'}else if(oldFocus instanceof HTMLElement&&oldFocus.isConnected){oldFocus.focus({preventScroll:true});oldFocus=null}return true}
 function inventoryClick(zone,index){const item=zone==='hotbar'?slots[index]:inventory[index];if(!pending){if(!item)return;pending={zone,index};$('.tc-hint').textContent='Куда переместить: '+item.name;render();return}
 const from=pending,to={zone,index};pending=null;
 if(from.zone===to.zone&&from.index===to.index){render();$('.tc-hint').textContent='Перемещение отменено.';return}
 const accepted=options.onTransfer?.({from,to});$('.tc-hint').textContent=accepted===true?'Предмет перемещён.':accepted===false?'Перемещение невозможно.':'Ожидаю состояние игры…';render()}
 function setDebug(state){const e=$('.tc-debug');if(state==null){e.textContent='';return}const lines=[];if(Number.isFinite(state.fps))lines.push('FPS '+Math.round(state.fps));if(Number.isFinite(state.drawCalls))lines.push('Draw calls '+state.drawCalls);if(Number.isFinite(state.triangles))lines.push('Треугольники '+state.triangles.toLocaleString('ru-RU'));if(Array.isArray(state.player))lines.push('XYZ '+state.player.map(x=>Number(x).toFixed(1)).join(' / '));if(state.mode)lines.push(String(state.mode));e.textContent=lines.join('\n')}
 function setDebugVisible(v){debug=!!v;root.dataset.debug=debug?'on':'off';$('.tc-debug').hidden=!debug}
 function setVitals(v){const e=$('.tc-vitals');if(!v||!Number.isFinite(v.health)||!Number.isFinite(v.hunger)){e.hidden=true;return}e.hidden=false;for(const [sel,n,max,symbol]of [['.tc-health',v.health,v.maxHealth||20,'♥'],['.tc-hunger',v.hunger,v.maxHunger||20,'◆']]){const box=$(sel);box.replaceChildren(...Array.from({length:10},(_,i)=>{const t=document.createElement('span');t.textContent=symbol;t.className=n/max*10>=i+1?'tc-vital-full':'tc-vital-empty';return t}));box.title=Math.round(n)+' / '+max}}
 on(root,'click',e=>{const b=e.target.closest('.tc-slot');if(b){if(opened)inventoryClick(b.dataset.zone,+b.dataset.index);else requestSelect(+b.dataset.index);return}if(e.target.closest('.tc-close'))setInventoryOpen(false);if(e.target.closest('.tc-mobile-inventory'))setInventoryOpen(!opened)});
 on(window,'keydown',e=>{if(disposed||e.ctrlKey||e.altKey||e.metaKey)return;if(e.code==='F3'&&!e.repeat){e.preventDefault();e.stopImmediatePropagation();setDebugVisible(!debug);return}
 if((e.code==='KeyE'||e.code==='Escape'&&opened)&&!e.repeat&&(active||opened)){e.preventDefault();e.stopImmediatePropagation();setInventoryOpen(!opened);return}
 if(active&&!opened&&/^Digit[1-9]$/.test(e.code)){e.preventDefault();e.stopImmediatePropagation();requestSelect(Number(e.code.slice(5))-1)}
 if(opened&&e.code==='Tab'){const focusable=[...$('.tc-inventory').querySelectorAll('button:not(:disabled)')];if(!focusable.length)return;const i=focusable.indexOf(document.activeElement);if(e.shiftKey&&i<=0){e.preventDefault();focusable.at(-1).focus()}else if(!e.shiftKey&&i===focusable.length-1){e.preventDefault();focusable[0].focus()}}
 },true);
 on(window,'wheel',e=>{if(!active||opened||!e.deltaY)return;e.preventDefault();e.stopImmediatePropagation();requestSelect((selected+(e.deltaY>0?1:8))%9)},{capture:true,passive:false});
 for(const b of root.querySelectorAll('[data-tc-action]')){const a=b.dataset.tcAction;on(b,'pointerdown',e=>{e.preventDefault();b.setPointerCapture?.(e.pointerId);options.onTouchAction?.(a,true)});on(b,'pointerup',e=>{e.preventDefault();options.onTouchAction?.(a,false)});on(b,'pointercancel',()=>options.onTouchAction?.(a,false))}
 render();setActive(false);
 return {root,setSlots,setInventory,setAtlas,setSelected,setActive,setInventoryOpen,setDebug,setDebugVisible,setVitals,getState:()=>({selected,inventoryOpen:opened,active,debug,pending:pending?{...pending}:null}),destroy(){if(disposed)return;disposed=true;clearTimeout(hideTimer);for(const off of listeners)off();root.remove()}};
}
global.createTrashcraftUI=createTrashcraftUI;
if(typeof module!=='undefined')module.exports={createTrashcraftUI};
})(typeof window!=='undefined'?window:globalThis);
