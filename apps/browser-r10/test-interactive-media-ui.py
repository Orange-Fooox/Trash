import time,threading,tkinter as tk,base64,json
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from window import Browser
PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9XQAAAAASUVORK5CYII=')
release=threading.Event();never_started=threading.Event()
page='<title>Media</title><h1>FIRST CONTENT</h1><button id="go">Click</button><p id="out">CLICK0</p><div style="height:1800px"></div><img src="%s" width="100" height="100"><script>let count=0;document.getElementById("go").onclick=async()=>{const r=await fetch("/data");const d=await r.json();document.getElementById("out").textContent="CLICK"+(++count)+":"+d.ok}</script>'
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  ct='text/html';b=b''
  if self.path=='/slow.png': time.sleep(2);ct='image/png';b=PNG
  elif self.path=='/never.png':never_started.set();release.wait(8);ct='image/png';b=PNG
  elif self.path=='/data':ct='application/json';b=b'{"ok":true}'
  elif self.path=='/other':b=b'<title>Other</title><p>OTHER PAGE</p>'
  else:b=(page%('/never.png' if self.path=='/never' else '/slow.png')).encode()
  try:self.send_response(200);self.send_header('Content-Type',ct);self.end_headers();self.wfile.write(b)
  except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
 def log_message(self,*args):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=srv.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(srv.server_address[1]);root=tk.Tk();root.withdraw();app=Browser(root);root.geometry('1220x780-12000-12000');root.deiconify()
def view():return app.data.get(app.active,{})
def text(s):return s in ' '.join(app.canvas.itemcget(i,'text') for i in app.canvas.find_all() if app.canvas.type(i)=='text')
def pump(p,seconds=10):
 limit=time.monotonic()+seconds
 while time.monotonic()<limit:
  root.update()
  if p():return
  time.sleep(.015)
 raise AssertionError('timeout '+app.status.get()+' / '+str(view().get('url')))
def click_widget():
 return next(w for w in app.page_controls if isinstance(w,tk.Button) and w.cget('text')=='Click' and str(w.cget('state'))=='normal')
try:
 pump(lambda:app.active is not None and app.home_visible)
 t=time.monotonic();app.navigate(url+'/slow')
 pump(lambda:text('FIRST CONTENT') and view().get('loading'))
 first=time.monotonic()-t
 pump(lambda:view().get('interactive') and view().get('loading') and any(isinstance(w,tk.Button) and w.cget('text')=='Click' and str(w.cget('state'))=='normal' for w in app.page_controls))
 available=time.monotonic()-t
 assert not view().get('images')
 click_widget().invoke();pump(lambda:text('CLICK1:true'));clicked=time.monotonic()-t
 assert view().get('loading') and clicked<1.5, clicked
 pump(lambda:not view().get('loading') and bool(view().get('images')))
 full=time.monotonic()-t;assert text('CLICK1:true') and full>=1.9 and full-clicked>.5
 print(json.dumps({'first_ms':round(first*1000),'interactive_ms':round(available*1000),'click_ms':round(clicked*1000),'full_ms':round(full*1000),'native_images':len(app.image_refs)}))
 app.navigate(url+'/never');pump(lambda:view().get('interactive') and view().get('loading') and never_started.is_set())
 click_widget().invoke();pump(lambda:text('CLICK1:true'));assert view().get('loading')
 app.navigate(url+'/other');pump(lambda:text('OTHER PAGE') and not view().get('loading'))
 app.send('back');pump(lambda:view().get('mediaIncomplete') and text('CLICK1:true'))
 click_widget().invoke();pump(lambda:text('CLICK2:true'))
 print('PASS native web click before slow/blocked image, navigation, back retains JS and fetch')
finally:
 release.set();app.shutdown();srv.shutdown()
