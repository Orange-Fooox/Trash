import tkinter as tk, time, threading, base64
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from window import Browser
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9XQAAAAASUVORK5CYII=')
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/avatar.png':
   time.sleep(1.5);self.send_response(200);self.send_header('Content-Type','image/png');self.end_headers();self.wfile.write(png)
  else:
   self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b'<title>Placeholder</title><div><a href="/profile"><img src="/avatar.png" width="24" height="24" alt="LONG USER NAME"></a> RepoTitle</div>')
 def log_message(self,*args):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=srv.serve_forever,daemon=True).start()
root=tk.Tk();root.withdraw();app=Browser(root);root.geometry('1220x780-12000-12000');root.deiconify()
def view():return app.data.get(app.active,{})
def pump(p,seconds=12):
 end=time.monotonic()+seconds
 while time.monotonic()<end:
  root.update()
  if p():return
  time.sleep(.02)
 raise AssertionError('timeout '+app.status.get())
def run(kind):return next(x for x in view()['runs'] if x['kind']==kind and x.get('text')=='LONG USER NAME')
def title():return next(x for x in view()['runs'] if x.get('text')=='RepoTitle')
try:
 pump(lambda:app.active and app.home_visible)
 app.navigate('http://127.0.0.1:'+str(srv.server_address[1]))
 pump(lambda:view().get('loading') and any(x['kind']=='image-placeholder' for x in view().get('runs',[])))
 before=run('image-placeholder');t=title();tag='image-placeholder-'+str(before['node'])
 assert app.canvas.find_withtag(tag)
 assert not any(app.canvas.type(i)=='text' and 'LONG USER NAME' in app.canvas.itemcget(i,'text') for i in app.canvas.find_all())
 pump(lambda:not view().get('loading') and bool(view().get('images')))
 after=run('image');tt=title()
 assert all(before[k]==after[k] for k in ('px','py','width','height'))
 assert t['px']==tt['px'] and t['py']==tt['py']
 assert app.image_refs
 print('PASS native placeholder avatar 24x24 before/after, title stable, alt never overlaps')
finally:app.shutdown();srv.shutdown()
