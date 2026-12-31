import tkinter as tk, time, threading,re
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from window import Browser
source=Path(__file__).with_name('test-r10-shadow.cjs').read_text(encoding='utf-8')
html=re.search(r'const html=`(.*?)`;\s*const s=await',source,re.S).group(1).encode()
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(html)
 def log_message(self,*args):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=srv.serve_forever,daemon=True).start()
root=tk.Tk();root.withdraw();app=Browser(root);root.geometry('1220x780-12000-12000');root.deiconify()
def view():return app.data.get(app.active,{})
def text(s):return s in ' '.join(app.canvas.itemcget(i,'text') for i in app.canvas.find_all() if app.canvas.type(i)=='text')
def color(s):
 i=next(i for i in app.canvas.find_all() if app.canvas.type(i)=='text' and app.canvas.itemcget(i,'text')==s)
 return app.canvas.itemcget(i,'fill')
def pump(p,seconds=10):
 limit=time.monotonic()+seconds
 while time.monotonic()<limit:
  root.update()
  if p():return
  time.sleep(.025)
 raise AssertionError('timeout '+app.status.get()+str(view().get('jsErrors')))
def click(s):
 w=next(w for w in app.page_controls if isinstance(w,tk.Button) and w.cget('text')==s and str(w.cget('state'))=='normal')
 w.invoke()
try:
 pump(lambda:app.active is not None and app.home_visible)
 app.navigate('http://127.0.0.1:'+str(srv.server_address[1])+'/')
 pump(lambda:text('DOMPASS') and not view().get('loading'))
 assert text('OutsideRed') and text('InsideBlue') and text('NamedLight') and text('DefaultLight') and text('EmptyFallback') and text('OutsidePanel')
 assert not any(text(word) for word in ('UNSLOTTED','BADFALLBACK','BADDEFAULT','HiddenPanel'))
 assert color('OutsideRed').lower()=='#d00000' and color('InsideBlue').lower()=='#0000cc' and color('NamedLight').lower()=='#008800'
 click('ShadowClick');pump(lambda:text('AfterShadowClick') and text('OpenRetarget') and text('BADFALLBACK'))
 assert not text('EmptyFallback')
 click('ClosedClick');pump(lambda:text('ClosedRetarget'))
 assert not view().get('jsErrors')
 print('PASS native shadow roots, scope colors, slots and actual open/closed widget clicks')
finally:app.shutdown();srv.shutdown()
