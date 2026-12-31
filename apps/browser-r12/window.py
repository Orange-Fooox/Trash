"""Trash Browser native shell — Blueprint design. Page glyph positions arrive from Trash WASM."""
import base64, io, json, os, queue, subprocess, sys, threading, tkinter as tk
from tkinter import filedialog, font as tkfont, ttk
from pathlib import Path
ROOT=Path(__file__).resolve().parent
NODE=sys.argv[1] if len(sys.argv)>1 else 'node'
sys.path.insert(0,str(ROOT/'pydeps'))
try:
    from PIL import Image, ImageTk
except ImportError:
    Image=ImageTk=None
BG='#f6f8fc'; WHITE='#ffffff'; INK='#101e50'; MUTED='#5f6a81'; BLUE='#1649ff'; LINE='#aab5d2'; LIGHT='#e7edff'
FONT='Segoe UI' if os.name=='nt' else 'DejaVu Sans'
def glyph_color(v,fallback):return '#%06x'%v if isinstance(v,int) and 0<=v<=0xffffff else fallback

class Browser:
    def __init__(self,root):
        self.root=root; self.active=None; self.req=0; self.pending={}; self.data={}
        self.inbox=queue.Queue(); self.resize_job=None; self.last_cols=84; self.home_visible=False; self.input_widgets={}; self.check_widgets={}; self.radio_vars={}; self.image_refs=[]; self.page_controls=[]; self.timer_job=None; self.viewport_job=None; self.sent_viewports={}; self.latest_nav={}; self.render_loading=False; self.render_interactive=True; self.discard_controls=False
        self.proc=subprocess.Popen([NODE,str(ROOT/'browser.cjs'),'--worker','--progressive'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=None,text=True,encoding='utf-8',bufsize=1,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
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
        sb=tk.Scrollbar(self.page,command=self.canvas.yview);sb.pack(side='right',fill='y');self.canvas.configure(yscrollcommand=lambda a,b:self.scroll_changed(sb,a,b))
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
    def cols(self):return max(16,min(512,((self.container.winfo_width() if self.home_visible or self.canvas.winfo_width()<100 else self.canvas.winfo_width())-56)//self.cell))
    def viewport(self,reset=False):
        w=self.container.winfo_width() if self.home_visible or self.canvas.winfo_width()<100 else self.canvas.winfo_width()
        h=self.container.winfo_height() if self.home_visible or self.canvas.winfo_height()<100 else self.canvas.winfo_height()
        return {'width':max(100,w),'height':max(100,h),'scrollX':0,'scrollY':0 if reset else max(0,int(self.canvas.canvasy(0)))}
    def scroll_changed(self,sb,a,b):
        sb.set(a,b)
        self.schedule_viewport()
    def schedule_viewport(self):
        if self.viewport_job is not None:return
        self.viewport_job=self.root.after(100,self.sync_viewport)
    def sync_viewport(self):
        self.viewport_job=None
        if self.active is None or self.home_visible or self.pending:return
        v=self.data.get(self.active,{})
        if not v.get('observers',0):return
        if self.sent_viewports.get(self.active)!=self.viewport():self.send('viewport')
    def send(self,cmd,**kw):
        if cmd!='new' and self.active is None:return
        navigation=cmd in ('navigate','link','reload','file','back','forward') or cmd=='click' and bool(kw.get('value'))
        if cmd in ('progress','tick') and self.latest_nav.get(self.active,0) in self.pending:return
        if navigation or cmd in ('new','close','select'):
            if self.timer_job is not None:
                try:self.root.after_cancel(self.timer_job)
                except tk.TclError:pass
                self.timer_job=None
        self.req+=1
        if navigation:self.latest_nav[self.active]=self.req
        vp=self.viewport(cmd in ('navigate','link','reload','new','file','back','forward'));d={'req':self.req,'cmd':cmd,'id':self.active,'cols':self.cols(),'viewport':vp,**kw};self.pending[self.req]=cmd;self.last_cols=d['cols'];self.sent_viewports[self.active]=vp
        if cmd not in ('resize','select','tick','viewport','progress'):self.status.set('Загрузка…')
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
                    v=r['value'];id=v['id'];old=self.data.get(id,{})
                    if cmd not in ('new','close') and (r.get('req') or 0)<self.latest_nav.get(id,0):continue
                    self.data[id]=v
                    if cmd in ('new','close') or self.active is None:self.active=id
                    if id==self.active:
                        if cmd=='progress' and old.get('url')==v.get('url') and old.get('loading')==v.get('loading') and old.get('loadRevision')==v.get('loadRevision'):
                            self.maybe_tick(v)
                        else:
                            self.discard_controls=bool(old.get('loading') and not old.get('interactive') and (v.get('interactive') or not v.get('loading')))
                            self.paint(v,reset=cmd not in ('resize','select','tick','viewport','progress'))
                            self.discard_controls=False
                else:self.status.set(r.get('error','Ошибка'))
        except queue.Empty:pass
        self.root.after(30,self.poll)
    def get_font(self,style,scale,pxsize=None,family=''):
        fs=int(pxsize or 16*scale);fam='Consolas' if style&4 or 'monospace' in family else ('Georgia' if 'serif' in family and 'sans-serif' not in family else FONT);key=(style,fs,fam)
        if key not in self.fonts:self.fonts[key]=tkfont.Font(family=fam,size=-max(9,min(60,fs)),weight='bold' if style&1 else 'normal',slant='italic' if style&2 else 'roman')
        return self.fonts[key]
    def current_values(self):
        vals={}
        for n,fn in self.input_widgets.items():
            try:vals[n]=fn()
            except tk.TclError:pass
        return vals
    def current_checks(self):
        vals={}
        for n,fn in self.check_widgets.items():
            try:vals[n]=bool(fn())
            except tk.TclError:pass
        return vals
    def action(self,node,href=''):
        v=self.data.get(self.active,{})
        if v.get('loading') and not v.get('interactive') and not href:return
        self.send('click',node=node,value=href,values=self.current_values(),checks=self.current_checks())
    def page_clear(self):
        self.canvas.delete('all')
        for w in self.page_controls:
            try:w.destroy()
            except tk.TclError:pass
        self.page_controls=[];self.input_widgets={};self.check_widgets={};self.radio_vars={};self.image_refs=[]
    def draw_image_placeholder(self,r):
        x,y=r['px'],r['py'];w,h=max(0,int(r['width'])),max(0,int(r['height']))
        if not w or not h:return
        tag='image-placeholder-'+str(r['node'])
        self.canvas.create_rectangle(x,y,x+w,y+h,fill=BG,outline=LINE,tags=(tag,))
        label=r.get('label','')[:256]
        if label and w>=32 and h>=18:
            f=self.get_font(0,1,10)
            while label and f.measure(label)>w-8:label=label[:-1]
            if label and f.metrics('linespace')<=h-2:self.canvas.create_text(x+4,y+h/2,anchor='w',text=label,fill=MUTED,font=f,tags=(tag,))
        if r.get('href'):
            self.canvas.tag_bind(tag,'<Enter>',lambda e,h=r['href']:self.hover(h));self.canvas.tag_bind(tag,'<Leave>',lambda e:self.unhover());self.canvas.tag_bind(tag,'<Button-1>',lambda e,n=r['node'],h=r['href']:self.action(n,h))
    def draw_image(self,r,v):
        asset=v.get('images',{}).get(str(r.get('node')));x,y=r['px'],r['py'];w,h=int(r['width']),int(r['height'])
        if not asset:return self.draw_image_placeholder(r)
        try:
            if Image is not None:
                im=Image.open(io.BytesIO(base64.b64decode(asset['data'])))
                if im.width*im.height>16000000 or w*h>16000000:raise ValueError('image size limit')
                im=im.resize((max(1,w),max(1,h)),Image.Resampling.LANCZOS);img=ImageTk.PhotoImage(im)
            else:
                img=tk.PhotoImage(data=asset['data']);step=max(1,(img.width()+w-1)//w,(img.height()+h-1)//h)
                if step>1:img=img.subsample(step,step)
            self.image_refs.append(img);tag='image-'+str(r['node']);self.canvas.create_image(x,y,anchor='nw',image=img,tags=(tag,))
            if r.get('href'):
                self.canvas.tag_bind(tag,'<Enter>',lambda e,h=r['href']:self.hover(h));self.canvas.tag_bind(tag,'<Leave>',lambda e:self.unhover());self.canvas.tag_bind(tag,'<Button-1>',lambda e,n=r['node'],h=r['href']:self.action(n,h))
        except Exception:self.draw_image_placeholder({**r,'label':r.get('text','')})
    def draw_background(self,r,v):
        if Image is None:return
        asset=v.get('images',{}).get(r.get('assetKey'));w,h=int(r['width']),int(r['height'])
        if not asset or w<1 or h<1 or w*h>16000000:return
        try:
            src=Image.open(io.BytesIO(base64.b64decode(asset['data']))).convert('RGBA')
            if src.width*src.height>16000000:return
            spec=r.get('bgSize','auto').strip().split()
            def dimension(x,total):
                try:return float(x[:-1])*total/100 if x.endswith('%') else float(x[:-2]) if x.endswith('px') else float(x)
                except (ValueError,TypeError):return None
            if spec and spec[0] in ('cover','contain'):
                scale=(max if spec[0]=='cover' else min)(w/src.width,h/src.height);ww=int(src.width*scale);hh=int(src.height*scale)
            else:
                ww=dimension(spec[0],w) if spec else None;hh=dimension(spec[1],h) if len(spec)>1 else None
                if ww is None and hh is None:ww,hh=src.size
                elif ww is None:ww=hh*src.width/src.height
                elif hh is None:hh=ww*src.height/src.width
            ww,hh=max(1,int(ww)),max(1,int(hh))
            if ww*hh>16000000:return
            src=src.resize((ww,hh),Image.Resampling.LANCZOS)
            pos=r.get('bgPosition','0% 0%').split()
            if len(pos)==1:pos.append('center')
            def at(word,free):
                if word in ('center',):return free//2
                if word in ('right','bottom'):return free
                if word in ('left','top'):return 0
                return int(dimension(word,free) or 0)
            x,y=at(pos[0],w-ww),at(pos[1],h-hh)
            repeat=r.get('bgRepeat','repeat').split()
            rx=repeat[0] in ('repeat','repeat-x');ry=(repeat[1] if len(repeat)>1 else repeat[0]) in ('repeat','repeat-y')
            xs=range(x%ww-ww,w,ww) if rx else [x];ys=range(y%hh-hh,h,hh) if ry else [y]
            if len(xs)*len(ys)>4096:return
            tile=Image.new('RGBA',(w,h),(0,0,0,0))
            for yy in ys:
                for xx in xs:
                    left,top=max(0,xx),max(0,yy);right,bottom=min(w,xx+ww),min(h,yy+hh)
                    if right>left and bottom>top:tile.alpha_composite(src.crop((left-xx,top-yy,right-xx,bottom-yy)),(left,top))
            img=ImageTk.PhotoImage(tile);self.image_refs.append(img);self.canvas.create_image(r['px'],r['py'],anchor='nw',image=img)
        except (ValueError,OSError,tk.TclError):pass
    def native_icon(self,r):
        if Image is None or not r.get('iconNode'):return None
        v=self.data.get(self.active,{});a=v.get('images',{}).get(str(r['iconNode']))
        if not a:return None
        try:
            w=max(1,min(48,int(r.get('iconWidth',16))));h=max(1,min(48,int(r.get('iconHeight',16))))
            im=Image.open(io.BytesIO(base64.b64decode(a['data'])))
            if im.width*im.height>16000000:return None
            img=ImageTk.PhotoImage(im.convert('RGBA').resize((w,h),Image.Resampling.LANCZOS));self.image_refs.append(img);return img
        except (ValueError,OSError,tk.TclError):return None
    def rounded_shape(self,x,y,w,h,radii,fill='',outline='',width=1):
        if not isinstance(radii,(list,tuple)) or len(radii)!=4 or not any(radii):
            return self.canvas.create_rectangle(x,y,x+w,y+h,fill=fill,outline=outline,width=width)
        a,b,c,d=[max(0,min(w/2,h/2,float(q))) for q in radii]
        pts=[x+a,y,x+w-b,y,x+w,y,x+w,y+b,x+w,y+h-c,x+w,y+h,x+w-c,y+h,x+d,y+h,x,y+h,x,y+h-d,x,y+a,x,y,x+a,y]
        return self.canvas.create_polygon(*pts,smooth=True,splinesteps=12,fill=fill,outline=outline,width=width)
    def draw_border(self,r):
        x,y,w,h=r['px'],r['py'],r['width'],r['height'];widths=r.get('widths',[0,0,0,0]);colors=r.get('colors',[0,0,0,0]);styles=r.get('styles',['solid']*4);rad=r.get('radius',[0]*4)
        if len(widths)==4 and widths[0]>0 and all(q==widths[0] for q in widths) and len(set(colors))==1 and colors[0]>=0 and all(q=='solid' for q in styles):
            v=widths[0];self.rounded_shape(x+v/2,y+v/2,max(0,w-v),max(0,h-v),rad,outline=glyph_color(colors[0],LINE),width=v);return
        coords=[(x,y+widths[0]/2,x+w,y+widths[0]/2),(x+w-widths[1]/2,y,x+w-widths[1]/2,y+h),(x,y+h-widths[2]/2,x+w,y+h-widths[2]/2),(x+widths[3]/2,y,x+widths[3]/2,y+h)]
        for i,q in enumerate(coords):
            if widths[i]<=0 or colors[i]<0 or styles[i] in ('none','hidden'):continue
            kw={'width':widths[i],'fill':glyph_color(colors[i],LINE)}
            if styles[i]=='dashed':kw['dash']=(max(2,int(widths[i]*3)),max(2,int(widths[i]*2)))
            elif styles[i]=='dotted':kw['dash']=(max(1,int(widths[i])),max(2,int(widths[i]*2)))
            self.canvas.create_line(*q,**kw)
    def draw_control(self,r,values,submit_node,checks):
        n=r['node'];kind=r['kind'];x,y=r['px'],r['py'];w,h=int(r['width']),int(r['height']);state='disabled' if self.render_loading and not self.render_interactive or r.get('disabled') else 'normal'
        font=self.get_font(r.get('style',0),1,r.get('fontPx',16))
        if kind=='button':
            widget=tk.Button(self.canvas,text=r.get('text','OK'),font=font,relief='raised',bg=glyph_color(r.get('bg'),'#e8ebf1'),fg=glyph_color(r.get('fg'),INK),command=lambda:self.action(n),state=state)
            icon=self.native_icon(r)
            if icon:widget.configure(image=icon,compound=r.get('iconPosition','right'))
        elif kind=='select':
            opts=r.get('options',[]);labels=[o['label'] for o in opts];widget=ttk.Combobox(self.canvas,values=labels,state='readonly' if state=='normal' else 'disabled')
            val=values.get(n,r.get('text',''));idx=next((i for i,o in enumerate(opts) if o['value']==val),0)
            if labels:widget.current(idx)
            self.input_widgets[n]=lambda w=widget,o=opts:o[w.current()]['value'] if o and w.current()>=0 else ''
        elif r.get('inputType')=='checkbox':
            var=tk.BooleanVar(self.canvas,value=checks.get(n,r.get('checked',False)));widget=tk.Checkbutton(self.canvas,variable=var,command=lambda:self.action(n),indicatoron=True,anchor='w',bg=glyph_color(r.get('bg'),WHITE),state=state);self.check_widgets[n]=var.get
        elif r.get('inputType')=='radio':
            key=(r.get('formId',0),r.get('name') or str(n));var=self.radio_vars.get(key)
            if var is None:var=tk.IntVar(self.canvas,value=-1);self.radio_vars[key]=var
            if checks.get(n,r.get('checked',False)):var.set(n)
            widget=tk.Radiobutton(self.canvas,variable=var,value=n,command=lambda:self.action(n),indicatoron=True,anchor='w',bg=glyph_color(r.get('bg'),WHITE),state=state);self.check_widgets[n]=lambda v=var,i=n:v.get()==i
        elif kind=='textarea':
            widget=tk.Text(self.canvas,font=font,bg='white',fg=INK,relief='solid',bd=1);widget.insert('1.0',values.get(n,r.get('text','')));widget.configure(state=state);self.input_widgets[n]=lambda w=widget:w.get('1.0','end-1c')
        else:
            widget=tk.Entry(self.canvas,font=font,bg='white',fg=INK,relief='solid',bd=1,show='•' if r.get('inputType')=='password' else '');widget.insert(0,values.get(n,r.get('text','')));widget.configure(state=state);self.input_widgets[n]=widget.get
            if submit_node:widget.bind('<Return>',lambda e,n=submit_node:self.action(n))
        self.page_controls.append(widget);self.canvas.create_window(x,y,anchor='nw',window=widget,width=w,height=h)
    def maybe_tick(self,v):
        if self.timer_job:
            try:self.root.after_cancel(self.timer_job)
            except tk.TclError:pass
            self.timer_job=None
        cmd='progress' if v.get('loading') else ('tick' if v.get('timers',0)>0 else None)
        if cmd:
            id=v['id']
            def fire():
                self.timer_job=None
                if self.active==id:self.send(cmd)
            self.timer_job=self.root.after(300,fire)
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
        self.render_loading=bool(v.get('loading'));self.render_interactive=bool(v.get('interactive',not self.render_loading))
        self.root.title(v['title'][:100]+' — Trash Browser')
        if reset or self.root.focus_get()!=self.address:
            self.address.delete(0,'end');self.address.insert(0,'' if v['url']=='trash:start' else v['url'])
        self.back.configure(state='normal' if v['canBack'] else 'disabled');self.fwd.configure(state='normal' if v['canForward'] else 'disabled')
        for w in self.tabbar.winfo_children():w.destroy()
        for t in v['tabs']:
            active=t['id']==v['id'];f=tk.Frame(self.tabbar,bg=BLUE if active else LINE,padx=1,pady=1);f.pack(side='left',padx=(0,3))
            b=self.btn(f,'Новая вкладка' if t['title']=='Trash Browser' else t['title'][:27],lambda i=t['id']:self.select(i));b.configure(bg=WHITE if active else BG,font=(FONT,10,'bold' if active else 'normal'));b.pack(side='left')
            if active:self.btn(f,'×',lambda:self.send('close'),size=11).pack(side='right')
        if v['url']=='trash:start':
            self.page_clear();self.maybe_tick(v);self.page.pack_forget();self.home_visible=True;self.home.pack(fill='both',expand=True);self.home_page(v)
            self.primary_status='Trash 0.12 · собственный движок WASM · DuckDuckGo';self.status.set(self.primary_status);return
        self.home.pack_forget();self.home_visible=False;self.page.pack(fill='both',expand=True)
        values={} if reset or self.discard_controls else self.current_values();checks={} if reset or self.discard_controls else self.current_checks();self.page_clear();self.canvas.configure(bg=glyph_color(v.get('background'),WHITE))
        submits={}
        for r in v['runs']:
            if r.get('kind')=='button' and r.get('inputType','') in ('','submit'):submits.setdefault(r.get('formId',0),r['node'])
        for i,r in enumerate(v['runs']):
            kind=r.get('kind','text')
            if kind=='rect':self.rounded_shape(r['px'],r['py'],r['width'],r['height'],r.get('radius',[0]*4),fill=glyph_color(r.get('fill'),'#ffffff'));continue
            if kind=='border':self.draw_border(r);continue
            if kind=='image-placeholder':self.draw_image_placeholder(r);continue
            if kind=='image':self.draw_image(r,v);continue
            if kind=='background-image':self.draw_background(r,v);continue
            if kind in ('input','button','textarea','select'):self.draw_control(r,values,submits.get(r.get('formId',0)),checks);continue
            if kind=='rule':self.canvas.create_line(r['px'],r['py'],r['px']+r['width'],r['py'],fill=LINE);continue
            x=r.get('px',28+r.get('x',0)*self.cell);y=r.get('py',28+r.get('y',0)*self.line);f=self.get_font(r.get('style',0),r.get('scale',1),r.get('fontPx'),r.get('family',''));tag='run'+str(i)
            if r.get('bg',-1)>=0:self.canvas.create_rectangle(x,y,x+max(self.cell,f.measure(r['text'])),y+max(self.line,r.get('hh',self.line)),outline='',fill=glyph_color(r['bg'],WHITE),tags=(tag,))
            self.canvas.create_text(x,y,anchor='nw',text=r['text'],font=f,fill=glyph_color(r.get('fg'),BLUE if r.get('href') else '#1a2730'),tags=(tag,))
            if r.get('href') or (v.get('js') and r.get('node',0)>0):
                self.canvas.tag_bind(tag,'<Enter>',lambda e,h=r.get('href',''):self.hover(h))
                self.canvas.tag_bind(tag,'<Leave>',lambda e:self.unhover())
                self.canvas.tag_bind(tag,'<Button-1>',lambda e,h=r.get('href',''),n=r.get('node',0):self.action(n,h))
        self.canvas.configure(scrollregion=(0,0,max(self.canvas.winfo_width(),500),max(self.canvas.winfo_height(),v.get('heightPx') or v['height']*self.line+70)),yscrollincrement=12)
        self.maybe_tick(v)
        self.canvas.yview_moveto(pos)
        self.schedule_viewport()
        self.primary_status='Trash 0.12 · CSS: '+str(v.get('cssRules',0))+' · JS: '+('sandbox' if v.get('js') else 'нет')+' · фото: '+str(len(v.get('images',{})))+(' · ограниченные функции' if v.get('jsErrors') else '')+(' · документ обрезан' if v['truncated'] else '')
        if self.render_loading:self.primary_status='Страница доступна · загружаются изображения…' if self.render_interactive else 'HTML получен · загружаются CSS и JavaScript…'
        elif v.get('mediaIncomplete'):self.primary_status+=' · загрузка изображений прервана'
        self.status.set(self.primary_status)
    def hover(self,h):self.canvas.configure(cursor='hand2');self.status.set(h[:300] if h else 'Элемент страницы')
    def unhover(self):self.canvas.configure(cursor='');self.status.set(getattr(self,'primary_status','Trash WASM'))
    def resize(self,e):
        if self.resize_job:self.root.after_cancel(self.resize_job)
        self.resize_job=self.root.after(180,self.reflow)
    def reflow(self):
        self.resize_job=None
        if self.active and not self.home_visible:
            if self.cols()!=self.last_cols or self.sent_viewports.get(self.active)!=self.viewport():self.send('resize')
    def shutdown(self):
        try:self.proc.terminate()
        except Exception:pass
        self.root.destroy()

if __name__=='__main__':
    root=tk.Tk();app=Browser(root)
    if len(sys.argv)>2 and sys.argv[2].startswith(('https://','http://')):
        def initial():
            if app.active is None:root.after(100,initial)
            else:app.navigate(sys.argv[2])
        root.after(150,initial)
    root.mainloop()
