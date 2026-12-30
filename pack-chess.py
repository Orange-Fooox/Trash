from pathlib import Path
import base64,sys
p=Path('chess.template.html').read_text()
js=Path('compiler.js').read_text()
assert '</script' not in js
wasm=Path(sys.argv[1] if len(sys.argv)>1 else 'chess.wasm')
out=p.replace('__COMPILER__',js).replace('__WASM__',base64.b64encode(wasm.read_bytes()).decode()).replace('__CELLS__','1613')
Path('Trash-Chess.html').write_text(out,encoding='utf-8')
