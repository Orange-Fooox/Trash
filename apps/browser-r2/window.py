"""Trash Browser native shell — Blueprint design. Page glyph positions arrive from Trash WASM."""
import json, os, queue, subprocess, sys, threading, tkinter as tk
from tkinter import filedialog, font as tkfont
from pathlib import Path
ROOT=Path(__file__).resolve().parent
NODE=sys.argv[1] if len(sys.argv)>1 else 'node'
BG='#f6f8fc'; WHITE='#ffffff'; INK='#101e50'; MUTED='#5f6a81'; BLUE='#1649ff'; LINE='#aab5d2'; LIGHT='#e7edff'
FONT='Segoe UI' if os.name=='nt' else 'DejaVu Sans'
def glyph_color(v,fallback):return '#%06x'%v if isinstance(v,int) and 0<=v<=0xffffff else fallback

class Browser:
    def __init__(self,root):
        self.root=root; self.active=None; self.req=0; self.pending={}; self.data={}
        self.inbox=queue.Queue(); self.resize_job=None; self.last_cols=84; self.home_visible=False
        self.proc=subprocess.Popen([NODE,str(ROOT/'browser.cjs'),'--worker'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=None,text=True,encoding='utf-8',bufsize=1,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
        threading.Thread(target=self.reader,daemon=True).start()
        root.title('Trash Browser');root.geometry('1220x780');root.minsize(720,480);root.configure(bg=BG);root.protocol('WM_DELETE_WINDOW',self.shutdown)
        top=tk.Frame(root,bg=BG);top.pack(fill='x')
        mark=tk.Canvas(top,width=58,height=36,highlightthickness=0,bg=BG);mark.pack(side='left')
        mark.create_polygon(17,14,36,14,32,28,21,28,fill=BLUE,outline='')
        mark.create_polygon(18,11,34,5,32,12,18,12,fill=INK,outline='')
        mark.bind('<Button-1>',lambda e:self.navigate('trash:start'))
        self.tabbar=tk.Frame(top,bg=BG);self.tabbar.pack(side='left',fill='x',expand=True,pady=(5,0))
        self.btn(top,'＋',lambda:self.send('new'),size=14).pack(side='left',padx=9)
        self.btn(top,'☰',lambda:self.menu(),size=15).pack(side='right',padx=9)
        tk.Frame(root,bg=LINE,height=1).pack(fill='x')
        nav=tk.Frame(root,bg=BG,padx=12,pady=9);nav.pack(fill='x')
        self.back=self.btn(nav,'←',lambda:self.send('back'),size=18);self.back.pack(side='left',padx=2)
        self.fwd=self.btn(nav,'→',lambda:self.send('forward'),size=18);self.fwd.pack(side='left',padx=2)
        self.btn(nav,'↻',lambda:self.send('reload'),size=17).pack(side='left',padx=2)
        self.btn(nav,'⌂',lambda:self.navigate('trash:start'),size=17).pack(side='left',padx=2)
        address_border=tk.Frame(nav,bg=BLUE,padx=1,pady=1);address_border.pack(side='left',fill='x',expand=True,padx=10)
        tk.Label(address_border,text='⌕',font=(FONT,15),bg=WHITE,fg=INK,padx=8).pack(side='left',fill='y')
        self.address=tk.Entry(address_border,relief='flat',font=(FONT,12),fg=INK,insertbackground=INK,bg=WHITE);self.address.pack(side='left',fill='x',expand=True,ipady=7,padx=(0,5));self.address.bind('<Return>',lambda _:self.navigate(self.address.get()))
        self.btn(nav,'☆',lambda:self.bookmark(),size=18).pack(side='left',padx=4)
        self.btn(nav,'↗',self.open_file,size=17).pack(side='left',padx=2)
        tk.Frame(root,bg=LINE,height=1).pack(fill='x')
        self.container=tk.Frame(root,bg=BG);self.container.pack(fill='both',expand=True)
        self.page=tk.Frame(self.container,bg=WHITE);self.canvas=tk.Canvas(self.page,bg=WHITE,highlightthickness=0);self.canvas.pack(side='left',fill='both',expand=True)
        sb=tk.Scrollbar(self.page,command=self.canvas.yview);sb.pack(side='right',fill='y');self.canvas.configure(yscrollcommand=sb.set)
        self.canvas.bind('<Configure>',self.resize);self.canvas.bind('<MouseWheel>',lambda e:self.canvas.yview_scroll(-int(e.delta/120) if e.delta else 0,'units'))
        self.canvas.bind('<Button-4>',lambda e:self.canvas.yview_scroll(-3,'units'));self.canvas.bind('<Button-5>',lambda e:self.canvas.yview_scroll(3,'units'))
        self.home=tk.Frame(self.container,bg=BG)
        self.status=tk.StringVar(value='Запуск Trash…');tk.Label(root,textvariable=self.status,bg=BG,fg=MUTED,anchor='w',padx=13,pady=3,font=(FONT,9)).pack(fill='x')
        self.fonts={};self.basefont=tkfont.nametofont('TkFixedFont').copy();self.basefont.configure(size=11)
        self.cell=max(8,self.basefont.measure('M'));self.line=max(21,self.basefont.metrics('linespace')+6);self.bookmarks=[('GitHub','https://github.com/Orange-Fooox/Trash'),('YouTube','https://www.youtube.com/'),('VK','https://vk.com/'),('Wikipedia','https://www.wikipedia.org/')]
        root.bind('<Control-l>',lambda _:self.focus_address());root.bind('<Control-t>',lambda _:self.send('new'));root.bind('<Control-w>',lambda _:self.send('close'));root.bind('<Alt-Left>',lambda _:self.send('back'));root.bind('<Alt-Right>',lambda _:self.send('forward'))
        root.after(30,self.poll);root.after(40,lambda:self.send('new',cols=100))
    def btn(self,parent,label,action,size=11,blue=False):
        return tk.Button(parent,text=label,command=action,relief='flat',borderwidth=0,bg=BLUE if blue else BG,fg=WHITE if blue else INK,activebackground='#305fff' if blue else LIGHT,activeforeground=WHITE if blue else INK,font=(FONT,size,'bold' if blue else 'normal'),padx=8,pady=5,cursor='hand2',highlightthickness=0)
    def menu(self):
        m=tk.Menu(self.root,tearoff=False);m.add_command(label='Новая вкладка',command=lambda:self.send('new'));m.add_command(label='Открыть HTML / TXT',command=self.open_file);m.add_command(label='Начальная страница',command=lambda:self.navigate('trash:start'));m.add_command(label='Закрыть вкладку',command=lambda:self.send('close'));m.tk_popup(self.root.winfo_pointerx(),self.root.winfo_pointery())
    def bookmark(self):
        if self.active in self.data:
            v=self.data[self.active]
            if v['url'].startswith('http') and not any(u==v['url'] for _,u in self.bookmarks):
                self.bookmarks.append((v['title'][:22],v['url']));self.status.set('Закладка добавлена')
    def reader(self):
        try:
            for line in self.proc.stdout:self.inbox.put(json.loads(line))
        except Exception as e:self.inbox.put({'ok':False,'error':str(e)})
        finally:self.inbox.put({'ok':False,'error':'Движок остановлен'})
    def focus_address(self):self.address.focus_set();self.address.select_range(0,'end')
    def cols(self):return max(16,min(160,((self.container.winfo_width() if self.home_visible or self.canvas.winfo_width()<100 else self.canvas.winfo_width())-56)//self.cell))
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
            f=self.basefont.copy();f.configure(size=11*scale,weight='bold' if style&1 else 'normal',slant='italic' if style&2 else 'roman');self.fonts[key]=f
        return self.fonts[key]
    def label(self,p,t,size=12,bold=False,fg=INK,italic=False):
        return tk.Label(p,text=t,bg=BG,fg=fg,font=(FONT,size,'bold' if bold else ('italic' if italic else 'normal')),anchor='w')
    def rule(self,p):tk.Frame(p,bg=LINE,height=1).pack(fill='x',pady=16)
    def home_page(self,v):
        for w in self.home.winfo_children():w.destroy()
        main=tk.Frame(self.home,bg=BG,padx=30,pady=28);main.pack(side='left',fill='both',expand=True)
        tk.Frame(self.home,bg=LINE,width=1).pack(side='left',fill='y',pady=25)
        right=tk.Frame(self.home,bg=BG,width=282,padx=24,pady=28);right.pack(side='right',fill='y');right.pack_propagate(False)
        row=tk.Frame(main,bg=BG);row.pack(fill='x',pady=(16,27));logo=tk.Canvas(row,width=72,height=72,bg=BG,highlightthickness=0);logo.pack(side='left')
        logo.create_polygon(7,30,65,30,55,65,17,65,fill=BLUE,outline='')
        logo.create_polygon(8,20,58,6,51,27,10,27,fill=INK,outline='')
        self.label(row,'TRASH',34,True).pack(side='left',padx=(2,16))
        searchb=tk.Frame(row,bg=BLUE,padx=1,pady=1);searchb.pack(side='left',fill='x',expand=True,pady=13)
        self.home_search=tk.Entry(searchb,bg=WHITE,fg=INK,font=(FONT,12),relief='flat',insertbackground=INK);self.home_search.pack(side='left',fill='x',expand=True,padx=(9,0),ipady=11)
        self.home_search.insert(0,'');self.home_search.bind('<Return>',lambda _:self.navigate(self.home_search.get()))
        self.btn(searchb,'Поиск',lambda:self.navigate(self.home_search.get()),blue=True).pack(side='right',fill='y')
        self.label(main,'Поиск в DuckDuckGo',10,fg=MUTED).pack(anchor='w',pady=(0,10))
        self.label(main,'Быстрый,',36).pack(anchor='w')
        self.label(main,'аккуратный',36,True).pack(anchor='w')
        self.label(main,'браузер для дела',30,italic=True).pack(anchor='w',pady=(0,18))
        self.rule(main)
        row=tk.Frame(main,bg=BG);row.pack(fill='x');self.label(row,'Закладки',14,True).pack(side='left',padx=(0,10))
        for name,url in self.bookmarks[:6]:self.btn(row,name,lambda u=url:self.navigate(u)).pack(side='left',padx=2)
        self.rule(main)
        row=tk.Frame(main,bg=BG);row.pack(fill='x');self.label(row,'Игры',14,True).pack(side='left',padx=(0,22))
        for name,url in [('Steam','https://store.steampowered.com/'),('Epic','https://store.epicgames.com/'),('GOG','https://www.gog.com/'),('itch.io','https://itch.io/')]:
            self.btn(row,name+' ↗',lambda u=url:self.navigate(u)).pack(side='left',padx=5)
        self.label(right,'Недавние',20,True).pack(anchor='w',pady=(20,8));self.rule(right)
        recent=v.get('recent',[])
        if not recent:self.label(right,'Здесь появятся\nпосещённые сайты',11,fg=MUTED).pack(anchor='w',pady=14)
        for x in recent[:7]:
            self.btn(right,x['title'][:25],lambda u=x['url']:self.navigate(u)).pack(anchor='w')
            self.label(right,x['url'].split('/')[2][:32],9,fg=MUTED).pack(anchor='w',padx=8,pady=(0,9))
        self.rule(right);self.label(right,'TRASH / WASM',10,True,fg=BLUE).pack(anchor='w')
    def paint(self,v,reset=True):
        pos=0 if reset else self.canvas.yview()[0]
        self.root.title(v['title'][:100]+' — Trash Browser');self.address.delete(0,'end');self.address.insert(0,'' if v['url']=='trash:start' else v['url'])
        self.back.configure(state='normal' if v['canBack'] else 'disabled');self.fwd.configure(state='normal' if v['canForward'] else 'disabled')
        for w in self.tabbar.winfo_children():w.destroy()
        for t in v['tabs']:
            active=t['id']==v['id'];f=tk.Frame(self.tabbar,bg=BLUE if active else LINE,padx=1,pady=1);f.pack(side='left',padx=(0,3))
            b=self.btn(f,'Новая вкладка' if t['title']=='Trash Browser' else t['title'][:27],lambda i=t['id']:self.select(i));b.configure(bg=WHITE if active else BG,font=(FONT,10,'bold' if active else 'normal'));b.pack(side='left')
            if active:self.btn(f,'×',lambda:self.send('close'),size=11).pack(side='right')
        if v['url']=='trash:start':
            self.page.pack_forget();self.home_visible=True;self.home.pack(fill='both',expand=True);self.home_page(v)
            self.primary_status='Trash 0.2 · собственный движок WASM · DuckDuckGo';self.status.set(self.primary_status);return
        self.home.pack_forget();self.home_visible=False;self.page.pack(fill='both',expand=True)
        self.canvas.delete('all');self.canvas.configure(bg=glyph_color(v.get('background'),WHITE))
        for i,r in enumerate(v['runs']):
            x=28+r['x']*self.cell;y=28+r['y']*self.line;f=self.get_font(r['style'],r['scale']);tag='run'+str(i)
            if r.get('bg',-1)>=0:self.canvas.create_rectangle(x,y,x+max(self.cell,f.measure(r['text'])),y+self.line*r['scale'],outline='',fill=glyph_color(r['bg'],WHITE),tags=(tag,))
            self.canvas.create_text(x,y,anchor='nw',text=r['text'],font=f,fill=glyph_color(r.get('fg'),BLUE if r['href'] else '#1a2730'),tags=(tag,))
            if r['href'] or (v.get('js') and r.get('node',0)>0):
                self.canvas.tag_bind(tag,'<Enter>',lambda e,h=r['href']:self.hover(h))
                self.canvas.tag_bind(tag,'<Leave>',lambda e:self.unhover())
                self.canvas.tag_bind(tag,'<Button-1>',lambda e,h=r['href'],n=r.get('node',0):self.send('click',value=h,node=n))
        self.canvas.configure(scrollregion=(0,0,max(self.canvas.winfo_width(),500),max(self.canvas.winfo_height(),v['height']*self.line+70)),yscrollincrement=self.line)
        self.canvas.yview_moveto(pos)
        self.primary_status='Trash WASM · CSS: '+str(v.get('cssRules',0))+' · JS: '+('sandbox' if v.get('js') else 'нет')+(' · ограниченные функции' if v.get('jsErrors') else '')+(' · документ обрезан' if v['truncated'] else '')
        self.status.set(self.primary_status)
    def hover(self,h):self.canvas.configure(cursor='hand2');self.status.set(h[:300] if h else 'Элемент страницы')
    def unhover(self):self.canvas.configure(cursor='');self.status.set(getattr(self,'primary_status','Trash WASM'))
    def resize(self,e):
        if self.resize_job:self.root.after_cancel(self.resize_job)
        self.resize_job=self.root.after(180,self.reflow)
    def reflow(self):
        self.resize_job=None
        if self.active and not self.home_visible and self.cols()!=self.last_cols:self.send('resize')
    def shutdown(self):
        try:self.proc.terminate()
        except Exception:pass
        self.root.destroy()

if __name__=='__main__':
    root=tk.Tk();app=Browser(root);root.mainloop()
