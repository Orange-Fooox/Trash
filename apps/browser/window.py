"""Native Tk window. No browser engine in this host; all page layouts arrive from Trash."""
import json, os, queue, subprocess, sys, threading, tkinter as tk
from tkinter import filedialog, font as tkfont
from pathlib import Path

ROOT=Path(__file__).resolve().parent
NODE=sys.argv[1] if len(sys.argv)>1 else 'node'
BG='#f4f5f4'; INK='#182732'; BAR='#15242d'; MUTED='#b6c6cf'; ACCENT='#73c9dc'; LINK='#126184'

class Browser:
    def __init__(self,root):
        self.root=root; self.active=None; self.req=0; self.pending={}; self.tabs={}; self.data={}
        self.inbox=queue.Queue(); self.resize_job=None; self.last_cols=84
        self.proc=subprocess.Popen([NODE,str(ROOT/'browser.cjs'),'--worker'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=None, text=True, encoding='utf-8', bufsize=1,
                                   creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
        threading.Thread(target=self.reader,daemon=True).start()
        root.title('Trash Browser'); root.geometry('1050x790');root.minsize(650,440);root.configure(bg=BG)
        root.protocol('WM_DELETE_WINDOW',self.shutdown)
        top=tk.Frame(root,bg=BAR);top.pack(fill='x')
        brand=tk.Label(top,text='TRASH  /  BROWSER',fg=ACCENT,bg=BAR,font=('TkFixedFont',12,'bold'),padx=14,pady=10);brand.pack(side='left')
        self.tabbar=tk.Frame(top,bg=BAR);self.tabbar.pack(side='left',fill='x',expand=True)
        self.btn(top,'＋',lambda:self.send('new'),dark=True).pack(side='right',padx=10)
        nav=tk.Frame(root,bg='#dfe7e8',padx=9,pady=8);nav.pack(fill='x')
        self.back=self.btn(nav,'←',lambda:self.send('back'));self.back.pack(side='left',padx=2)
        self.fwd=self.btn(nav,'→',lambda:self.send('forward'));self.fwd.pack(side='left',padx=2)
        self.btn(nav,'↻',lambda:self.send('reload')).pack(side='left',padx=2)
        self.btn(nav,'⌂',lambda:self.navigate('trash:start')).pack(side='left',padx=2)
        self.address=tk.Entry(nav,relief='flat',font=('TkDefaultFont',13),fg=INK,insertbackground=INK,bg='white');self.address.pack(side='left',fill='x',expand=True,ipady=8,padx=(8,5));self.address.bind('<Return>',lambda _:self.navigate(self.address.get()))
        self.btn(nav,'Открыть',lambda:self.navigate(self.address.get())).pack(side='left',padx=2)
        self.btn(nav,'Файл',self.open_file).pack(side='left',padx=2)
        links=tk.Frame(root,bg='#e7edee',padx=10,pady=4);links.pack(fill='x')
        for word,url in [('DuckDuckGo','https://html.duckduckgo.com/html/'),('Steam','https://store.steampowered.com/'),('Epic','https://store.epicgames.com/'),('GOG','https://www.gog.com/'),('itch.io','https://itch.io/')]:
            self.btn(links,word,lambda u=url:self.navigate(u)).pack(side='left',padx=4)
        page=tk.Frame(root,bg=BG);page.pack(fill='both',expand=True)
        self.canvas=tk.Canvas(page,bg=BG,highlightthickness=0);self.canvas.pack(side='left',fill='both',expand=True)
        sb=tk.Scrollbar(page,command=self.canvas.yview);sb.pack(side='right',fill='y');self.canvas.configure(yscrollcommand=sb.set)
        self.canvas.bind('<Configure>',self.resize);self.canvas.bind('<MouseWheel>',lambda e:self.canvas.yview_scroll(-int(e.delta/120) if e.delta else 0,'units'))
        self.canvas.bind('<Button-4>',lambda e:self.canvas.yview_scroll(-3,'units'));self.canvas.bind('<Button-5>',lambda e:self.canvas.yview_scroll(3,'units'))
        self.status=tk.StringVar(value='Запуск движка Trash…');tk.Label(root,textvariable=self.status,bg=BAR,fg=MUTED,anchor='w',padx=13,pady=4).pack(fill='x')
        self.fonts={};self.basefont=tkfont.nametofont('TkFixedFont').copy();self.basefont.configure(size=11)
        self.cell=max(8,self.basefont.measure('M'));self.line=max(21,self.basefont.metrics('linespace')+6)
        root.bind('<Control-l>',lambda _:self.focus_address());root.bind('<Control-t>',lambda _:self.send('new'))
        root.bind('<Control-w>',lambda _:self.send('close'))
        root.bind('<Alt-Left>',lambda _:self.send('back'));root.bind('<Alt-Right>',lambda _:self.send('forward'))
        root.after(30,self.poll);root.after(40,lambda:self.send('new'))
    def btn(self,parent,label,action,dark=False):
        return tk.Button(parent,text=label,command=action,relief='flat',borderwidth=0,bg=BAR if dark else '#dfe7e8',fg='white' if dark else INK,activebackground='#507784' if dark else '#cad9dc',activeforeground='white' if dark else INK,padx=7,pady=5,cursor='hand2')
    def reader(self):
        try:
            for line in self.proc.stdout:self.inbox.put(json.loads(line))
        except Exception as e:self.inbox.put({'ok':False,'error':str(e)})
        finally:self.inbox.put({'ok':False,'error':'Движок остановлен'})
    def focus_address(self):self.address.focus_set();self.address.select_range(0,'end')
    def cols(self): return max(16,min(160,(self.canvas.winfo_width()-56)//self.cell))
    def send(self,cmd,**kw):
        if cmd!='new' and self.active is None:return
        self.req+=1;d={'req':self.req,'cmd':cmd,'id':self.active,'cols':self.cols(),**kw};self.pending[self.req]=cmd;self.last_cols=d['cols']
        if cmd not in ('resize','select'):self.status.set('Загрузка…')
        try:self.proc.stdin.write(json.dumps(d,ensure_ascii=False)+'\n');self.proc.stdin.flush()
        except (OSError,BrokenPipeError):self.status.set('Движок недоступен')
    def navigate(self,value):self.send('navigate',value=value)
    def open_file(self):
        p=filedialog.askopenfilename(filetypes=[('HTML / текст','*.html *.htm *.txt'),('Все файлы','*')])
        if p:self.send('file',path=p)
    def select(self,id):
        if id==self.active:return
        self.active=id;self.send('select')
    def poll(self):
        try:
            while True:
                r=self.inbox.get_nowait();cmd=self.pending.pop(r.get('req'),None)
                if r.get('ok'):
                    v=r['value'];self.data[v['id']]=v
                    if cmd in ('new','close') or self.active is None:self.active=v['id']
                    if v['id']==self.active:self.paint(v,reset=cmd not in ('resize','select'))
                else:self.status.set(r.get('error','Ошибка'))
        except queue.Empty:pass
        self.root.after(30,self.poll)
    def get_font(self,style,scale):
        key=(style,scale)
        if key not in self.fonts:
            f=self.basefont.copy();f.configure(size=11*scale,weight='bold' if style&1 else 'normal',slant='italic' if style&2 else 'roman')
            self.fonts[key]=f
        return self.fonts[key]
    def paint(self,v,reset=True):
        pos=0 if reset else self.canvas.yview()[0]
        self.root.title(v['title'][:100]+' — Trash Browser');self.address.delete(0,'end');self.address.insert(0,v['url'])
        self.back.configure(state='normal' if v['canBack'] else 'disabled');self.fwd.configure(state='normal' if v['canForward'] else 'disabled')
        for w in self.tabbar.winfo_children():w.destroy()
        for t in v['tabs']:
            b=self.btn(self.tabbar,t['title'][:26] or 'Новая вкладка',lambda i=t['id']:self.select(i),dark=True)
            if t['id']==v['id']:b.configure(bg='#335663',fg='white')
            b.pack(side='left',padx=2)
        self.btn(self.tabbar,'×',lambda:self.send('close'),dark=True).pack(side='left',padx=2)
        self.canvas.delete('all')
        # Trash supplies the text, coordinates, style and links; Tk only draws glyphs.
        for i,r in enumerate(v['runs']):
            x=28+r['x']*self.cell;y=28+r['y']*self.line;f=self.get_font(r['style'],r['scale']);tag='run'+str(i)
            self.canvas.create_text(x,y,anchor='nw',text=r['text'],font=f,fill=LINK if r['href'] else INK,tags=(tag,))
            if r['href']:
                self.canvas.tag_bind(tag,'<Enter>',lambda e,h=r['href']:self.hover(h))
                self.canvas.tag_bind(tag,'<Leave>',lambda e:self.unhover())
                self.canvas.tag_bind(tag,'<Button-1>',lambda e,h=r['href']:self.send('link',value=h))
        self.canvas.configure(scrollregion=(0,0,max(self.canvas.winfo_width(),500),max(self.canvas.winfo_height(),v['height']*self.line+70)),yscrollincrement=self.line)
        self.canvas.yview_moveto(pos);self.primary_status=f"Trash WASM · {len(v['runs'])} фрагментов"+(' · документ обрезан' if v['truncated'] else '')
        self.status.set(self.primary_status)
    def hover(self,h):self.canvas.configure(cursor='hand2');self.status.set(h[:300])
    def unhover(self):self.canvas.configure(cursor='');self.status.set(getattr(self,'primary_status','Trash WASM'))
    def resize(self,e):
        if self.resize_job:self.root.after_cancel(self.resize_job)
        self.resize_job=self.root.after(180,self.reflow)
    def reflow(self):
        self.resize_job=None
        if self.active and self.cols()!=self.last_cols:self.send('resize')
    def shutdown(self):
        try:self.proc.terminate()
        except Exception:pass
        self.root.destroy()

if __name__=='__main__':
    root=tk.Tk();app=Browser(root);root.mainloop()
