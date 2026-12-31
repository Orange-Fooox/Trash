import time, tkinter as tk, threading
from http.server import HTTPServer,BaseHTTPRequestHandler
from window import Browser
doc=b'''<html><head><title>R8 Observer Native</title><style>body{margin:0}#spacer{height:1300px}#target{height:100px;width:80px}#tail{height:1300px}</style></head><body><output id="result">pending</output><div id="spacer"></div><div id="target">Target</div><div id="tail"></div><script>new IntersectionObserver(es=>{document.getElementById("result").textContent=es[0].isIntersecting?"Visible":"Hidden"},{threshold:[0,.5,1]}).observe(document.getElementById("target"))</script></body></html>'''
class H(BaseHTTPRequestHandler):
 def do_GET(self):
  self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(doc)
 def log_message(self,*a):pass
server=HTTPServer(('127.0.0.1',0),H);threading.Thread(target=server.serve_forever,daemon=True).start()
root=tk.Tk();root.withdraw();app=Browser(root);root.geometry('1220x780-12000-12000');root.deiconify()
def pump(fn,seconds=15):
 end=time.monotonic()+seconds
 while time.monotonic()<end:
  root.update()
  if fn():return
  time.sleep(.025)
 raise AssertionError('timeout: '+app.status.get())
def word(s):
 v=app.data.get(app.active,{})
 return any(r.get('text')==s for r in v.get('runs',[]))
try:
 pump(lambda:app.active is not None and app.home_visible)
 app.navigate('http://127.0.0.1:'+str(server.server_port))
 pump(lambda:word('Hidden') and app.data[app.active].get('observers')==1 and not app.pending)
 v=app.data[app.active];r=next(r for r in v['runs'] if r.get('text')=='Target')
 app.canvas.yview_moveto(max(0,(r['py']-100)/v['heightPx']))
 pump(lambda:word('Visible') and not app.pending)
 app.canvas.yview_moveto(0)
 pump(lambda:word('Hidden') and not app.pending)
 print('PASS native scroll -> actual geometry -> JS observer -> updated canvas document')
finally:app.shutdown();server.shutdown()
