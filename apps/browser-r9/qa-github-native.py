import time,tkinter as tk,sys,os,json,ctypes
from window import Browser,ROOT
from PIL import ImageGrab
root=tk.Tk();root.withdraw();app=Browser(root);root.geometry('1220x780-12000-12000');root.deiconify()
def pump(predicate,seconds=85):
    limit=time.monotonic()+seconds
    while time.monotonic()<limit:
        root.update()
        if predicate(): return
        time.sleep(.025)
    raise AssertionError('timeout: '+app.status.get())
try:
    pump(lambda:app.active is not None and app.home_visible)
    app.navigate('https://github.com/Orange-Fooox/Trash')
    pump(lambda:app.active in app.data and 'GitHub' in app.data[app.active]['title'] and not app.home_visible and not app.data[app.active].get('loading') and len(app.image_refs)>=3)
    v=app.data[app.active]
    print('GITHUB_NATIVE',json.dumps({'title':v['title'],'css':v['cssRules'],'assets':len(v['images']),'actual_drawn':len(app.image_refs),'js':v['js'],'errors':v['jsErrors'],'rects':sum(r.get('kind')=='rect' for r in v['runs'])},ensure_ascii=True))
    assert v['cssRules']>10000 and len(app.image_refs)>=3
    assert any(r.get('kind')=='image' and 'меньше кода' in r.get('text','') for r in v['runs'])
    repo=next(r for r in v['runs'] if r.get('text')=='Orange-Fooox')
    assert repo['py'] < 500, repo
    assert not any(r.get('text')=='Platform' and r.get('py',0)<repo['py'] for r in v['runs'])
    print('GITHUB_LAYOUT_PASS', repo['py'], 'collapsed menus and repo in first 500px')
    root.update_idletasks()
    user32=ctypes.windll.user32;user32.GetAncestor.argtypes=[ctypes.c_void_p,ctypes.c_uint];user32.GetAncestor.restype=ctypes.c_void_p
    hwnd=user32.GetAncestor(root.winfo_id(),2)
    try:
        shot=ImageGrab.grab(window=hwnd)
        if shot.getextrema()[0][0] != shot.getextrema()[0][1]:shot.save(ROOT/'qa-github-native.png')
        print('CAPTURE',shot.size,shot.getbbox())
    except Exception as e:print('CAPTURE FAILED',str(e))
finally:app.shutdown()
