(function(root){
'use strict';
class TrashError extends Error{constructor(token,msg){super(msg);this.name='TrashError';this.line=token?.line||1;this.column=token?.column||1}}
const words=new Map(Object.entries({let:'let','пусть':'let','переменная':'let',print:'print','печать':'print','вывод':'print',repeat:'repeat','повтори':'repeat',if:'if','если':'if',else:'else','иначе':'else',set:'set','установи':'set','变量':'let','令':'let','输出':'print','打印':'print','重复':'repeat','如果':'if','否则':'else','设置':'set',create:'create','создай':'create','创建变量':'createzh',variable:'variable','переменную':'variable',with:'with','со':'with',value:'value','значением':'value','值为':'value',increase:'inc','увеличь':'inc','增加':'inczh',by:'by','на':'by',show:'print',display:'print','выведи':'print','显示':'print',times:'times','раз':'times','次':'times',equals:'==','равно':'==','等于':'=='}));
const ops={'==':0x46,'!=':0x47,'<':0x48,'>':0x4a,'<=':0x4c,'>=':0x4e,'+':0x6a,'-':0x6b,'*':0x6c,'/':0x6d,'%':0x6f};
const priority={'==':1,'!=':1,'<':2,'>':2,'<=':2,'>=':2,'+':3,'-':3,'*':4,'/':4,'%':4};
function lex(src){
 if(typeof src!=='string'||src.length>24000)throw new TrashError(null,'Исходник больше 24 000 символов или не текст');
 let t=[],i=0,line=1,column=1;function add(k,v,l=line,c=column){t.push({k,v,line:l,column:c});if(t.length>12000)throw new TrashError(t.at(-1),'Слишком много токенов')}
 while(i<src.length){let s=src.slice(i),c=src[i],l=line,p=column,m;
  if(c==='\r'){i++;continue}if(c==='\n'){add(';',';',l,p);i++;line++;column=1;continue}if(/\s/.test(c)){i++;column++;continue}
  if(s.startsWith('//')||c==='#'){let n=s.indexOf('\n');if(n===-1)break;i+=n;column+=n;continue}
  if(c==='"'){m=s.match(/^"(?:[^"\\\r\n]|\\.)*"/u);if(!m)throw new TrashError({line:l,column:p},'Незакрытая строка');let v;try{v=JSON.parse(m[0])}catch{throw new TrashError({line:l,column:p},'Неверная последовательность в строке')}add('str',v,l,p);i+=m[0].length;column+=m[0].length;continue}
  if(m=s.match(/^\d+/)){let v=Number(m[0]);if(!Number.isInteger(v)||v>2147483647)throw new TrashError({line:l,column:p},'Число вне диапазона i32');add('num',v,l,p);i+=m[0].length;column+=m[0].length;continue}
  if(m=s.match(/^[\p{L}_][\p{L}\p{N}_]*/u)){let v=m[0],k=words.get(v)||'id';add(k,v,l,p);i+=v.length;column+=v.length;continue}
  const double=s.slice(0,2);if(['==','!=','<=','>='].includes(double)){add(double,double,l,p);i+=2;column+=2;continue}
  if('@>~?:=;{}()+-*/%<'.includes(c)){add(c,c,l,p);i++;column++;continue}
  throw new TrashError({line:l,column:p},'Неизвестный символ: '+c)
 }
 add('eof','');return t
}
function parse(src){
 let tokens=lex(src),at=0,locals=new Map(),nest=0,exprDepth=0,loops=0;
 const peek=()=>tokens[at],take=()=>tokens[at++],is=k=>peek().k===k,maybe=k=>is(k)?take():null;
 function need(k,msg='Ожидалось '+k){if(!is(k))throw new TrashError(peek(),msg);return take()}
 function seps(){while(is(';'))take()}
 function terminator(){if(is(';'))seps();else if(!is('}')&&!is('eof'))throw new TrashError(peek(),'Нужна новая строка или ;')}
 function variable(){const t=need('id','Нужно имя переменной');if(!locals.has(t.v))throw new TrashError(t,'Неизвестная переменная: '+t.v);return {name:t.v,idx:locals.get(t.v),t}}
 function expr(min=1){
  if(++exprDepth>64)throw new TrashError(peek(),'Слишком глубокое выражение');let t=take(),x;
  if(t.k==='num')x={k:'n',v:t.v};else if(t.k==='id'){if(!locals.has(t.v))throw new TrashError(t,'Неизвестная переменная: '+t.v);x={k:'v',idx:locals.get(t.v)}}else if(t.k==='-')x={k:'neg',x:expr(5)};else if(t.k==='('){x=expr();need(')')}else throw new TrashError(t,'Ожидалось числовое выражение');
  while(priority[peek().k]>=min){const op=take().k;const right=expr(priority[op]+1);x={k:'bin',op,a:x,b:right}}
  exprDepth--;return x
 }
 function block(){need('{','Нужна открывающая {');if(++nest>40)throw new TrashError(peek(),'Слишком много вложенных блоков');const b=body(true);need('}','Нужна закрывающая }');nest--;return b}
 function stmt(){
  const t=peek();
  if(is('let')||is('@')||is('create')||is('createzh')){
   const form=take().k;if(form==='create')need('variable','Ожидалось «переменную» / variable');
   if(nest)throw new TrashError(t,'Объявляй переменные до вложенных блоков');
   const n=need('id','Нужно имя переменной');if(locals.has(n.v))throw new TrashError(n,'Переменная уже объявлена: '+n.v);
   if(locals.size>=512)throw new TrashError(n,'Слишком много переменных');
   if(form==='create'){need('with','Ожидалось «со» / with');need('value','Ожидалось «значением» / value')}else if(form==='createzh'){need('value','Ожидалось 值为')}else need('=');const x=expr(),idx=locals.size;locals.set(n.v,idx);terminator();return {k:'let',idx,x};
  }
  if(maybe('print')||maybe('>')){let n=is('str')?{k:'str',v:take().v}:expr();terminator();return {k:'out',x:n}}
  if(maybe('repeat')||maybe('~')){let x=expr(),id=loops++;maybe('times');let b=block();seps();return {k:'loop',x,id,b}}
  if(maybe('if')||maybe('?')){let x=expr(),b=block();seps();let e=[];if(maybe('else')||maybe(':')){e=block();seps()}return {k:'if',x,b,e}}
  if(is('inc')||is('inczh')){const form=take().k;const n=variable();if(form==='inc')need('by','Ожидалось «на» / by');const x={k:'bin',op:'+',a:{k:'v',idx:n.idx},b:expr()};terminator();return {k:'set',idx:n.idx,x}}
  if(maybe('set')||is('id')){const n=variable();need('=');let x=expr();terminator();return {k:'set',idx:n.idx,x}}
  throw new TrashError(t,'Неизвестная команда: '+t.v);
 }
 function body(inner){let a=[];seps();while(!is('eof')&&!is('}')){a.push(stmt());seps()}if(!inner&&!is('eof'))throw new TrashError(peek(),'Лишняя закрывающая }');return a}
 return {body:body(false),locals:locals.size,loopCount:loops}
}
const enc=new TextEncoder(),dec=new TextDecoder();
const u=n=>{let v=[];do{let b=n&127;n>>>=7;v.push(b|(n?128:0))}while(n);return v};
const signed=n=>{let v=[],end=false;n|=0;while(!end){let b=n&127;n>>=7;end=(n===0&&(b&64)===0)||(n===-1&&(b&64)!==0);v.push(b|(end?0:128))}return v};
const str=s=>{const b=[...enc.encode(s)];return [...u(b.length),...b]};
const vec=a=>[...u(a.length),...a.flat()];
const sec=(id,a)=>[id,...u(a.length),...a];
function generate(ast){
 const code=[],data=[];let offset=0;
 const emit=(...x)=>{for(let y of x)code.push(y)};
 const icon=n=>emit(0x41,...signed(n)),get=n=>emit(0x20,...u(n)),set=n=>emit(0x21,...u(n)),call=n=>emit(0x10,...u(n));
 function e(x){switch(x.k){case'n':icon(x.v);break;case'v':get(x.idx);break;case'neg':icon(0);e(x.x);emit(0x6b);break;case'bin':e(x.a);e(x.b);emit(ops[x.op]);break;default:throw Error('internal expression')}}
 function block(b){for(let s of b){call(2);switch(s.k){case'let':case'set':e(s.x);set(s.idx);break;case'out':if(s.x.k==='str'){const bytes=[...enc.encode(s.x.v)];if(offset+bytes.length>65536)throw new TrashError(null,'Строки не помещаются в память');icon(offset);icon(bytes.length);call(1);data.push([0,0x41,...signed(offset),0x0b,...u(bytes.length),...bytes]);offset+=bytes.length}else{e(s.x);call(0)}break;
 case'if':e(s.x);emit(0x04,0x40);block(s.b);if(s.e.length){emit(0x05);block(s.e)}emit(0x0b);break;
 case'loop':{let n=ast.locals+s.id;e(s.x);set(n);emit(0x02,0x40,0x03,0x40);get(n);icon(0);emit(0x4c,0x0d,1);call(2);block(s.b);get(n);icon(1);emit(0x6b);set(n);emit(0x0c,0,0x0b,0x0b);break}
 default:throw Error('internal statement')
 }}}
 block(ast.body);emit(0x0b);
 const localCount=ast.locals+ast.loopCount;
 const fun=[...(localCount?[1,...u(localCount),0x7f]:[0]),...code];
 const type=vec([[0x60,1,0x7f,0],[0x60,2,0x7f,0x7f,0],[0x60,0,0]]);
 const imports=vec([[...str('trash'),...str('number'),0,0],[...str('trash'),...str('text'),0,1],[...str('trash'),...str('tick'),0,2]]);
 const exports=vec([[...str('run'),0,3],[...str('memory'),2,0]]);
 const bytes=new Uint8Array([0,97,115,109,1,0,0,0,...sec(1,type),...sec(2,imports),...sec(3,[1,2]),...sec(5,[1,1,1,1]),...sec(7,exports),...sec(10,[1,...u(fun.length),...fun]),...(data.length?sec(11,vec(data)):[])]);
 if(!WebAssembly.validate(bytes))throw Error('Ошибка внутренней генерации. Модуль невалиден.');
 return bytes
}
const name=i=>i<26?String.fromCharCode(97+i):'a'+i;
function compact(ast){
 function e(x,parent=0){if(x.k==='n')return String(x.v);if(x.k==='v')return name(x.idx);if(x.k==='str')return JSON.stringify(x.v);if(x.k==='neg'){let s='-'+e(x.x,5);return parent>5?'('+s+')':s}let p=priority[x.op],s=e(x.a,p)+x.op+e(x.b,p+1);return p<parent?'('+s+')':s}
 return (function b(a){return a.map(s=>{switch(s.k){case'let':return '@'+name(s.idx)+'='+e(s.x)+';';case'set':return name(s.idx)+'='+e(s.x)+';';case'out':return '>'+e(s.x)+';';case'loop':return '~'+e(s.x)+'{'+b(s.b)+'}';case'if':return '?'+e(s.x)+'{'+b(s.b)+'}'+(s.e.length?':{'+b(s.e)+'}':'')}}).join('') .replace(/;$/,'')})(ast.body)
}
function compile(src){let ast=parse(src);let bytes=generate(ast);return {ast,bytes,compact:compact(ast)}}
async function run(bytes,options={}){
 let output=[],steps=0,instance,siz=0,max=Math.min(50000,options.maxSteps||50000);
 function push(s){s=String(s);siz+=s.length;if(output.length>=3000||siz>65536)throw Error('Лимит вывода');output.push(s)}
 const imports={trash:{number:push,text:(p,n)=>{if(p<0||n<0||p+n>65536)throw Error('Невалидная строка');push(dec.decode(new Uint8Array(instance.exports.memory.buffer,p,n)))},tick:()=>{if(++steps>max)throw Error('Лимит шагов: '+max)}}};
 ({instance}=await WebAssembly.instantiate(bytes,imports));instance.exports.run();return {output,steps};
}
function same(a,b){return a.length===b.length&&a.every((x,i)=>x===b[i])}
function verifyPack(src){const r=compile(src),p=compile(r.compact);if(!same(r.bytes,p.bytes))throw Error('Сжатие изменило бинарник');return r}
const API={lex,parse,compile,run,verifyPack,TrashError,same};if(typeof module==='object'&&module.exports)module.exports=API;else root.Trash=API;
})(typeof globalThis!=='undefined'?globalThis:this);
