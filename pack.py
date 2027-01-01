from pathlib import Path
p=Path('studio/studio.template.html').read_text()
assert p.count('__COMPILER__')==1
s=Path('compiler.js').read_text()
assert '</script' not in s
Path('Trash-Studio.html').write_text(p.replace('__COMPILER__',s),encoding='utf-8')
