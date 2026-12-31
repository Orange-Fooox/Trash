import http.server, threading, time, tkinter as tk, sys, os
from window import Browser
class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        p=self.path
        body=('<html><title>'+p+'</title><h1>Native test</h1><p><a href="/two">Next page</a></p></html>').encode()
        self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Fixture)
threading.Thread(target=server.serve_forever,daemon=True).start()
root=tk.Tk();root.withdraw();app=Browser(root);root.geometry('1050x740-12000-12000');root.deiconify()
def pump(predicate,seconds=8):
    limit=time.monotonic()+seconds
    while time.monotonic()<limit:
        root.update()
        if predicate():return
        time.sleep(.015)
    raise AssertionError('timeout: '+app.status.get())
try:
    pump(lambda: app.active is not None and 'Trash Browser' in root.title() and len(app.canvas.find_all())>20)
    assert any('Steam' in app.canvas.itemcget(i,'text') for i in app.canvas.find_all())
    app.address.delete(0,'end'); app.address.insert(0,'http://127.0.0.1:'+str(server.server_port)+'/one')
    app.navigate(app.address.get());pump(lambda: '/one' in root.title())
    assert any('Native' in app.canvas.itemcget(i,'text') for i in app.canvas.find_all())
    i=next(i for i in app.canvas.find_all() if app.canvas.itemcget(i,'text')=='Next')
    assert app.canvas.tag_bind(app.canvas.gettags(i)[0],'<Button-1>')
    x1,y1,x2,y2=app.canvas.bbox(i);cx=(x1+x2)//2;cy=(y1+y2)//2
    app.canvas.event_generate('<Motion>',x=cx,y=cy);root.update()
    app.canvas.event_generate('<Button-1>',x=cx,y=cy);pump(lambda:'/two' in root.title())
    app.back.invoke();pump(lambda:'/one' in root.title());app.fwd.invoke();pump(lambda:'/two' in root.title())
    old_id=app.active;app.send('new');pump(lambda:app.active!=old_id and 'Trash Browser' in root.title())
    app.send('close');pump(lambda:app.active==old_id and '/two' in root.title())
    print('NATIVE_TK_PASS: real HTTP, canvas glyphs, link click, back/forward, tabs, close')
finally:
    app.shutdown();server.shutdown()
