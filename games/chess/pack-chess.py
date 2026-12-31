from pathlib import Path
import base64,sys
here=Path(__file__).resolve().parent
p=(here/'chess.template.html').read_text()
js=(here.parent.parent/'compiler.js').read_text()
assert '</script' not in js
wasm=Path(sys.argv[1]) if len(sys.argv)>1 else here/'chess.wasm'
out=p.replace('__COMPILER__',js).replace('__WASM__',base64.b64encode(wasm.read_bytes()).decode()).replace('__CELLS__','1613')
(here/'Trash-Chess.html').write_text(out,encoding='utf-8')
