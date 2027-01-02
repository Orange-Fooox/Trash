// Word-size backend for Trash. Input is the Trash 0.7 AST, output is MASM x64.
// No C runtime. Each Trash procedure uses the Windows x64 calling convention.
'use strict';
const T=require('../../compiler.js');
module.exports=function compile(source){
 if(typeof source!=='string'||!/^\uFEFF?#target win64-word[ \t]*(?:\r?\n|$)/.test(source))
  throw Error('Expected #target win64-word on the first line');
 const tokens=T.lex(source,T.HARD_LIMITS);
 // This target widens unannotated words only. Never silently reinterpret explicit types.
 for(const [i,t] of tokens.entries()){
  if(t.k==='id'&&t.v==='Wstr')throw Error('Wstr is reserved for native string literals');
  if(t.k==='id'&&tokens[i-1]?.k===':'&&['i32','big','f32','f64','str'].includes(t.v))
   throw Error('Explicit types are unsupported on the Win64 word target');
 }
 const asm=['option casemap:none'],libs=new Set(),procs=new Map(),api=new Map(),strings=new Map();
 const emit=(...xs)=>asm.push(...xs);
 const builtin={address:1,Wstr:1,callback:1,read8:1,read16:1,read32:1,read64:1,write8:2,write16:2,write32:2,write64:2};
 const signatures=new Map(Object.entries(builtin));
 // Ignore directives inside comments, including quoted comment markers.
 const directives=source.replace(/"(?:[^"\\\r\n]|\\.)*"|\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*/g,
  match=>match.startsWith('/*')?match.replace(/[^\n]/g,' '):match);
 for(const line of directives.split(/\r?\n/)){
  if(!/^\s*#win\b/.test(line))continue;
  const m=line.match(/^\s*#win\s+([A-Za-z]\w*)\s+([A-Za-z_]\w*)\s+(\d+)\s+([pusv])(?:\s+f([0-3]))?\s*$/);
  if(!m)throw Error('Invalid #win declaration: '+line);
  const [,lib,name,n,ret,fp]=m;
  if(name.length>180||lib.length>100||signatures.has(name)||+n>16||+fp>=+n)throw Error('Invalid or duplicate import: '+name);
  signatures.set(name,+n);libs.add(lib+'.lib');api.set(name,{ret,fp:+fp});
  emit('EXTERN __imp_'+name+':QWORD');
 }
 function intern(v){
  if(!strings.has(v))strings.set(v,strings.size);
  return strings.get(v);
 }
 function prepare(src){
  // Use the original lexer, so escaped quotes and comments keep their meanings.
  const lines=src.split('\n');
  for(const t of tokens.reverse())if(t.k==='str'){
   const i=t.line-1,k=t.column-1,s=lines[i];
   const lit=s.slice(k).match(/^"(?:[^"\\\r\n]|\\.)*"/u)[0];
   lines[i]=s.slice(0,k)+'Wstr('+intern(t.v)+')'+s.slice(k+lit.length);
  }
  return lines.join('\n');
 }
 let next=0;
 const label=()=>'loc_'+(++next), mark=l=>emit(l+':');
 const cnt={'+':'add rax,rcx','-':'sub rax,rcx','*':'imul rax,rcx',band:'and rax,rcx',bor:'or rax,rcx',bxor:'xor rax,rcx',shl:'shl rax,cl',shr:'sar rax,cl',ushr:'shr rax,cl'};
 const cond={'==':'e','!=':'ne','<':'l','>':'g','<=':'le','>=':'ge'};
 const regs=['rcx','rdx','r8','r9'];

 const arrays=new Map();
 function generate(f){
  const name='tr_'+f.name;

  let largest=0,outgoing=4;
  // Reserve the first 32 bytes (and overflow arguments) for the next call.
  // Scratch and locals above that area survive nested calls and callbacks.
  const addr=i=>{largest=Math.max(largest,i+1);return '[rsp+@slots@+'+i*8+']'};
  const slot=i=>'QWORD PTR '+addr(i);
  const save=i=>emit('mov '+slot(i)+',rax');
  const load=(i,reg='rax')=>emit('mov '+reg+','+slot(i));
  const truth=(code='ne')=>emit('set'+code+' al','movzx eax,al');
  const end=label();
  function index(x,t){
   expr(x.i,t);emit('cmp rax,'+x.size,'jae trashFault','lea r10,g_'+x.name,'lea rax,[r10+rax*8]');
  }
  function op(k){
   if(Object.hasOwn(cnt,k))emit(cnt[k]);
   else if(Object.hasOwn(cond,k)){emit('cmp rax,rcx');truth(cond[k])}
   else if(k==='/'||k==='%'){emit('cqo','idiv rcx');if(k==='%')emit('mov rax,rdx')}
   else throw Error('Unsupported operator '+k);
  }
  function expr(x,t){
   switch(x.k){
    case 'n':emit('mov rax,'+x.v);return;
    case 'v':load(x.idx);return;
    case 'arr':index(x,t);emit('mov rax,[rax]');return;
    case 'un':expr(x.x,t);if(x.op==='-')emit('neg rax');else{emit('test rax,rax');truth('e')}return;
    case 'bin':{
     expr(x.a,t);
     if(x.op==='&&'||x.op==='||'){
      const done=label();emit('test rax,rax',(x.op==='&&'?'jz ':'jnz ')+done);expr(x.b,t);mark(done);emit('test rax,rax');truth();return;
     }
     save(t);expr(x.b,t+1);emit('mov rcx,rax');load(t);op(x.op);return;
    }
    case 'call':{
     const k=x.name,a=x.a;
     if(k==='address'){
      if(a[0].k==='arr')index(a[0],t);
      else if(a[0].k==='v')emit('lea rax,'+addr(a[0].idx));
      else throw Error('Address requires storage');
      return;
     }
     if(k==='Wstr'){if(a[0].k!=='n'||a[0].v>=strings.size)throw Error('Invalid literal');emit('lea rax,w_'+a[0].v);return}
     if(k==='callback'){
      if(a[0].k!=='call'||a[0].name!=='Wstr')throw Error('Expected callback name');
      const id=a[0].a?.[0]?.v, target=[...strings.keys()][id];
      if(!procs.has(target))throw Error('Callback '+target);
      emit('lea rax,tr_'+target);return;
     }
     if(/^read(8|16|32|64)$/.test(k)){
      expr(a[0],t);emit(({read8:'movzx eax,BYTE PTR',read16:'movzx eax,WORD PTR',read32:'mov eax,DWORD PTR',read64:'mov rax,QWORD PTR'})[k]+' [rax]');return;
     }
     if(/^write(8|16|32|64)$/.test(k)){
      expr(a[0],t);save(t);expr(a[1],t+1);load(t,'rcx');emit('mov [rcx],'+({write8:'al',write16:'ax',write32:'eax',write64:'rax'})[k]);return;
     }
     if(Object.hasOwn(cnt,k)){expr(a[0],t);save(t);expr(a[1],t+1);emit('mov rcx,rax');load(t);op(k);return}
     if(k==='max_i32'||k==='min_i32'){
      expr(a[0],t);save(t);expr(a[1],t+1);load(t,'rcx');emit('cmp rax,rcx',(k==='max_i32'?'cmovl':'cmovg')+' rax,rcx');return;
     }
     if(!signatures.has(k)&&!procs.has(k))throw Error('Unknown: '+k);
     outgoing=Math.max(outgoing,a.length);
     a.forEach((v,i)=>{expr(v,t+i);save(t+i)});
     const info=api.get(k);
     for(let i=0;i<a.length;i++){
      if(info?.fp===i)emit('cvtsi2ss xmm'+i+','+slot(t+i));
      else if(i<4)load(t+i,regs[i]);
      else {load(t+i);emit('mov [rsp+'+(i*8)+'],rax')}
     }
     emit('call '+(info?'QWORD PTR [__imp_'+k+']':'tr_'+k));
     if(info?.ret==='s')emit('movsxd rax,eax');
     if(info?.ret==='u')emit('mov eax,eax');
     if(info?.ret==='v')emit('xor eax,eax');
     return;
    }
    default:throw Error('Unsupported expression '+x.k);
   }
  }
  function block(body,t,exit,step){
   for(const s of body){
    switch(s.k){
     case 'let':case 'set':expr(s.x,t);save(s.idx);break;
     case 'drop':expr(s.x,t);break;
     case 'ret':expr(s.x,t);emit('jmp '+end);break;
     case 'astore':
      index(s,t);save(t);
      if(s.op){emit('mov rax,[rax]');save(t+1);expr(s.x,t+2);emit('mov rcx,rax');load(t+1);op(s.op)}
      else expr(s.x,t+1);
      load(t,'r10');emit('mov [r10],rax');break;
     case 'if':{
      const no=label(),done=label();expr(s.x,t);emit('test rax,rax','jz '+no);
      block(s.b,t,exit,step);emit('jmp '+done);mark(no);block(s.e,t,exit,step);mark(done);break;
     }
     case 'break':emit('jmp '+exit);break;
     case 'continue':emit('jmp '+step);break;
     case 'loop':case 'while':{
      const test=label(),after=label(),inc=label(),count=s.k==='loop';
      if(count){expr(s.x,t);save(t)}
      mark(test);if(count)load(t);else expr(s.x,t);
      emit('test rax,rax',(count?'jle ':'jz ')+after);
      block(s.b,t+Number(count),after,inc);mark(inc);if(count)emit('dec '+slot(t));
      emit('jmp '+test);mark(after);break;
     }
     default:throw Error('Unsupported statement '+s.k);
    }
   }
  }
  const start=asm.length;
  f.params.forEach((p,i)=>{
   if(i<4)emit('mov '+slot(i)+','+regs[i]);
   else {emit('mov rax,[rsp+@frame@+'+(8+i*8)+']');save(i)}
  });
  block(f.body,f.localTypes.length);
  // At entry RSP is 8 modulo 16. Align it before all outgoing calls.
  const bytes=(largest+outgoing)*8,frame=bytes+(bytes%16===0?8:0);
  if(frame>=4096)throw Error('Frame too large '+name);
  const code=asm.splice(start).map(line=>line.replace('@slots@',outgoing*8).replace('@frame@',frame));
  emit(name+' PROC FRAME','sub rsp,'+frame,'.allocstack '+frame,'.endprolog',...code);
  mark(end);emit('add rsp,'+frame,'ret',name+' ENDP');
 }
 emit('.code','trashFault:','mov ecx,8','int 29h');
 const src=prepare(source);
 const links=[...signatures].map(([name,n])=>({name,params:Array(n).fill('i32'),result:'i32'}));
 const ast=T.parse(src,links,T.HARD_LIMITS);
 if(ast.hasBig||ast.run.body.length)throw Error('Use word values and an explicit entry procedure');
 for(const a of ast.arrays){
  if(a.name.length>180||a.initial||a.ty!=='i32'||!/^[A-Za-z_]\w*$/.test(a.name))throw Error('Only zero-initialized ASCII-named word arrays supported');
  arrays.set(a.name,a.size);
 }
 for(const f of ast.functions){
  if(f.name.length>180||f.hasFloat||f.localTypes.some(t=>t!=='i32')||f.retType!=='i32'||!/^[A-Za-z_]\w*$/.test(f.name))throw Error('Only ASCII-named word functions supported');
  procs.set(f.name,f.params.length);
 }
 if(procs.get('main')!==0)throw Error('Expected $main()');
 for(const f of ast.functions)generate(f);
 emit('.data?');
 for(const [name,n] of arrays)emit('g_'+name+' dq '+n+' dup(?)');
 emit('.const');
 for(const [str,i] of strings){
  const words=[...Array(str.length)].map((_,k)=>str.charCodeAt(k));words.push(0);
  emit('w_'+i+' label word');
  while(words.length)emit('dw '+words.splice(0,32).join(','));
 }
 emit('end');
 return {asm:asm.join('\r\n'),libs:[...libs],functions:procs.size};
};
