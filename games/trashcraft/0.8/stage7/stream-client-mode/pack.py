from pathlib import Path
import json,base64,sys
p=Path(__file__).resolve().parent
def read(n):return (p/n).read_text()
def b64(n):return base64.b64encode((p/n).read_bytes()).decode()
engine=p.parent/'streaming-mode'
settings=(p.parent/'settings/settings.mjs').read_text().replace('export const ','const ').replace('export function ','function ')
settings='(function(){'+settings+'\nglobalThis.TrashSettings={createRenderSettings,mountRenderSettings};})();'
game=read('map-provider.js')+'\n'+read('game.js')
game=game.replace('__LAYOUT__',(engine/'world-layout.json').read_text()).replace('__WASM__',base64.b64encode((engine/'world-full.wasm').read_bytes()).decode())
city=json.loads(Path(sys.argv[1]).read_text()) if len(sys.argv)>1 else None
mapped='globalThis.TRASH_CITY_DATA='+json.dumps(city,separators=(',',':'),ensure_ascii=False)+';'
for k,v in [('__THREE__',read('three.module.js')),('__ART__',read('city-atlas.js')),('__HUD_JS__',read('trashcraft-hud.js')),('__DETAIL__',read('detailed-lenin-module.js')+'\nwindow.TRASH_DETAIL_DATA='+read('detailed-lenin.json')+';'),('__HUD_CSS__',read('trashcraft-hud.css')),('__VISUAL__',read('visual-polish.js')),('__RESOURCE__',read('resource-pack.js')),('__SETTINGS__',settings),('__COMPILER__',(engine/'compiler.js').read_text()),('__SCHEDULER__',(engine/'scheduler.js').read_text()),('__GREEDY__',read('greedy.js')),('__MAP__',mapped),('__GAME__',game),('__LOGO__',b64('trash-logo.jpg'))]:
 if k=='__THREE__': html=read('index.template.html')
 html=html.replace(k,v)
(p/'Trashcraft-EKB-0.8-candidate.html').write_text(html)
print('bytes',len(html.encode()),'embedded map',city is not None)
