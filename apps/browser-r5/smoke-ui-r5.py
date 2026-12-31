import time, tkinter as tk, sys
from window import Browser
root=tk.Tk();root.withdraw();app=Browser(root);root.geometry('1220x780-12000-12000');root.deiconify()
def pump(predicate,seconds=35):
    limit=time.monotonic()+seconds
    while time.monotonic()<limit:
        root.update()
        if predicate():return
        time.sleep(.025)
    raise AssertionError('timeout: '+app.status.get())
def text(txt):return [i for i in app.canvas.find_all() if app.canvas.type(i)=='text' and app.canvas.itemcget(i,'text')==txt]
try:
    pump(lambda:app.active is not None and app.home_visible)
    app.navigate('https://www.wikipedia.org/')
    pump(lambda:not app.home_visible and 'Wikipedia' in root.title() and len(app.image_refs)>0 and text('Wikipedia'))
    assert text('English') and text('日本語')
    assert any(app.canvas.type(i)=='image' for i in app.canvas.find_all())
    a=app.canvas.coords(text('English')[0]);b=app.canvas.coords(text('日本語')[0]);assert a[0]!=b[0] and abs(a[1]-b[1])<5
    print('WIKI_NATIVE_PASS: public live Wikipedia, image decoded, language positions, CSS')
    app.navigate('https://mdn.github.io/learning-area/javascript/introduction-to-js-1/first-splash/number-guessing-game.html')
    pump(lambda:'Number guessing game' in root.title() and any(isinstance(w,tk.Entry) for w in app.page_controls))
    entry=next(w for w in app.page_controls if isinstance(w,tk.Entry));entry.delete(0,'end');entry.insert(0,'42')
    btn=next(w for w in app.page_controls if isinstance(w,tk.Button) and 'Submit' in str(w.cget('text')));btn.invoke()
    pump(lambda:text('42') and (text('Wrong!') or text('Congratulations!')))
    print('MDN_NATIVE_PASS: public live JavaScript page, actual native input and button, DOM result rendered')
finally:app.shutdown()
