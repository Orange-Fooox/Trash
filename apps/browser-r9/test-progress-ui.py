import sys,time,threading,tkinter as tk
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from window import Browser
from urllib.parse import urlsplit
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  name=urlsplit(self.path).path
  if name=='/slow.css':
   time.sleep(1.7);body=b'p{color:#123456}';ct='text/css'
  elif name=='/slow.js':
   time.sleep(1.7);body=b'document.querySelector("#text").textContent="FINISHED";';ct='text/javascript'
  elif name=='/b':
   body=b'<title>B</title><p>SECOND PAGE</p>';ct='text/html'
  else:
   body=b'<title>A</title><link rel="stylesheet" href="/slow.css"><p id="text">INITIAL HTML</p><input type="text" value="before"><script src="/slow.js"></script>';ct='text/html'
  try:self.send_response(200);self.send_header('Content-Type',ct);self.end_headers();self.wfile.write(body)
  except BrokenPipeError:pass
 def log_message(self,*args):pass
http=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=http.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(http.server_address[1])
root=tk.Tk();root.withdraw();app=Browser(root);root.geometry('1220x780-12000-12000');root.deiconify()
def pump(p,seconds=6):
 limit=time.monotonic()+seconds
 while time.monotonic()<limit:
  root.update()
  if p():return
  time.sleep(.02)
 raise AssertionError('timeout '+app.status.get())
def text(s):return s in ' '.join(app.canvas.itemcget(i,'text') for i in app.canvas.find_all() if app.canvas.type(i)=='text')
def loading():return bool(app.data.get(app.active,{}).get('loading'))
paint_calls=[]
original_paint=app.paint
def count_paint(v,reset=True):
 paint_calls.append((v.get('url'),v.get('loading'),v.get('loadRevision')))
 original_paint(v,reset)
app.paint=count_paint
try:
 pump(lambda:app.active is not None and app.home_visible)
 t=time.monotonic();app.navigate(url+'/a');pump(lambda:text('INITIAL HTML') and loading())
 first=time.monotonic()-t;assert first<1.2,first
 assert 'HTML получен' in app.status.get(),app.status.get()
 assert any(isinstance(w,tk.Entry) and str(w.cget('state'))=='disabled' for w in app.page_controls)
 before=len(paint_calls);pump(lambda:not loading() and text('FINISHED'));total=time.monotonic()-t
 assert total>=1.5,total
 assert any(isinstance(w,tk.Entry) and str(w.cget('state'))=='normal' for w in app.page_controls)
 assert len(paint_calls)-before<=3,paint_calls
 app.navigate(url+'/a');pump(lambda:loading() and text('INITIAL HTML'));app.navigate(url+'/b');pump(lambda:text('SECOND PAGE') and not loading())
 limit=time.monotonic()+2.0
 while time.monotonic()<limit:root.update();time.sleep(.02)
 assert text('SECOND PAGE') and not text('FINISHED'),paint_calls
 print('GUI_PROGRESS_PASS first_ms=%d total_ms=%d paint_updates=%d stale=0'%(first*1000,total*1000,len(paint_calls)-before))
finally:
 app.shutdown();http.shutdown()
