// Standalone Stage7 client settings. Values describe requested renderer options;
// integration must apply them in a render callback. No world allocation happens here.
export const SETTINGS_KEY='trashcraft-render-settings-v1';
export const GRAPHICS_PRESETS=Object.freeze({
 performance:Object.freeze({title:'Быстро',renderScale:.65}),
 balanced:Object.freeze({title:'Баланс',renderScale:.82}),
 quality:Object.freeze({title:'Чётко',renderScale:1})
});
const finiteInt=(v,fallback)=>typeof v==='number'&&Number.isFinite(v)?Math.trunc(v):fallback;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function normalizeCaps(raw={}){
 const maxDistanceChunks=clamp(finiteInt(raw.maxDistanceChunks,4),1,128);
 const defaultDistanceChunks=clamp(finiteInt(raw.defaultDistanceChunks,Math.min(4,maxDistanceChunks)),1,maxDistanceChunks);
 const requested=Array.isArray(raw.allowedGraphicsPresets)?raw.allowedGraphicsPresets:Object.keys(GRAPHICS_PRESETS);
 const allowedGraphicsPresets=[...new Set(requested.filter(v=>typeof v==='string'&&Object.hasOwn(GRAPHICS_PRESETS,v)))];
 if(!allowedGraphicsPresets.length)allowedGraphicsPresets.push('balanced');
 const defaultGraphics=allowedGraphicsPresets.includes(raw.defaultGraphics)?raw.defaultGraphics:allowedGraphicsPresets.includes('balanced')?'balanced':allowedGraphicsPresets[0];
 return {maxDistanceChunks,defaultDistanceChunks,allowedGraphicsPresets,defaultGraphics,defaultFpsOverlay:typeof raw.defaultFpsOverlay==='boolean'?raw.defaultFpsOverlay:true};
}
export function validateSettings(value,rawCaps={}){
 const caps=normalizeCaps(rawCaps),data=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 return {distanceChunks:clamp(finiteInt(data.distanceChunks,caps.defaultDistanceChunks),1,caps.maxDistanceChunks),
 graphics:caps.allowedGraphicsPresets.includes(data.graphics)?data.graphics:caps.defaultGraphics,
 fpsOverlay:typeof data.fpsOverlay==='boolean'?data.fpsOverlay:caps.defaultFpsOverlay};
}
export function createRenderSettings({storage,storageKey=SETTINGS_KEY,caps:rawCaps={},onChange=()=>{},onStorageError=()=>{}}={}){
 let caps=normalizeCaps(rawCaps),restored;
 try{const encoded=storage?.getItem(storageKey);if(encoded!=null){const value=JSON.parse(encoded);if(value?.schema===1)restored=value.settings;}}catch(err){onStorageError('read',err)}
 let value=validateSettings(restored,caps);const listeners=new Set();
 const snapshot=()=>Object.freeze({...value,renderScale:GRAPHICS_PRESETS[value.graphics].renderScale,maxDistanceChunks:caps.maxDistanceChunks});
 function notify(reason){let s=snapshot();onChange(s,reason);for(const f of listeners)f(s,reason);return s}
 function persist(){try{storage?.setItem(storageKey,JSON.stringify({schema:1,settings:value}));return true}catch(err){onStorageError('write',err);return false}}
 function update(patch,reason='change'){value=validateSettings({...value,...patch},caps);persist();return notify(reason)}
 const api={get:snapshot,getCaps:()=>({...caps,allowedGraphicsPresets:[...caps.allowedGraphicsPresets]}),set:update,
 reset:()=>{value=validateSettings(undefined,caps);persist();return notify('reset')},
 setCaps:(newCaps)=>{caps=normalizeCaps(newCaps);value=validateSettings(value,caps);persist();return notify('capacity')},
 subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}};
 notify('initial');
 return api;
}
let mountId=0;
export function mountRenderSettings(host,controller,{title='Графика и обзор'}={}){
 if(!host||!controller)throw new TypeError('host and controller required');
 const doc=host.ownerDocument,uid='tc-settings-'+(++mountId),root=doc.createElement('section');
 root.className='tc-render-settings';root.setAttribute('aria-labelledby',uid+'-title');
 const el=(tag,text='',cls='')=>{let node=doc.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node};
 const style=el('style');
 style.textContent='.tc-render-settings{--tc-accent:#b7de8b;display:grid;gap:16px;color:#eef1eb;background:#242a25;border:1px solid #495749;padding:18px 20px;font:15px/1.4 system-ui,sans-serif;max-width:480px;border-radius:8px;box-sizing:border-box}.tc-render-settings h2{font-size:20px;line-height:1.2;margin:0;color:#f4f6ef}.tc-render-settings label{display:flex;align-items:center;justify-content:space-between;gap:12px;font-weight:600}.tc-render-settings input[type=range]{width:100%;accent-color:var(--tc-accent);cursor:pointer}.tc-render-settings output{color:var(--tc-accent);white-space:nowrap;font-variant-numeric:tabular-nums}.tc-setting-row{display:grid;gap:7px}.tc-setting-hint{margin:0;color:#adb9ae;font-size:12px}.tc-setting-options{display:flex;flex-wrap:wrap;gap:6px}.tc-render-settings button{font:600 13px system-ui;background:#303c31;color:#e7eee3;padding:9px 12px;min-height:36px;border:1px solid #56695a;border-radius:4px;cursor:pointer}.tc-render-settings button[aria-pressed=true]{background:var(--tc-accent);color:#182116;border-color:var(--tc-accent)}.tc-render-settings button:focus-visible,.tc-render-settings input:focus-visible{outline:2px solid #f4f6ef;outline-offset:3px}.tc-render-settings button:disabled{opacity:.5;cursor:default}.tc-render-settings input[type=checkbox]{accent-color:var(--tc-accent);width:20px;height:20px}.tc-setting-reset{justify-self:start}.tc-setting-separator{border-top:1px solid #495749;padding-top:10px}';
 root.append(style);
 let heading=el('h2',title);heading.id=uid+'-title';root.append(heading);
 let dist=el('div','','tc-setting-row'),label=el('label','Дальность обзора'),range=el('input'),out=el('output');range.type='range';range.id=uid+'-range';range.min='1';range.step='1';label.htmlFor=range.id;out.htmlFor=range.id;out.setAttribute('aria-live','polite');label.append(out);let distanceButtons=el('div','','tc-setting-options'),hint=el('p','','tc-setting-hint');dist.append(label,range,distanceButtons,hint);root.append(dist);
 let quality=el('div','','tc-setting-row tc-setting-separator'),qualityTitle=el('label','Качество изображения'),qualityOptions=el('div','','tc-setting-options'),qualityHint=el('p','','tc-setting-hint');qualityOptions.setAttribute('role','group');qualityOptions.setAttribute('aria-label','Качество изображения');quality.append(qualityTitle,qualityOptions,qualityHint);root.append(quality);
 let fps=el('label','Показывать FPS и статистику'),check=el('input');check.type='checkbox';check.setAttribute('aria-label','Показывать FPS и статистику');fps.append(check);root.append(fps);
 let reset=el('button','Сбросить настройки','tc-setting-reset');reset.type='button';root.append(reset);host.append(root);
 range.addEventListener('input',()=>controller.set({distanceChunks:Number(range.value)},'distance'));
 check.addEventListener('change',()=>controller.set({fpsOverlay:check.checked},'fps-overlay'));
 reset.addEventListener('click',()=>controller.reset());
 let lastCap=0,lastPresetList='';
 function render(state){
  const caps=controller.getCaps();range.max=String(caps.maxDistanceChunks);range.value=String(state.distanceChunks);range.disabled=caps.maxDistanceChunks===1;
  out.textContent=state.distanceChunks+' чанков / '+(state.distanceChunks*16)+' м';hint.textContent='Радиус горизонтального обзора. Доступный максимум: '+caps.maxDistanceChunks+' чанков.';
  if(lastCap!==caps.maxDistanceChunks){lastCap=caps.maxDistanceChunks;distanceButtons.replaceChildren();const ranges=[['Близко',Math.min(2,lastCap)],['Средне',Math.min(4,lastCap)],['Далеко',Math.min(8,lastCap)],['Максимум',lastCap]];const unique=new Map(ranges.map(([name,n])=>[n,name]));for(const [n,name]of unique){let b=el('button',name+' · '+n);b.type='button';b.dataset.distance=String(n);b.addEventListener('click',()=>controller.set({distanceChunks:n},'distance-preset'));distanceButtons.append(b)}}
  for(const b of distanceButtons.children)b.setAttribute('aria-pressed',String(Number(b.dataset.distance)===state.distanceChunks));
  const fingerprint=caps.allowedGraphicsPresets.join(',');
  if(lastPresetList!==fingerprint){lastPresetList=fingerprint;qualityOptions.replaceChildren();for(const preset of caps.allowedGraphicsPresets){let b=el('button',GRAPHICS_PRESETS[preset].title);b.type='button';b.dataset.preset=preset;b.addEventListener('click',()=>controller.set({graphics:preset},'graphics-preset'));qualityOptions.append(b)}}
  for(const b of qualityOptions.children)b.setAttribute('aria-pressed',String(b.dataset.preset===state.graphics));
  qualityHint.textContent='Внутреннее разрешение: '+Math.round(state.renderScale*100)+'% от размера окна.';check.checked=state.fpsOverlay;
 }
 const unsubscribe=controller.subscribe(render);render(controller.get());return {element:root,destroy(){unsubscribe();root.remove()}};
}
