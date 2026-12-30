(function(root){
'use strict';
class TrashError extends Error{constructor(token,msg){super(msg);this.name='TrashError';this.line=token?.line||1;this.column=token?.column||1}}
const words=new Map(Object.entries({let:'let','пусть':'let','переменная':'let',print:'print','печать':'print','вывод':'print',repeat:'repeat','повтори':'repeat',if:'if','если':'if',else:'else','иначе':'else',set:'set','установи':'set','变量':'let','令':'let','输出':'print','打印':'print','重复':'repeat','如果':'if','否则':'else','设置':'set',create:'create','создай':'create','创建变量':'createzh',variable:'variable','переменную':'variable',with:'with','со':'with',value:'value','значением':'value','值为':'value',increase:'inc','увеличь':'inc','增加':'inczh',by:'by','на':'by',show:'print',display:'print','выведи':'print','显示':'print',times:'times','раз':'times','次':'times',equals:'==','равно':'==','等于':'==',fn:'fn','функция':'fn','函数':'fn',array:'array','массив':'array','数组':'array',return:'return','верни':'return','返回':'return',while:'while','пока':'while','当':'while'}));
const ops={'==':0x46,'!=':0x47,'<':0x48,'>':0x4a,'<=':0x4c,'>=':0x4e,'+':0x6a,'-':0x6b,'*':0x6c,'/':0x6d,'%':0x6f};
const priority={'||':1,'&&':2,'==':3,'!=':3,'<':4,'>':4,'<=':4,'>=':4,'+':5,'-':5,'*':6,'/':6,'%':6};
function lex(src){
 if(typeof src!=='string'||src.length>24000)throw new TrashError(null,'Исходник больше 24 000 символов или не текст');
 let t=[],i=0,line=1,column=1;function add(k,v,l=line,c=column){t.push({k,v,line:l,column:c});if(t.length>12000)throw new TrashError(t.at(-1),'Слишком много токенов')}
 while(i<src.length){let s=src.slice(i),c=src[i],l=line,p=column,m;
  if(c==='\r'){i++;continue}if(c==='\n'){add(';',';',l,p);i++;line++;column=1;continue}if(/\s/.test(c)){i++;column++;continue}
  if(s.startsWith('//')||c==='#'){let n=s.indexOf('\n');if(n===-1)break;i+=n;column+=n;continue}
  if(c==='"'){m=s.match(/^"(?:[^"\\\r\n]|\\.)*"/u);if(!m)throw new TrashError({line:l,column:p},'Незакрытая строка');let v;try{v=JSON.parse(m[0])}catch{throw new TrashError({line:l,column:p},'Неверная последовательность в строке')}add('str',v,l,p);i+=m[0].length;column+=m[0].length;continue}
  if(m=s.match(/^\d+/)){let v=Number(m[0]);if(!Number.isInteger(v)||v>2147483647)throw new TrashError({line:l,column:p},'Число вне диапазона i32');add('num',v,l,p);i+=m[0].length;column+=m[0].length;continue}
  if(m=s.match(/^[\p{L}_][\p{L}\p{N}_]*/u)){let v=m[0],k=words.get(v)||'id';add(k,v,l,p);i+=v.length;column+=v.length;continue}
  const double=s.slice(0,2);if(['==','!=','<=','>=','&&','||'].includes(double)){add(double,double,l,p);i+=2;column+=2;continue}
  if('@>~?:=;{}()+-*/%<[],$^&!'.includes(c)){add(c,c,l,p);i++;column++;continue}
  throw new TrashError({line:l,column:p},'Неизвестный символ: '+c)
 }
 add('eof','');return t
}
function parse(src){
 const tokens=lex(src),arrays=new Map(),functions=new Map(),refs=[];let at=0,nest=0,exprDepth=0,cells=0;
 const peek=()=>tokens[at],take=()=>tokens[at++],is=k=>peek().k===k,maybe=k=>is(k)?take():null;
 function need(k,msg='Ожидалось '+k){if(!is(k))throw new TrashError(peek(),msg);return take()}
 function seps(){while(is(';'))take()}function terminator(){if(is(';'))seps();else if(!is('}')&&!is('eof'))throw new TrashError(peek(),'Нужна новая строка или ;')}
 let scope={name:'run',locals:new Map(),params:[],loops:0,body:[]};
 const run=scope;
 function lookup(t){if(!scope.locals.has(t.v))throw new TrashError(t,'Неизвестная переменная: '+t.v);return scope.locals.get(t.v)}
 function declare(t){if(scope.locals.has(t.v))throw new TrashError(t,'Повторное объявление: '+t.v);if(scope.locals.size>=512)throw new TrashError(t,'Слишком много переменных');const i=scope.locals.size;scope.locals.set(t.v,i);return i}
 function arr(t){const a=arrays.get(t.v);if(!a)throw new TrashError(t,'Неизвестный массив: '+t.v);return a}
 function args(){let a=[];need('(');if(!is(')')){a.push(expr());while(maybe(','))a.push(expr())}need(')');return a}
 function expr(min=1){
  if(++exprDepth>64)throw new TrashError(peek(),'Слишком глубокое выражение');
  const t=take();let x;
  if(t.k==='num')x={k:'n',v:t.v};
  else if(t.k==='id'){
   if(is('(')){const a=args();x={k:'call',name:t.v,a,t};refs.push(x)}
   else if(maybe('[')){let i=expr();need(']');x={k:'arr',name:t.v,base:arr(t).base,size:arr(t).size,i}}
   else x={k:'v',idx:lookup(t)};
  }else if(t.k==='-'||t.k==='!')x={k:'un',op:t.k,x:expr(7)};
  else if(t.k==='('){x=expr();need(')')}else throw new TrashError(t,'Ожидалось числовое выражение');
  while(priority[peek().k]>=min){const op=take().k;x={k:'bin',op,a:x,b:expr(priority[op]+1)}}
  exprDepth--;return x
 }
 function block(){need('{');if(++nest>40)throw new TrashError(peek(),'Слишком много вложений');const b=body(true);need('}');nest--;return b}
 function declaration(t,form){
  if(form==='create')need('variable');
  const n=need('id','Нужно имя');
  if(maybe('[')){
   if(scope!==run||nest)throw new TrashError(n,'Массив должен быть объявлен на верхнем уровне');
   if(arrays.has(n.v)||run.locals.has(n.v)||functions.has(n.v))throw new TrashError(n,'Повторное имя: '+n.v);
   const size=need('num','Нужен фиксированный размер массива').v;need(']');
   if(size<1||cells+size>10000)throw new TrashError(n,'Массивы: суммарно от 1 до 10000 элементов');
   arrays.set(n.v,{name:n.v,base:cells*4,size});cells+=size;terminator();return null
  }
  if(form==='array')throw new TrashError(n,'Нужен размер массива [n]');
  if(nest>(scope===run?0:1))throw new TrashError(t,'Объявляй переменные в начале функции или верхнего уровня');
  if(form==='create'){need('with');need('value')}else if(form==='createzh'){need('value')}else need('=');
  const x=expr();const idx=declare(n);terminator();return {k:'let',idx,x}
 }
 function func(){
  if(scope!==run||nest)throw new TrashError(peek(),'Функции объявляются сверху');
  const n=need('id','Нужно имя функции');if(['run','memory'].includes(n.v)||functions.has(n.v)||arrays.has(n.v))throw new TrashError(n,'Зарезервированное или повторное имя функции');
  if(functions.size>=128)throw new TrashError(n,'Слишком много функций');
  const f={name:n.v,locals:new Map(),params:[],loops:0,body:[]};functions.set(n.v,f);scope=f;need('(');
  if(!is(')')){do{const p=need('id');f.params.push(p.v);declare(p)}while(maybe(','))}
  need(')');if(f.params.length>16)throw new TrashError(n,'Не больше 16 аргументов');
  f.body=block();scope=run;seps();
  function returns(b){let last=b.at(-1);return !!last&&(last.k==='ret'||(last.k==='if'&&returns(last.b)&&returns(last.e)))}
  if(!returns(f.body))throw new TrashError(n,'Функция обязана вернуть значение на каждом завершающем пути');
  return null
 }
 function stmt(){
  const t=peek();
  if(is('let')||is('@')||is('array')||is('create')||is('createzh'))return declaration(t,take().k)
  if(maybe('fn')||maybe('$'))return func();
  if(maybe('print')||maybe('>')){let x=is('str')?{k:'str',v:take().v}:expr();terminator();return {k:'out',x}}
  if(maybe('repeat')||maybe('~')){let x=expr(),id=scope.loops++;maybe('times');let b=block();seps();return {k:'loop',x,id,b}}
  if(maybe('while')||maybe('&')){let x=expr(),b=block();seps();return {k:'while',x,b}}
  if(maybe('if')||maybe('?')){let x=expr(),b=block();seps();let e=[];if(maybe('else')||maybe(':')){e=block();seps()}return {k:'if',x,b,e}}
  if(maybe('return')||maybe('^')){if(scope===run)throw new TrashError(t,'return только в функции');let x=expr();terminator();return {k:'ret',x}}
  if(is('inc')||is('inczh')){const f=take().k,n=need('id');let idx=lookup(n);if(f==='inc')need('by');let x={k:'bin',op:'+',a:{k:'v',idx},b:expr()};terminator();return {k:'set',idx,x}}
  if(maybe('set')||is('id')){
   const n=need('id');if(is('(')){const a=args(),x={k:'call',name:n.v,a,t:n};refs.push(x);terminator();return {k:'drop',x}}
   if(maybe('[')){let i=expr();need(']');const a=arr(n);need('=');let x=expr();terminator();return {k:'astore',name:n.v,base:a.base,size:a.size,i,x}}
   let idx=lookup(n);need('=');let x=expr();terminator();return {k:'set',idx,x}
  }
  throw new TrashError(t,'Неизвестная команда: '+t.v)
 }
 function body(inner){const a=[];seps();while(!is('eof')&&!is('}')){let s=stmt();if(s)a.push(s);seps()}if(!inner&&!is('eof'))throw new TrashError(peek(),'Лишняя закрывающая }');return a}
 run.body=body(false);
 for(const r of refs){const f=functions.get(r.name);if(!f)throw new TrashError(r.t,'Неизвестная функция: '+r.name);if(f.params.length!==r.a.length)throw new TrashError(r.t,'Неверное количество аргументов: '+r.name)}
 return {run,functions:[...functions.values()],arrays:[...arrays.values()],cells}
}
const enc=new TextEncoder(),dec=new TextDecoder();
const u=n=>{let v=[];do{let b=n&127;n>>>=7;v.push(b|(n?128:0))}while(n);return v};
const signed=n=>{let v=[],end=false;n|=0;while(!end){let b=n&127;n>>=7;end=(n===0&&(b&64)===0)||(n===-1&&(b&64)!==0);v.push(b|(end?0:128))}return v};
const str=s=>{let b=[...enc.encode(s)];return [...u(b.length),...b]},vec=a=>[...u(a.length),...a.flat()],sec=(id,a)=>[id,...u(a.length),...a];
function generate(ast,options={}){
 const data=[],fnIdx=new Map(ast.functions.map((f,i)=>[f.name,3+i]));let offset=ast.cells*4;
 const types=[[0x60,1,0x7f,0],[0x60,2,0x7f,0x7f,0],[0x60,0,0]],arity=new Map();
 const fnTypes=ast.functions.map(f=>{let n=f.params.length;if(!arity.has(n)){arity.set(n,types.length);types.push([0x60,...u(n),...Array(n).fill(0x7f),1,0x7f])}return arity.get(n)});
 const fuelIndex=3+ast.functions.length;
 const fuelMode=options.fuelMode||"call";
 const tickOps=[0x23,0,0x41,1,0x6b,0x24,0,0x23,0,0x41,0,0x48,0x04,0x40,0x00,0x0b];
 function fn(f,isRun){
  const code=[],temp=f.locals.size+f.loops,emit=(...x)=>code.push(...x),icon=n=>emit(0x41,...signed(n)),get=n=>emit(0x20,...u(n)),set=n=>emit(0x21,...u(n)),call=n=>emit(0x10,...u(n));
  function tick(){if(fuelMode==='call')call(fuelIndex);else emit(...tickOps)}
  function addr(x){
   if(!options.noArrayOpt&&x.i.k==='n'){const i=x.i.v;if(i<0||i>=x.size){emit(0x00);icon(0);return 0}icon(0);return x.base+i*4}
   e(x.i);if(options.noArrayOpt){set(temp);get(temp);icon(x.size);emit(0x49,0x45,0x04,0x40,0x00,0x0b);get(temp);icon(4);emit(0x6c);icon(x.base);emit(0x6a);return 0}
   emit(0x22,...u(temp));icon(x.size);emit(0x4f,0x04,0x40,0x00,0x0b);get(temp);icon(2);emit(0x74);return x.base
  }
  function e(x){switch(x.k){
   case'n':icon(x.v);break;case'v':get(x.idx);break;
   case'arr':{const off=addr(x);emit(0x28,2,...u(off));break}
   case'call':x.a.forEach(e);call(fnIdx.get(x.name));break;
   case'un':if(x.op==='!'){e(x.x);emit(0x45)}else{icon(0);e(x.x);emit(0x6b)}break;
   case'bin':if(x.op==='&&'){e(x.a);emit(0x04,0x7f);e(x.b);emit(0x45,0x45,0x05);icon(0);emit(0x0b)}
    else if(x.op==='||'){e(x.a);emit(0x04,0x7f);icon(1);emit(0x05);e(x.b);emit(0x45,0x45,0x0b)}
    else{e(x.a);e(x.b);emit(ops[x.op])}break;
   default:throw Error('internal expression')
  }}
  function b(list){for(const s of list){tick();switch(s.k){
  case'let':case'set':e(s.x);set(s.idx);break;
  case'astore':{const off=addr(s);e(s.x);emit(0x36,2,...u(off));break}
  case'drop':e(s.x);emit(0x1a);break;
  case'ret':e(s.x);emit(0x0f);break;
  case'out':if(s.x.k==='str'){let bytes=[...enc.encode(s.x.v)];if(offset+bytes.length>65536)throw new TrashError(null,'Строки не помещаются в память');icon(offset);icon(bytes.length);call(1);data.push([0,0x41,...signed(offset),0x0b,...u(bytes.length),...bytes]);offset+=bytes.length}else{e(s.x);call(0)}break;
  case'if':e(s.x);emit(0x04,0x40);b(s.b);if(s.e.length){emit(0x05);b(s.e)}emit(0x0b);break;
  case'loop':{let n=f.locals.size+s.id;e(s.x);set(n);emit(0x02,0x40,0x03,0x40);get(n);icon(0);emit(0x4c,0x0d,1);tick();b(s.b);get(n);icon(1);emit(0x6b);set(n);emit(0x0c,0,0x0b,0x0b);break}
  case'while':emit(0x02,0x40,0x03,0x40);tick();e(s.x);emit(0x45,0x0d,1);b(s.b);emit(0x0c,0,0x0b,0x0b);break;
  default:throw Error('internal statement')
  }}}
  tick();b(f.body);if(!isRun)emit(0x00);emit(0x0b);const num=f.locals.size-f.params.length+f.loops+1,fun=[1,...u(num),0x7f,...code];return [...u(fun.length),...fun];
 }
 const fuelBody=[0,...tickOps,0x0b],bodies=[fn(ast.run,true),...ast.functions.map(f=>fn(f,false)),...(fuelMode==='call'?[[...u(fuelBody.length),...fuelBody]]:[])],imports=vec([[...str('trash'),...str('number'),0,0],[...str('trash'),...str('text'),0,1]]);
 const exports=vec([[...str('run'),0,2],[...str('memory'),2,0],[...str('__fuel'),3,0],...ast.functions.map((f,i)=>[...str(f.name),0,...u(3+i)])]);
 const bytes=new Uint8Array([0,97,115,109,1,0,0,0,...sec(1,vec(types)),...sec(2,imports),...sec(3,[...u(fnTypes.length+1+(fuelMode==='call'?1:0)),2,...fnTypes.flatMap(u),...(fuelMode==='call'?[2]:[])]),...sec(5,[1,1,1,1]),...sec(6,[1,0x7f,1,0x41,0,0x0b]),...sec(7,exports),...sec(10,vec(bodies)),...(data.length?sec(11,vec(data)):[])]);
 if(!WebAssembly.validate(bytes))throw Error('Ошибка внутренней генерации WASM');return bytes
}
const name=i=>i<26?String.fromCharCode(97+i):'a'+i;
function compact(ast){
 const reserved=new Set([...ast.arrays.map(a=>a.name),...ast.functions.map(f=>f.name)]);const short=[];for(let i=0;short.length<512;i++){const s=name(i);if(!reserved.has(s))short.push(s)}
 function e(x,parent=0){if(x.k==='n')return String(x.v);if(x.k==='v')return short[x.idx];if(x.k==='str')return JSON.stringify(x.v);if(x.k==='arr')return x.name+'['+e(x.i)+']';if(x.k==='call')return x.name+'('+x.a.map(a=>e(a)).join(',')+')';if(x.k==='un'){let s=x.op+e(x.x,7);return parent>7?'('+s+')':s}let p=priority[x.op],s=e(x.a,p)+x.op+e(x.b,p+1);return p<parent?'('+s+')':s}
 function b(a){return a.map(s=>{switch(s.k){case'let':return '@'+short[s.idx]+'='+e(s.x)+';';case'set':return short[s.idx]+'='+e(s.x)+';';case'astore':return s.name+'['+e(s.i)+']='+e(s.x)+';';case'out':return '>'+e(s.x)+';';case'ret':return '^'+e(s.x)+';';case'drop':return e(s.x)+';';case'loop':return '~'+e(s.x)+'{'+b(s.b)+'}';case'while':return '&'+e(s.x)+'{'+b(s.b)+'}';case'if':return '?'+e(s.x)+'{'+b(s.b)+'}'+(s.e.length?':{'+b(s.e)+'}':'')}}).join('').replace(/;$/,'')}
 return ast.arrays.map(a=>'@'+a.name+'['+a.size+'];').join('')+ast.functions.map(f=>'$'+f.name+'('+f.params.map((_,i)=>short[i]).join(',')+'){'+b(f.body)+'}').join('')+b(ast.run.body)
}
function compile(s,options={}){let ast=parse(s),bytes=generate(ast,options);return {ast,bytes,compact:compact(ast)}}
function same(a,b){return a.length===b.length&&a.every((x,i)=>x===b[i])}
function verifyPack(s,options={}){let r=compile(s,options),p=compile(r.compact,options);if(!same(r.bytes,p.bytes))throw Error('Сжатие изменило бинарник');return r}
async function createRuntime(bytes,options={}){
 let instance,output=[],steps=0,siz=0,max=Math.max(1,Math.min(50000,Math.floor(Number(options.maxSteps)||50000)));
 function push(s){s=String(s);siz+=s.length;if(output.length>=3000||siz>65536)throw Error('Лимит вывода');output.push(s)}
 ({instance}=await WebAssembly.instantiate(bytes,{trash:{number:push,text:(p,n)=>{if(p<0||n<0||p+n>65536)throw Error('Невалидная строка');push(dec.decode(new Uint8Array(instance.exports.memory.buffer,p,n)))},tick:()=>{if(++steps>max)throw Error('Лимит шагов: '+max)}}}));
 return {call(name,...args){
  if(name==='memory'||typeof instance.exports[name]!=='function')throw Error('Неизвестная функция экспорта');
  steps=0;output=[];siz=0;const fuel=instance.exports.__fuel;if(fuel)fuel.value=max;
  let value;try{value=instance.exports[name](...args)}catch(err){if(fuel&&fuel.value<0)throw Error('Лимит шагов: '+max);throw err}
  if(fuel)steps=max-fuel.value;return {value,output:[...output],steps}
 },exports:instance.exports}
}
async function run(bytes,opt={}){const runtime=await createRuntime(bytes,opt);return runtime.call('run')}
const API={lex,parse,compile,run,createRuntime,verifyPack,TrashError,same};if(typeof module==='object'&&module.exports)module.exports=API;else root.Trash=API;
})(typeof globalThis!=='undefined'?globalThis:this);
