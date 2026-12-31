import http.server, threading, time, tkinter as tk
from window import Browser
class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        p=self.path
        if p=='/style.css':typ='text/css';body=b'#out{color:#cc00aa;background-color:#eff4ff;font-size:28px}'
        elif p=='/script.js':typ='application/javascript';body=b'document.getElementById("go").onclick=()=>{document.getElementById("out").textContent="After"};'
        else:typ='text/html';body=('<html><title>'+p+'</title><link rel="stylesheet" href="/style.css"><h1>Native test</h1><button id="go">Click</button><p id="out">Before</p><p><a href="/two">Next page</a></p><script src="/script.js"></script></html>').encode()
        self.send_response(200);self.send_header('Content-Type',typ+'; charset=utf-8');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Fixture)
threading.Thread(target=server.serve_forever,daemon=True).start()
root=tk.Tk();root.withdraw();app=Browser(root);root.geometry('1220x780-12000-12000');root.deiconify()
def pump(predicate,seconds=12):
    limit=time.monotonic()+seconds
    while time.monotonic()<limit:
        root.update()
        if predicate():return
        time.sleep(.015)
    raise AssertionError('timeout: '+app.status.get())
def items(txt):return [i for i in app.canvas.find_all() if app.canvas.type(i)=='text' and app.canvas.itemcget(i,'text')==txt]
def click(txt):
    i=items(txt)[0];x1,y1,x2,y2=app.canvas.bbox(i);cx=(x1+x2)//2;cy=(y1+y2)//2
    app.canvas.event_generate('<Motion>',x=cx,y=cy);root.update();app.canvas.event_generate('<Button-1>',x=cx,y=cy)
try:
    pump(lambda:app.active is not None and app.home_visible and hasattr(app,'home_search'))
    assert app.home_search.winfo_exists()
    app.navigate('http://127.0.0.1:'+str(server.server_port)+'/one');pump(lambda:'/one' in root.title() and items('Before'))
    assert app.canvas.itemcget(items('Before')[0],'fill')=='#cc00aa'
    click('Click');pump(lambda:bool(items('After')))
    assert app.canvas.itemcget(items('After')[0],'fill')=='#cc00aa'
    click('Next');pump(lambda:'/two' in root.title())
    app.back.invoke();pump(lambda:'/one' in root.title() and items('After'))
    app.fwd.invoke();pump(lambda:'/two' in root.title())
    old=app.active;app.send('new');pump(lambda:app.active!=old and app.home_visible)
    app.send('close');pump(lambda:app.active==old and '/two' in root.title())
    app.navigate('trash:start');pump(lambda:app.home_visible)
    assert any(x.get('url','').endswith('/two') for x in app.data[app.active]['recent'])
    print('NATIVE_R2_PASS: Blueprint home, real external CSS, sandbox JS click, navigation, tabs/history/recent')
finally:
    app.shutdown();server.shutdown()
