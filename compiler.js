(function(root){
'use strict';
class TrashError extends Error{constructor(token,msg,details){super(msg);this.name='TrashError';this.line=token?.line||1;this.column=token?.column||1;this.details={code:'COMPILE',...details}}}
// Host-configurable compilation bounds. Runtime fuel is separate; the
// self-host and checked native backends retain their fixed ABI limits.
const DEFAULT_LIMITS=Object.freeze({sourceUnits:40000,lexerTokens:32000,functions:224});
const HARD_LIMITS=Object.freeze({sourceUnits:80000,lexerTokens:64000,functions:448});
const LIMIT_FLAGS=Object.freeze({sourceUnits:'max-source-units',lexerTokens:'max-lexer-tokens',functions:'max-functions'});
const DEFAULT_STEPS=50000,MAX_STEPS=50000;
function normalizeLimits(overrides){
 if(overrides===undefined||overrides===DEFAULT_LIMITS)return DEFAULT_LIMITS;
 if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))throw new TrashError(null,'Неверные лимиты',{code:'LIMIT_CONFIG'});
 const limits={...DEFAULT_LIMITS};
 for(const [key,n] of Object.entries(overrides)){
  if(!Object.hasOwn(HARD_LIMITS,key)||!Number.isSafeInteger(n)||n<1||n>HARD_LIMITS[key])
   throw new TrashError(null,'Недопустимый лимит '+key,{code:'LIMIT_CONFIG',limit:key,...(Object.hasOwn(HARD_LIMITS,key)?{hardMaximum:HARD_LIMITS[key]}:{})});
  limits[key]=n
 }
 return limits
}
function limitDetails(key,used,maximum,warning=false){
 const code={sourceUnits:'LIMIT_SOURCE',lexerTokens:'LIMIT_TOKENS',functions:'LIMIT_FUNCTIONS'}[key];
 const hardMaximum=HARD_LIMITS[key],flag='--'+LIMIT_FLAGS[key];
 return {code:warning?code+'_NEAR':code,limit:key,used,maximum,hardMaximum,
  hint:maximum<hardMaximum?'Настрой '+flag+'=N (1..'+hardMaximum+') в хосте / options.limits.'+key:'Достигнут жёсткий предел; разбей исходник на модули.'}
}
function checkSource(src,overrides){
 const limits=normalizeLimits(overrides);
 if(typeof src!=='string')throw new TrashError(null,'Исходник не текст',{code:'SOURCE_TYPE'});
 if(src.length>limits.sourceUnits)throw new TrashError(null,'Исходник превышает лимит '+limits.sourceUnits+' кодовых единиц UTF-16',limitDetails('sourceUnits',src.length,limits.sourceUnits));
 return limits
}
function nearLimits(usage,limits){
 return Object.entries(usage).flatMap(([key,used])=>5*used>=4*limits[key]?[limitDetails(key,used,limits[key],true)]:[])
}
function runtimeWarning(used,maximum){
 return 5*used>=4*maximum?{code:'FUEL_NEAR',limit:'maxSteps',used,maximum,hardMaximum:MAX_STEPS,hint:maximum<MAX_STEPS?'Укажи maxSteps в хосте или --max-steps=N (1..'+MAX_STEPS+') в хосте.':'Разбей работу на несколько вызовов.'}:null
}
const words=new Map(Object.entries({let:'let','пусть':'let','переменная':'let',print:'print','печать':'print','вывод':'print',repeat:'repeat','повтори':'repeat',if:'if','если':'if',else:'else','иначе':'else',set:'set','установи':'set','变量':'let','令':'let','输出':'print','打印':'print','重复':'repeat','如果':'if','否则':'else','设置':'set',create:'create','создай':'create','创建变量':'createzh',variable:'variable','переменную':'variable',with:'with','со':'with',value:'value','значением':'value','值为':'value',increase:'inc','увеличь':'inc','增加':'inczh',by:'by','на':'by',show:'print',display:'print','выведи':'print','显示':'print',times:'times','раз':'times','次':'times',equals:'==','равно':'==','等于':'==',fn:'fn','функция':'fn','函数':'fn',array:'array','массив':'array','数组':'array',return:'return','верни':'return','返回':'return',while:'while','пока':'while','当':'while'}));
const ops={'==':0x46,'!=':0x47,'<':0x48,'>':0x4a,'<=':0x4c,'>=':0x4e,'+':0x6a,'-':0x6b,'*':0x6c,'/':0x6d,'%':0x6f};
const memops=new Map([['wread',3],['wwrite',4],['zero',1],['clear',2],['copy',3],['mask4_f32',6],['prefix_i32',2]]);
const reductions=new Set(['sum_i32','dot_i32','dot_i16']);
// Small v128.const probe. Scalar code remains available for older WebAssembly engines.
const simdAvailable=WebAssembly.validate(Uint8Array.of(0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,22,1,20,0,253,12,...Array(16).fill(0),11));
const intrinsic=new Map(Object.entries({band:0x71,bor:0x72,bxor:0x73,shl:0x74,shr:0x75,ushr:0x76}));
const floatOps={'+':0xa0,'-':0xa1,'*':0xa2,'/':0xa3,'==':0x61,'!=':0x62,'<':0x63,'>':0x64,'<=':0x65,'>=':0x66};
const isFloat=t=>t==='f64'||t==='f32';
// BigInt v1 is an explicitly typed transient value, represented only by
// an opaque i32 handle in WASM. It never uses Number as numeric storage.
const BIG_BITS=4096,BIG_DIGITS=1234,BIG_VALUES=8192,BIG_OPS=32768,BIG_SLOT=516;
const bigOps={'+':1,'-':2,'*':3,'/':4,'%':5,'==':6,'!=':7,'<':8,'>':9,'<=':10,'>=':11};
function bigError(message,code='BIGINT_LIMIT'){return new TrashError(null,message,{code})}
function validBig(v){const bound=1n<<BigInt(BIG_BITS);if(v<=-bound||v>=bound)throw bigError('BigInt: превышен предел '+BIG_BITS+' бит');return v}
function writeBigSlot(slot,value){
 let mag=value<0n?-value:value,i=0;
 while(mag){slot.setUint8(4+i++,Number(mag&255n));mag>>=8n}
 for(let j=i;j<512;j++)slot.setUint8(4+j,0);
 slot.setInt32(0,value<0n?-i:i,true)
}

const f32Ops={'+':0x92,'-':0x93,'*':0x94,'/':0x95,'==':0x5b,'!=':0x5c,'<':0x5d,'>':0x5e,'<=':0x5f,'>=':0x60};
const typedIntrinsic=new Map([['len_str',['str','i32',[0x28,2,0]]],['f64',['i32','f64',[0xb7]]],['trunc_i32',['f64','i32',[0xaa]]],['floor_f64',['f64','f64',[0x9c]]],['abs_f64',['f64','f64',[0x99]]],['round_f32',['f64','f64',[0xb6,0xbb]]],['i32_to_f32',['i32','f32',[0xb2]]],['to_f32',['f64','f32',[0xb6]]],['to_f64',['f32','f64',[0xbb]]],['trunc_i32_f32',['f32','i32',[0xa8]]],['sqrt_f32',['f32','f32',[0x91]]],['abs_f32',['f32','f32',[0x8b]]],['floor_f32',['f32','f32',[0x8e]]],['sqrt_f64',['f64','f64',[0x9f]]],['ctz_i32',['i32','i32',[0x68]]],['select_i32',[['i32','i32','i32'],'i32',[0x1b]]],['select_f32',[['f32','f32','i32'],'f32',[0x1b]]],['clamp_f32',[['f32','f32','f32'],'f32',[]]],['norm3_f32',[['f32','f32','f32','f32'],'f32',[]]]]);
const i32Scalar=new Map([['abs_i32',1],['min_i32',2],['max_i32',2],['clamp_i32',3]]);
const boolLit=new Map([['true',1],['false',0],['True',1],['False',0],['TRUE',1],['FALSE',0],['истина',1],['ложь',0],['Истина',1],['Ложь',0],['真',1],['假',0]]);
const priority={'||':1,'&&':2,'==':3,'!=':3,'<':4,'>':4,'<=':4,'>=':4,'+':5,'-':5,'*':6,'/':6,'%':6};
function reservedFn(name){return ['run','memory','__fuel'].includes(name)||intrinsic.has(name)||typedIntrinsic.has(name)||memops.has(name)||i32Scalar.has(name)}
function lex(src,overrides){
 const limits=checkSource(src,overrides);
 let t=[],i=0,line=1,column=1;function add(k,v,l=line,c=column){t.push({k,v,line:l,column:c});if(t.length>limits.lexerTokens)throw new TrashError(t.at(-1),'Слишком много токенов: лимит '+limits.lexerTokens,limitDetails('lexerTokens',t.length,limits.lexerTokens))}
 while(i<src.length){let s=src.slice(i),c=src[i],l=line,p=column,m;
  if(c==='\r'){i++;column++;continue}if(c==='\n'){add(';',';',l,p);i++;line++;column=1;continue}if(/\s/.test(c)){i++;column++;continue}
  if(s.startsWith('//')||c==='#'){let n=s.indexOf('\n');if(n===-1)break;i+=n;column+=n;continue}
  if(s.startsWith('/*')){
   let j=2;column+=2;while(j<s.length&&!(s[j]==='*'&&s[j+1]==='/')){if(s[j]==='\n'){line++;column=1}else column++;j++}
   if(j>=s.length)throw new TrashError({line:l,column:p},'Незакрытый комментарий');
   i+=j+2;column+=2;continue
  }
  if(c==='"'){m=s.match(/^"(?:[^"\\\r\n]|\\.)*"/u);if(!m)throw new TrashError({line:l,column:p},'Незакрытая строка');let v;try{v=JSON.parse(m[0])}catch{throw new TrashError({line:l,column:p},'Неверная последовательность в строке')}add('str',v,l,p);i+=m[0].length;column+=m[0].length;continue}
  if(m=s.match(/^\d+n(?![\p{L}\p{N}_])/u)){const raw=m[0].slice(0,-1);if(raw.length>BIG_DIGITS||BigInt(raw)>=(1n<<BigInt(BIG_BITS)))throw new TrashError({line:l,column:p},'Литерал BigInt вне допустимого диапазона',{code:'BIGINT_LIMIT',maximumBits:BIG_BITS});add('big',raw,l,p);i+=m[0].length;column+=m[0].length;continue}
  if(m=s.match(/^(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?|^\d+[eE][+-]?\d+|^\d+(?=f(?:32|64)(?![\p{L}\p{N}_]))/u)){
   const suffix=s.slice(m[0].length).match(/^f(?:32|64)(?![\p{L}\p{N}_])/u)?.[0],single=suffix==='f32',v=Number(m[0]);
   if(!Number.isFinite(v))throw new TrashError({line:l,column:p},'Литерал f64 должен быть конечным числом');
   if(single&&!Number.isFinite(Math.fround(v)))throw new TrashError({line:l,column:p},'Литерал f32 вне диапазона');
   const raw=suffix==='f64'&&!/[.eE]/.test(m[0])?m[0]+'.0':m[0];add(single?'float32':'float',raw,l,p);
   const used=m[0].length+(suffix?3:0);i+=used;column+=used;continue
  }
  if(m=s.match(/^0[xX][0-9A-Fa-f]+/)){let v=parseInt(m[0],16);if(!Number.isSafeInteger(v)||v>2147483648)throw new TrashError({line:l,column:p},'Число вне диапазона i32');add('num',v,l,p);i+=m[0].length;column+=m[0].length;continue}
  if(m=s.match(/^\d+/)){let v=Number(m[0]);if(!Number.isInteger(v)||v>2147483648)throw new TrashError({line:l,column:p},'Число вне диапазона i32');add('num',v,l,p);i+=m[0].length;column+=m[0].length;continue}
  if(m=s.match(/^[\p{L}_][\p{L}\p{N}_]*/u)){let v=m[0],k=words.get(v)||'id';add(k,v,l,p);i+=v.length;column+=v.length;continue}
  const double=s.slice(0,2);if(['==','!=','<=','>=','&&','||','+=','-=','*=','/=','%=','++'].includes(double)){add(double,double,l,p);i+=2;column+=2;continue}
  if('@>~?:=;{}()+-*/%<[],$^&!.'.includes(c)){add(c,c,l,p);i++;column++;continue}
  throw new TrashError({line:l,column:p},'Неизвестный символ: '+c)
 }
 add('eof','');return t
}
// Explicit numeric specialization keeps runtime ABI and bytecode monomorphic.
function specialize(tokens){
 const templates=new Map(),plain=[],instances=new Map();
 const matchEnd=(start)=>{
  let n=1;
  for(let j=start+1;j<tokens.length;j++){
   if(tokens[j].k==='{')n++;
   if(tokens[j].k==='}'&&!--n)return j+1
  }
  throw new TrashError(tokens[start],'Незакрытый шаблон')
 };
 for(let i=0;i<tokens.length;){
  const t=tokens[i],name=tokens[i+1];
  if(!['$','fn'].includes(t.k)||name?.k!=='id'||tokens[i+2]?.k!=='<'){plain.push(t);i++;continue}
  const param=tokens[i+3],kind=tokens[i+5];
  if(param?.k!=='id'||tokens[i+4]?.k!==':'||!['number','integer'].includes(kind?.v)||
     tokens[i+6]?.k!=='>'||tokens[i+7]?.k!=='('||templates.has(name.v))
   throw new TrashError(t,'Ожидалось уникальное имя и <T:number> или <T:integer>');
  let j=i+7;
  while(j<tokens.length&&tokens[j].k!=='{')j++;
  const end=matchEnd(j);
  templates.set(name.v,{t,name,param:param.v,kind:kind.v,body:tokens.slice(i+7,end)});
  i=end
 }
 if(!templates.size)return plain;
 const queues=[plain.slice(0,-1)],out=[];
 for(const list of queues){
  for(let i=0;i<list.length;i++){
   const t=list[i],q=t.k==='id'&&templates.get(t.v);
   if(!q||list[i+1]?.k!=='<'||list[i+3]?.k!=='>'||list[i+4]?.k!=='('){out.push(t);continue}
   const ty=list[i+2].v;
   if(ty!=='i32'&&!(q.kind==='number'&&isFloat(ty)))throw new TrashError(t,'Нарушено ограничение типа '+q.kind);
   const id='.'+t.v+'_'+ty;
   if(!instances.has(id)){
    instances.set(id,true);
    const body=q.body.map(x=>x.k==='id'&&x.v===q.param?{...x,v:ty}:x);
    queues.push([{...t,k:';',v:';'},q.t,{...q.name,v:id},...body])
   }
   out.push({...t,v:id});i+=3
  }
  if(out.length>40000)throw new TrashError(out.at(-1),'Слишком много специализаций',{code:'LIMIT_SPECIALIZATIONS',used:out.length,maximum:40000,hardMaximum:40000,hint:'Уменьши число специализаций или разбей модуль.'})
 }
 return [...out,plain.at(-1)]
}
function analyzeEffects(functions){
 const summary=new Map();
 for(const f of functions.values()){
  const row={needs:new Set(),fails:new Set(['fuel']),calls:new Set()};
  summary.set(f.name,row);
  function walk(x){
   if(!x||typeof x!=='object')return;
   if(Array.isArray(x)){x.forEach(walk);return}
   if(x.k==='out')row.needs.add('output');
   if(x.k==='arr'||x.k==='astore'||x.k==='memop'){
    row.fails.add('bounds');
    if(x.k==='arr'||x.op||x.k==='memop'&&!['clear','zero'].includes(x.name))row.needs.add('read');
    if(x.k==='astore'||x.k==='memop'&&['clear','zero','copy','wwrite','mask4_f32','prefix_i32'].includes(x.name))row.needs.add('write')
   }
   if((x.op==='/'||x.op==='%')&&!isFloat(x.ty)&&!isFloat(x.element))row.fails.add('division');
   if(x.k==='call'){
    if(x.name==='trunc_i32'||x.name==='trunc_i32_f32')row.fails.add('conversion');
    if(functions.has(x.name))row.calls.add(x.name);
    else if(![typedIntrinsic,intrinsic,i32Scalar].some(set=>set.has(x.name))){
     row.needs.add('external');row.fails.add('external')
    }
   }
   for(const k of ['x','a','b','i','e'])walk(x[k])
  }
  walk(f.body)
 }
 let changed=true;
 while(changed){
  changed=false;
  for(const r of summary.values())for(const target of r.calls)
   for(const k of ['needs','fails'])for(const v of summary.get(target)[k]){
    if(!r[k].has(v)){r[k].add(v);changed=true}
   }
 }
 for(const f of functions.values()){
  f.effects={};
  for(const k of ['needs','fails']){
   const actual=f.effects[k]=[...summary.get(f.name)[k]].sort();
   if(f.contract?.[k])for(const v of actual)if(!f.contract[k].includes(v))
    throw new TrashError(f.contract.t,'В '+k+' пропущено '+v,{code:'EFFECT',fn:f.name,missing:v})
  }
 }
}
// Lower records before the ordinary scope/type pass. Synthetic identifiers
// use a character the lexer never accepts in user-defined names.
function expandTypes(input){
 const derived=new Set();
 const record=new Map(),locals=new Map(),out=[];
 let depth=0,serial=0;
 function need(t,k){if(t?.k!==k)throw new TrashError(t,'Ожидалось '+k);return t}
 const token=(t,k,v=k)=>({...t,k,v});
 function fields(t){
  const xs=record.get(t.v);
  if(!xs)throw new TrashError(t,'Неизвестная структура '+t.v);
  return xs
 }
 for(let i=0;i<input.length;){
  const t=input[i++],next=input[i];
  if(t.k==='@'&&next?.v==='derive'&&input[i+1]?.k==='('){
   if(input[i+2]?.v!=='eq'||input[i+3]?.k!==')')throw new TrashError(next,'Ожидалось @derive(eq)');
   i+=4;while(input[i]?.k===';')i++;
   if(input[i]?.v!=='struct')throw new TrashError(next,'После derive нужна структура');
   derived.add(input[i+1]?.v);continue
  }
  if(t.k==='id'&&t.v==='eq'&&next?.k==='('&&locals.has(input[i+1]?.v)){
   const a=locals.get(input[i+1].v),b=locals.get(input[i+3]?.v);
   if(!derived.has(a.type)||b?.type!==a.type||input[i+2]?.k!==','||input[i+4]?.k!==')')
    throw new TrashError(t,'eq требует две структуры одного типа с @derive(eq)');
   i+=5;out.push(token(t,'('));
   for(const [key,id] of a.ids){
    if(out.at(-1).k!== '(')out.push(token(t,'&&'));
    out.push(token(t,'id',id),token(t,'=='),token(t,'id',b.ids.get(key)))
   }
   out.push(token(t,')'));continue
  }
  if(t.k==='id'&&t.v==='struct'&&next.k==='id'){
   if(depth||record.has(next.v))throw new TrashError(t,'Повтор или вложенное объявление структуры');
   i++;need(input[i++],'{');
   const xs=[];
   while(input[i]?.k!=='}'){
    if(input[i]?.k===';'){i++;continue}
    const field=need(input[i++],'id');need(input[i++],':');
    const ty=need(input[i++],'id');
    if(!['i32','f64','f32','str'].includes(ty.v)||xs.some(x=>x.field===field.v))
     throw new TrashError(field,'Неверное или повторное поле '+field.v);
    xs.push({field:field.v,ty:ty.v});
    if(input[i]?.k!=='}'&&input[i]?.k!==';')need(input[i++],',')
   }
   if(!xs.length||xs.length>64)throw new TrashError(next,'В структуре от 1 до 64 полей');
   record.set(next.v,xs);i++;continue
  }
  if(t.k==='{')depth++;
  if(t.k==='}'&&--depth===0)locals.clear();
  if((t.k==='@'||t.k==='let')&&next.k==='id'&&input[i+1]?.k===':'&&record.has(input[i+2]?.v)){
   const name=next.v,type=input[i+2],xs=fields(type);
   if(locals.has(name))throw new TrashError(next,'Повторное имя структуры '+name);
   i+=3;need(input[i++],'=');
   if(need(input[i++],'id').v!==type.v)throw new TrashError(type,'Неверный конструктор');
   need(input[i++],'(');
   const ids=new Map();
   for(let j=0;j<xs.length;j++){
    const {field,ty}=xs[j],id='.'+serial++;
    ids.set(field,id);
    out.push(t,token(next,'id',id),token(t,':'),token(type,'id',ty),token(t,'='));
    let level=0;
    while(i<input.length){
     const q=input[i];
     if(level===0&&(q.k===','||q.k===')'))break;
     if(q.k==='(')level++;
     if(q.k===')')level--;
     if(q.k==='eof'||q.k===';'||level<0)throw new TrashError(q,'Ожидалось значение поля');
     if(q.k==='id'&&input[i+1]?.k==='.')out.push(member(q,input[i+2])),i+=3;
     else out.push(q),i++
    }
    need(input[i++],j+1===xs.length?')':',');out.push(token(t,';'))
   }
   if(![';','}','eof'].includes(input[i]?.k))throw new TrashError(input[i],'Ожидалось ;');
   locals.set(name,{ids,type:type.v});continue
  }
  function member(obj,field){
   const id=locals.get(obj.v)?.ids.get(need(field,'id').v);
   if(!id)throw new TrashError(obj,'Неизвестное поле '+obj.v+'.'+field.v);
   return token(obj,'id',id)
  }
  if(t.k==='id'&&next.k==='.'){out.push(member(t,input[i+1]));i+=2;continue}
  out.push(t)
 }
 return out
}
// Captured, statically initialized top-level scalars occupy persistent
// storage. The default run-local behaviour remains for uncaptured locals.
function promoteGlobals(tokens){
 const captures=new Set(),shadowed=new WeakSet();
 for(let i=0;i<tokens.length;i++){
  if(!['fn','$'].includes(tokens[i].k))continue;
  const locals=new Set();let j=i+1;
  while(j<tokens.length&&tokens[j].k!=='(')j++;
  while(j<tokens.length&&tokens[j].k!=='{'){
   if(tokens[j].k==='id'&&['(',','].includes(tokens[j-1].k)){locals.add(tokens[j].v);shadowed.add(tokens[j])}
   j++
  }
  let level=1;
  for(j++;level&&j<tokens.length;j++){
   const t=tokens[j];
   if(t.k==='{')level++;if(t.k==='}')level--;
   if(t.k==='id'&&['@','let'].includes(tokens[j-1].k))locals.add(t.v);
   if(t.k==='id'){
    if(locals.has(t.v))shadowed.add(t);
    else if(tokens[j+1]?.k!=='(')captures.add(t.v)
   }
  }
  i=j-1
 }
 const out=[],global=new Map();let depth=0;
 for(let i=0;i<tokens.length;i++){
  const t=tokens[i],n=tokens[i+1];
  if(t.k==='{')depth++;
  if(t.k==='}')depth--;
  if(!depth&&['@','let'].includes(t.k)&&n.k==='id'&&captures.has(n.v)&&tokens[i+2]?.k!=='['){
    let j=i+2,ty='i32';
    if(tokens[j]?.k===':'){ty=tokens[j+1]?.v;j+=2}
    if(tokens[j++]?.k!=='='||!['i32','f64','f32','big'].includes(ty))continueDeclaration(t);
    const sign=tokens[j]?.k==='-'?(j++,-1):1;
    const v=tokens[j++];
    if(v?.k!==(ty==='i32'?'num':ty==='f32'?'float32':ty==='big'?'big':'float')||![';','eof'].includes(tokens[j]?.k)||
       (ty==='i32'&&sign*v.v>2147483647))
     throw new TrashError(n,'Глобальной переменной нужен числовой литерал');
    if(global.has(n.v))throw new TrashError(n,'Повторное объявление '+n.v);
    global.set(n.v,{ty,value:ty==='big'?(BigInt(v.v)*BigInt(sign)).toString():sign*Number(v.v)});
    out.push(t,n,{...n,k:'['},{...n,k:'num',v:1},{...n,k:']'},{...n,k:':'},{...n,k:'id',v:ty});
    i=j-1;continue
  }
  out.push(t);
  if(t.k==='id'&&global.has(t.v)&&!shadowed.has(t)&&n.k!=='('&&
     ![':', '$','fn','let','@'].includes(tokens[i-1]?.k)){
    if(n.k==='[')throw new TrashError(t,'Скаляр не является массивом');
    out.push({...t,k:'['},{...t,k:'num',v:0},{...t,k:']'})
  }
 }
 return {tokens:out,global};
 function continueDeclaration(t){throw new TrashError(t,'Ожидалась числовая константа')}
}
function parse(src,links=[],overrides){
 const limits=normalizeLimits(overrides);
 const raw=lex(src,limits),generic=raw.some((t,i)=>['$','fn'].includes(t.k)&&raw[i+2]?.k==='<');
 const special=generic?specialize(raw):raw;
 const structured=raw.some(t=>t.k==='.'||t.v==='struct');
 const {tokens,global}=promoteGlobals(structured?expandTypes(special):special);
 let extended=generic||structured||global.size>0,loopDepth=0,bigUsed=false;
 const arrays=new Map(),functions=new Map(),aliases=new Map(),refs=[];let at=0,nest=0,exprDepth=0,cells=0;
 const peek=()=>tokens[at],take=()=>tokens[at++],is=k=>peek().k===k,maybe=k=>is(k)?take():null;
 function need(k,msg='Ожидалось '+k){if(!is(k))throw new TrashError(peek(),msg);return take()}
 function seps(){while(is(';'))take()}function terminator(){if(is(';'))seps();else if(!is('}')&&!is('eof'))throw new TrashError(peek(),'Нужна новая строка или ;')}
 let scope={name:'run',locals:new Map(),localTypes:[],params:[],retType:'void',loops:0,body:[]};
 const run=scope;
 // Offer a spelling only for a single unambiguous one-edit match.
 function unknown(t,msg,names,fn=scope.name){
  const details={code:'NAME',fn};
  if(t.v.length>=2&&t.v.length<=64){
   const a=Array.from(t.v),matches=[];
   for(const name of names){
    if(name===t.v||name.length>66)continue;
    const b=Array.from(name);
    if(Math.abs(a.length-b.length)>1)continue;
    let i=0;while(i<a.length&&a[i]===b[i])i++;
    const same=(j,k)=>a.slice(j).join('')===b.slice(k).join('');
    const close=a.length===b.length?
     same(i+1,i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&same(i+2,i+2):
     a.length>b.length?same(i+1,i):same(i,i+1);
    if(close)matches.push(name);
    if(matches.length>1)break
   }
   if(matches.length===1)details.suggest=matches[0]
  }
  throw new TrashError(t,msg+t.v,details)
 }
 function lookup(t){
  if(scope.locals.has(t.v))return scope.locals.get(t.v);
  if(arrays.has(t.v))throw new TrashError(t,'Массив нельзя использовать как число: '+t.v+'. Укажи индекс, например '+t.v+'[0]',{code:'NAME',fn:scope.name,hint:t.v+'[0]'});
  if(functions.has(t.v)||aliases.has(t.v))throw new TrashError(t,'Функцию нужно вызывать: '+t.v+'()',{code:'NAME',fn:scope.name,hint:t.v+'()'});
  if(boolLit.has(t.v))throw new TrashError(t,'Нельзя присвоить литералу '+t.v,{code:'NAME',fn:scope.name});
  if(/^(for|foreach)$/i.test(t.v))throw new TrashError(t,'В Trash нет цикла for; используй ~n{...} или &условие{...}',{code:'NAME',fn:scope.name,hint:'~n{...}'});
  unknown(t,'Неизвестная переменная: ',scope.locals.keys());
 }
 function typeAnn(){if(!maybe(':'))return 'i32';const t=need('id','Ожидался тип i32 или f64');if(t.v==='big'){extended=true;bigUsed=true}if(t.v==='str'||t.v==='f32')extended=true;if(!['str','i32','f64','f32','big'].includes(t.v))throw new TrashError(t,'Неизвестный тип: '+t.v+'. Допустимы i32, f32, f64 и big');return t.v}
 function declare(t,ty='i32'){if(scope.locals.has(t.v))throw new TrashError(t,'Повторное объявление: '+t.v);if(scope.locals.size>=512)throw new TrashError(t,'Слишком много переменных');const i=scope.locals.size;scope.locals.set(t.v,i);scope.localTypes.push(ty);return i}
 function arr(t){const a=arrays.get(t.v);if(!a){if(scope.locals.has(t.v))throw new TrashError(t,'Переменная не массив: '+t.v,{code:'NAME',fn:scope.name});unknown(t,'Неизвестный массив: ',arrays.keys())}return a}
 function args(){let a=[];need('(');if(!is(')')){a.push(expr());while(maybe(','))a.push(expr())}need(')');return a}
 // A bare array was never a valid scalar argument. Keep user-defined scalar
 // functions with these names working, including forward calls.
 function isMemoryCall(name){
  if(!is('('))return false;
  const a=tokens[at+1];
  return memops.has(name)||reductions.has(name)&&a?.k==='id'&&arrays.has(a.v)&&!scope.locals.has(a.v)&&tokens[at+2]?.k===','
 }
 function memoryCall(t){ if(t.v==='prefix_i32'||t.v==='mask4_f32')extended=true;
  need('(');
  const a=arr(need('id','Нужен массив'));
  let other;
  if(t.v==='dot_i32'||t.v==='dot_i16'){need(',');other=arr(need('id','Нужен второй массив'))}
  if(t.v==='mask4_f32'?a.ty!=='f32':a.ty!=='i32'&&!(a.ty==='f32'&&['zero','clear','copy'].includes(t.v))||other&&other.ty!=='i32')throw new TrashError(t,'Эта операция требует массива i32');
  const params=[];
  while(maybe(','))params.push(expr());
  need(')');
  const count=memops.get(t.v)??2;
  if(params.length!==count&&!(other&&params.length===3))throw new TrashError(t,'Неверное количество аргументов: '+t.v,{code:'ARITY',fn:scope.name,want:other?[4,5]:count+1,got:params.length+(other?2:1)});
  return {k:'memop',name:t.v,array:a.name,base:a.base,size:a.size,other,a:params}
 }
 function expr(min=1){
  if(++exprDepth>64)throw new TrashError(peek(),'Слишком глубокое выражение');
  const t=take();let x;
  if(t.k==='big'){extended=true;bigUsed=true;x={k:'big',v:t.v}}else if(t.k==='str'){extended=true;x={k:'str',v:t.v}}else if(t.k==='num'){if(t.v>2147483647)throw new TrashError(t,'Число вне диапазона i32');x={k:'n',v:t.v}}else if(t.k==='float'||t.k==='float32'){if(t.k==='float32')extended=true;x={k:'float',v:Number(t.v),raw:t.v+(t.k==='float32'?'f32':''),single:t.k==='float32'}}
  else if(t.k==='id'){
   if(isMemoryCall(t.v))x=memoryCall(t);
   else if(is('(')){const a=args();x={k:'call',name:t.v,a,t};refs.push({call:x,fn:scope.name})}
   else if(maybe('[')){let i=expr();need(']');x={k:'arr',name:t.v,base:arr(t).base,size:arr(t).size,element:arr(t).ty,i}}
   else if(!scope.locals.has(t.v)&&boolLit.has(t.v))x={k:'n',v:boolLit.get(t.v)};
   else x={k:'v',idx:lookup(t)};
  }else if(t.k==='-'&&is('num')&&peek().v===2147483648){take();x={k:'n',v:-2147483648}}
  else if(t.k==='-'||t.k==='!')x={k:'un',op:t.k,x:expr(7)};
  else if(t.k==='('){x=expr();need(')')}else throw new TrashError(t,'Ожидалось числовое выражение');
  x.t??=t;
  while(priority[peek().k]>=min){const token=take(),op=token.k;x={k:'bin',t:token,op,a:x,b:expr(priority[op]+1)}}
  exprDepth--;return x
 }
 function block(){need('{');if(++nest>40)throw new TrashError(peek(),'Слишком много вложений');const b=body(true);need('}');nest--;return b}
 function declaration(t,form){
  if(form==='create')need('variable');
  const n=need('id','Нужно имя');
  if(maybe('[')){
   if(scope!==run||nest)throw new TrashError(n,'Массив должен быть объявлен на верхнем уровне');
   if(arrays.has(n.v)||run.locals.has(n.v)||functions.has(n.v)||aliases.has(n.v))throw new TrashError(n,'Повторное имя: '+n.v);
   const size=need('num','Нужен фиксированный размер массива').v;need(']');
   const ty=typeAnn(),width=ty==='big'?BIG_SLOT/4:ty==='f64'?2:1;
   if(ty==='str')throw new TrashError(n,'Массивы строк не поддерживаются');
   if(width===2||ty==='f32')extended=true;
   if(size<1||cells+size*width>5000000)throw new TrashError(n,'Массивы: суммарно от 1 до 5000000 элементов');
   arrays.set(n.v,{name:n.v,base:cells*4,size,ty,initial:global.get(n.v)?.value});cells+=size*width;terminator();return null
  }
  const ty=typeAnn();
  if(form==='array')throw new TrashError(n,'Нужен размер массива [n]');
  if(nest>(scope===run?0:1))throw new TrashError(t,'Объявляй переменные в начале функции или верхнего уровня');
  if(form==='create'){need('with');need('value')}else if(form==='createzh'){need('value')}else need('=');
  const x=expr();const idx=declare(n,ty);terminator();return {k:'let',idx,x,ty}
 }
 function func(start){
  if(scope!==run||nest)throw new TrashError(peek(),'Функции объявляются сверху');
  const n=need('id','Нужно имя функции');if(reservedFn(n.v)||functions.has(n.v)||arrays.has(n.v))throw new TrashError(n,'Зарезервированное или повторное имя функции');
  if(aliases.has(n.v))throw new TrashError(n,'Повторное имя функции');
  if(maybe(':')){const a=need('id','Нужен псевдоним');if(a.v===n.v||['run','memory'].includes(a.v)||aliases.has(a.v)||functions.has(a.v)||arrays.has(a.v)||reservedFn(a.v))throw new TrashError(a,'Некорректный псевдоним');aliases.set(a.v,n.v)}
  if(functions.size>=limits.functions)throw new TrashError(n,'Слишком много функций: лимит '+limits.functions,limitDetails('functions',functions.size+1,limits.functions));
  const f={name:n.v,locals:new Map(),localTypes:[],params:[],retType:'i32',loops:0,body:[]};functions.set(n.v,f);scope=f;need('(');
  if(!is(')')){do{const p=need('id');f.params.push(p.v);declare(p,typeAnn())}while(maybe(','))}
  need(')');if(f.params.length>16)throw new TrashError(n,'Не больше 16 аргументов');
  f.retType=typeAnn();if((f.retType==='big'||f.localTypes.includes('big'))&&(f.retType==='str'||f.localTypes.includes('str')))throw new TrashError(n,'BigInt ABI: строки в такой сигнатуре пока не поддерживаются',{code:'BIGINT_ABI'});
  while(is('id')&&['needs','fails'].includes(peek().v)){
   const tok=take(),key=tok.v;
   extended=true;f.contract??={t:tok};
   if(f.contract[key])throw new TrashError(tok,'Повтор '+key);
   const list=f.contract[key]=[];need('(');
   const options=key==='needs'?['read','write','output','external']:['fuel','bounds','division','conversion','external'];
   if(!is(')'))do{const q=need('id');if(!options.includes(q.v)||list.includes(q.v))throw new TrashError(q,'Неизвестный или повторный эффект '+q.v);list.push(q.v)}while(maybe(','));
   need(')')
  }
  f.body=block();f.span={start:[start.line,start.column],end:[tokens[at-1].line,tokens[at-1].column+1]};scope=run;seps();
  function returns(b){let last=b.at(-1);return !!last&&(last.k==='ret'||(last.k==='if'&&returns(last.b)&&returns(last.e)))}
  if(!returns(f.body))throw new TrashError(n,'Функция обязана вернуть значение на каждом завершающем пути');
  return null
 }
 function stmt(){
  const t=peek();
  if(t.k==='id'&&['break','continue','прервать','продолжить','跳出','继续'].includes(t.v)&&[';','}','eof'].includes(tokens[at+1]?.k)){
   if(!loopDepth)throw new TrashError(t,'Команда только внутри цикла');
   extended=true;take();terminator();return {k:['break','прервать','跳出'].includes(t.v)?'break':'continue'}
  }
  if(is('let')||is('@')||is('array')||is('create')||is('createzh'))return declaration(t,take().k)
  if(maybe('fn')||maybe('$'))return func(t);
  if(maybe('print')||maybe('>')){let x=is('str')?{k:'str',v:take().v}:expr();terminator();return {k:'out',x}}
  if(maybe('repeat')||maybe('~')){let x=expr(),id=scope.loops++;maybe('times');loopDepth++;let b=block();loopDepth--;seps();return {k:'loop',x,id,b}}
  if(maybe('while')||maybe('&')){let x=expr();loopDepth++;const b=block();loopDepth--;seps();return {k:'while',x,b}}
  if(maybe('if')||maybe('?')){let x=expr(),b=block();seps();let e=[];if(maybe('else')||maybe(':')){e=is('if')||is('?')?[stmt()]:block();seps()}return {k:'if',x,b,e}}
  if(maybe('return')||maybe('^')){if(scope===run)throw new TrashError(t,'return только в функции');let x=expr();terminator();return {k:'ret',x}}
  if(is('inc')||is('inczh')){const f=take().k,n=need('id');let idx=lookup(n);if(f==='inc')need('by');let x={k:'bin',op:'+',t:n,a:{k:'v',idx,t:n},b:expr()};terminator();return {k:'set',idx,x}}
  if(maybe('set')||is('id')){
   const n=need('id');if(isMemoryCall(n.v)){const x=memoryCall(n);terminator();return {k:'drop',x}}
   if(is('(')){const a=args(),x={k:'call',name:n.v,a,t:n};refs.push({call:x,fn:scope.name});terminator();return {k:'drop',x}}
   if(maybe('[')){let i=expr();need(']');const a=arr(n);let x,op=null;
    if(is('++')||(is('-')&&tokens[at+1]?.k==='-'&&tokens[at+1].line===peek().line&&tokens[at+1].column===peek().column+1)){const operator=take();op=operator.k[0];if(op==='-')take();x={k:'n',v:1,t:operator}}
    else if(['+=','-=','*=','/=','%='].includes(peek().k)){const operator=take();op=operator.k[0];x=expr()}
    else {need('=');x=expr()}
    terminator();return {k:'astore',name:n.v,base:a.base,size:a.size,element:a.ty,i,x,op}}
   let idx=lookup(n);let x;
   if(is('++')||(is('-')&&tokens[at+1]?.k==='-'&&tokens[at+1].line===peek().line&&tokens[at+1].column===peek().column+1)){const operator=take(),op=operator.k[0];if(op==='-')take();x={k:'bin',op,t:operator,a:{k:'v',idx,t:n},b:{k:'n',v:1,t:operator}}}
   else if(['+=','-=','*=','/=','%='].includes(peek().k)){const operator=take(),op=operator.k[0];x={k:'bin',op,t:operator,a:{k:'v',idx,t:n},b:expr()}}
   else {need('=');x=expr()}terminator();return {k:'set',idx,x}
  }
  if(t.k==='id'&&/^(for|foreach|loop)$/i.test(t.v))throw new TrashError(t,'В Trash нет цикла for; используй ~n{...} или &условие{...}',{hint:'~n{...}'});
  throw new TrashError(t,'Неизвестная команда: '+t.v)
 }
 function body(inner){const a=[];seps();while(!is('eof')&&!is('}')){const token=peek();let s=stmt();if(s){s.t=token;a.push(s)};seps()}if(!inner&&!is('eof'))throw new TrashError(peek(),'Лишняя закрывающая }');return a}
 run.body=body(false);
 // Project imports are signatures, not source stubs. They use the same
 // arity/type checks as local calls and have no body to inline or export.
 const external=new Map();
 for(const {name,params,result} of links){
  const t=typeof name==='string'?lex(name):[];
  if(t.length!==2||t[0].k!=='id'||t[0].v!==name||functions.has(name)||aliases.has(name)||
     arrays.has(name)||external.has(name)||reservedFn(name)||
     reductions.has(name))
   throw new TrashError(null,'Некорректный или повторный импорт: '+name);
  if(!Array.isArray(params)||params.length>16||[...params,result].some(t=>t!=='i32'&&t!=='big'&&!isFloat(t)))
   throw new TrashError(null,'Некорректная сигнатура: '+name);
  if(params.includes('big')||result==='big'){extended=true;bigUsed=true}
  external.set(name,{name,params,localTypes:params,retType:result})
 }

 for(const {call:r,fn} of refs){
  if(aliases.has(r.name))r.name=aliases.get(r.name);
  const want=typedIntrinsic.has(r.name)?(Array.isArray(typedIntrinsic.get(r.name)[0])?typedIntrinsic.get(r.name)[0].length:1):i32Scalar.has(r.name)?i32Scalar.get(r.name):intrinsic.has(r.name)?2:(functions.get(r.name)??external.get(r.name))?.params.length;
  if(want===undefined){
   const alias={min:'min_i32',max:'max_i32',abs:'abs_i32',clamp:'clamp_i32',Math_min:'min_i32'};
   if(alias[r.name])throw new TrashError(r.t,'Неизвестная функция: '+r.name+'. Используй '+alias[r.name],{code:'NAME',fn,suggest:alias[r.name],hint:alias[r.name]});
   unknown(r.t,'Неизвестная функция: ',[...functions.keys(),...external.keys(),...aliases.keys(),...intrinsic.keys(),...typedIntrinsic.keys(),...i32Scalar.keys(),...memops.keys(),...reductions],fn);
  }
  if(functions.has(r.name))functions.get(r.name).called=true;
  if(want!==r.a.length)throw new TrashError(r.t,'Неверное количество аргументов: '+r.name,{code:'ARITY',fn,want,got:r.a.length})
 }
 // Keep diagnostics on the offending operand, even for forward calls.
 function check(f){let hasFloat=isFloat(f.retType)||f.localTypes.some(isFloat);
  function expect(x,want){
   const got=ex(x);
   if(got!==want){const details={code:'TYPE',fn:f.name,want,got};if(want==='f64'&&got==='i32')details.hint='для f64 нужен литерал вида 1.0 или f64(...)';if(want==='i32'&&got==='f64')details.hint='для i32 используй trunc_i32(...) или целый литерал';throw new TrashError(x.t,'Несовпадение типов: ожидался '+want+', получен '+got,details)}
  }
  function ex(x){
   let t='i32';
   switch(x.k){
    case 'n':break;
    case 'big':t='big';break;
    case 'float':t=x.single?'f32':'f64';break;
    case 'str':t='str';break;
    case 'v':t=f.localTypes[x.idx];break;
    case 'arr':expect(x.i,'i32');t=x.element;break;
    case 'memop':if(x.name==='mask4_f32'){expect(x.a[0],'i32');expect(x.a[1],'i32');if(x.a[1].k!=='n'||x.a[1].v<4||x.a[1].v*3>x.size)throw new TrashError(x.t,'invalid SoA stride');expect(x.a[2],'i32');if(x.a[2].k!=='n'||x.a[2].v<3*x.a[1].v||x.a[2].v>x.size-4)throw new TrashError(x.t,'invalid result range');for(const a of x.a.slice(3)){expect(a,'f32');if(!['v','float'].includes(a.k))throw new TrashError(x.t,'mask4_f32 coordinates must be local values or literals')}}else x.a.forEach(a=>expect(a,'i32'));break;
    case 'call':
     if(typedIntrinsic.has(x.name)){
      const [a,b]=typedIntrinsic.get(x.name);if(Array.isArray(a))x.a.forEach((v,i)=>expect(v,a[i]));else expect(x.a[0],a);t=b;hasFloat=true
     }else if(intrinsic.has(x.name)||i32Scalar.has(x.name))x.a.forEach(a=>expect(a,'i32'));
     else{
      const q=functions.get(x.name)??external.get(x.name);x.a.forEach((a,i)=>expect(a,q.localTypes[i]));t=q.retType
     }
     break;
    case 'un':if(x.op==='!')expect(x.x,'i32');else {t=ex(x.x);if(t==='str')throw new TrashError(x.t,'Оператор для строки недоступен')}break;
    case 'bin':{
     const a=ex(x.a);expect(x.b,a);
     if(a==='str'&&!['==','!='].includes(x.op))throw new TrashError(x.t,'Строки поддерживают == и !=');
     if(a==='big'&&!Object.hasOwn(bigOps,x.op))throw new TrashError(x.t,'Оператор '+x.op+' не поддерживается для BigInt',{code:'OP',fn:f.name,got:a});
     if(isFloat(a)&&!Object.hasOwn(floatOps,x.op))
      throw new TrashError(x.t,'Оператор '+x.op+' не поддерживается для f64',{code:'OP',fn:f.name,want:'i32',got:a});
     t=['==','!=','<','>','<=','>=','&&','||'].includes(x.op)?'i32':a;
     break
    }
    default:throw new Error('type checker unknown '+x.k)
   }
   x.ty=t;if(isFloat(t))hasFloat=true;return t
  }
  function stmts(list){
   for(const q of list)switch(q.k){
    case 'let':case 'set':expect(q.x,f.localTypes[q.idx]);break;
    case 'break':case 'continue':break;
    case 'astore':expect(q.i,'i32');expect(q.x,q.element);
     if(isFloat(q.element)&&q.op==='%')throw new TrashError(q.t,'Нет остатка f64');break;
    case 'ret':expect(q.x,f.retType);break;
    case 'out':ex(q.x);break;
    case 'drop':ex(q.x);break;
    case 'if':case 'while':case 'loop':expect(q.x,'i32');stmts(q.b);if(q.e)stmts(q.e);break;
    default:throw new Error('type checker statement '+q.k)
   }
  }
  stmts(f.body);f.hasFloat=hasFloat;
 }
 check(run);for(const f of functions.values())check(f);
 analyzeEffects(functions);
 const warnings=5*src.length>=4*limits.sourceUnits||5*raw.length>=4*limits.lexerTokens||5*functions.size>=4*limits.functions?nearLimits({sourceUnits:src.length,lexerTokens:raw.length,functions:functions.size},limits):[];
 return {original:extended?src:undefined,...(bigUsed?{hasBig:true}:{}),run,functions:[...functions.values()],arrays:[...arrays.values()],cells,...(external.size?{links:[...external.values()]}:{}),...(warnings.length?{warnings}:{})}
}
const enc=new TextEncoder(),dec=new TextDecoder();
const u=n=>{let v=[];do{let b=n&127;n>>>=7;v.push(b|(n?128:0))}while(n);return v};
const signed=n=>{let v=[],end=false;n|=0;while(!end){let b=n&127;n>>=7;end=(n===0&&(b&64)===0)||(n===-1&&(b&64)!==0);v.push(b|(end?0:128))}return v};
const str=s=>{let b=[...enc.encode(s)];return [...u(b.length),...b]},vec=a=>[...u(a.length),...a.flat()],sec=(id,a)=>[id,...u(a.length),...a];
// Keep source locations beside the binary, so pack and translation retain
// identical bytecode even when spelling and whitespace differ.
const maps = new WeakMap();
function attachMap(target,bytes){
 const map=maps.get(bytes);
 if(map)maps.set(target,map);
 return target
}
function locate(err,bytes,limit,modules){
 const sequence=modules||[{bytes}],frames=[];
 let byFunction=maps.get(sequence[0].bytes),level=0,previous;
 const stack=String(err.stack||'');
 if(byFunction)for(const m of stack.matchAll(/(?:wasm:\/\/wasm\/([\da-f]+):)?wasm-function\[(\d+)\]:0x([0-9a-f]+)/gi)){
   if(previous&&m[1]!==previous){
    level++;if(!sequence[level])break;
    byFunction=maps.get(sequence[level].bytes)
   }
   previous=m[1];
   const row=byFunction?.get(+m[2]);
   if(!row)continue;
   const pc=parseInt(m[3],16)-row.start;
   if(pc<0||pc>=row.length)continue;
   const pos=row.points.findLast(p=>p[0]<=pc);
   frames.push({fn:(sequence[level].name?sequence[level].name+'.':'')+row.fn,line:pos?.[1]??row.line,column:pos?.[2]??row.column})
 }
 if(limit)err.message=modules?'Step limit: '+limit:'Лимит шагов: '+limit;
 if(frames.length){
   const {fn,line,column}=frames[0];
   const code=limit?'FUEL':err.details?.code?.startsWith('BIGINT_')?err.details.code:/by zero/.test(err.message)?'DIV_ZERO':
    /unreachable/.test(err.message)?'BOUNDS_OR_TRAP':'RUNTIME';
   Object.assign(err,{line,column,details:{fn,code,frames}})
 }
 if(limit)err.details={...err.details,code:'FUEL',limit:'maxSteps',maximum:limit,hardMaximum:MAX_STEPS,hint:limit<MAX_STEPS?'Укажи maxSteps в хосте или --max-steps=N (1..'+MAX_STEPS+') в хосте.':'Разбей работу на несколько вызовов.'};
 return err
}
function generate(ast,genOptions={}){
 if(ast.hasBig&&genOptions.memoryGroup)throw new TrashError(null,'BigInt: общая линейная память модулей пока не поддерживается',{code:'BIGINT_ABI'});
 const bigArrays=ast.arrays.some(a=>a.ty==='big'),options=genOptions,wt=t=>t==='f64'?0x7c:t==='f32'?0x7d:0x7f;
 const imported=!!options.memoryGroup, pagesForData=Math.max(1,Math.ceil(ast.cells*4/65536));
 if(imported&&!options.project)throw Error('Memory groups require a linked project');
 const printsFloat=body=>body.some(q=>q.k==='out'&&isFloat(q.x.ty)||q.b&&printsFloat(q.b)||q.e&&printsFloat(q.e));
 const floatOut=printsFloat(ast.run.body)||ast.functions.some(f=>printsFloat(f.body));
 const deps=ast.links??[],trace=2+deps.length,floatOutIndex=trace+(options.profile?1:0),bigImport=floatOutIndex+(floatOut?1:0),start=bigImport+(ast.hasBig?3:0)+(bigArrays?3:0);
 if(options.profile&&!options.project)throw Error('Profiling requires a project');
 if((deps.length&&!options.project)||(options.project&&options.autoFuel))throw Error('Project imports require shared fuel');
 const data=[],fnIdx=new Map(ast.functions.map((f,i)=>[f.name,start+1+i]));
 deps.forEach((f,i)=>fnIdx.set(f.name,2+i));let offset=ast.cells*4;
 for(const a of ast.arrays)if(a.initial!==undefined){
  const v=new DataView(new ArrayBuffer(a.ty==='big'?BIG_SLOT:a.ty==='f64'?8:4));
  if(a.ty==='big')writeBigSlot(v,validBig(BigInt(a.initial)));else if(a.ty==='f64')v.setFloat64(0,a.initial,true);else if(a.ty==='f32')v.setFloat32(0,a.initial,true);else v.setInt32(0,a.initial,true);
  data.push([0,0x41,...signed(a.base),0x0b,...u(v.byteLength),...new Uint8Array(v.buffer)])
 }
 const strings=new Map();
 function intern(text){
  if(strings.has(text))return strings.get(text);
  const raw=enc.encode(text),p=offset;
  if(offset+raw.length+4>ast.cells*4+65536)throw new TrashError(null,'Слишком много строк');
  const len=new DataView(new ArrayBuffer(4));len.setUint32(0,raw.length,true);
  data.push([0,0x41,...signed(p),0x0b,...u(raw.length+4),...new Uint8Array(len.buffer),...raw]);
  strings.set(text,p);offset+=4+raw.length;return p
 }
 const types=[[0x60,1,0x7f,0],[0x60,2,0x7f,0x7f,0],[0x60,0,0]],arity=new Map();
 const signature=f=>{let n=f.params.length,p=f.localTypes.slice(0,n).map(wt),r=wt(f.retType),k=p.join(',')+'>'+r;if(!arity.has(k)){arity.set(k,types.length);types.push([0x60,...u(n),...p,1,r])}return arity.get(k)};
 const fnTypes=ast.functions.map(signature);
 const floatOutType=floatOut?types.push([0x60,1,0x7c,0])-1:0;
 const bigTypes=ast.hasBig?[types.push([0x60,1,0x7f,1,0x7f])-1,types.push([0x60,3,0x7f,0x7f,0x7f,1,0x7f])-1,0]:[];
 const bigPutType=bigArrays?types.push([0x60,4,0x7f,0x7f,0x7f,0x7f,0])-1:0;
 const direct=f=>options.autoFuel&&!options.noDirect&&!f.called;
 const small=new Map();
 // Total functions made up solely of short conditional returns. Reads
 // must be provably in range even on an unselected branch.
 if(!ast.original&&options.autoFuel&&!options.noInline)for(const f of ast.functions){
  if(f.hasFloat||f.params.length>3||f.body.length>3||f.body.at(-1).k!=='ret')continue;
  let nodes=0;
  function total(x){
   if(++nodes>18)return false;
   if(x.k==='v'||x.k==='n')return true;
   if(x.k==='un')return total(x.x);
   if(x.k==='call')return (intrinsic.has(x.name)||i32Scalar.has(x.name))&&x.a.every(total);
   if(x.k==='arr'&&!options.noRangeProof&&!options.noArrayOpt){
    const plus=x.i.k==='bin'&&x.i.op==='+'&&x.i.a.k==='n';
    const off=plus?x.i.a.v:0,term=plus?x.i.b:x.i;
    return term.k==='call'&&term.name==='band'&&term.a[1].k==='n'&&
     off+term.a[1].v<x.size&&total(term)
   }
   return x.k==='bin'&&!['/','%'].includes(x.op)&&total(x.a)&&total(x.b)
  }
  if(f.body.slice(0,-1).every(q=>q.k==='if'&&!q.e.length&&q.b.length===1&&q.b[0].k==='ret'&&total(q.x)&&total(q.b[0].x))&&total(f.body.at(-1).x))small.set(f.name,f.body)
 }
 const fuelIndex=start+1+ast.functions.length;
 const hasF32=ast.arrays.some(a=>a.ty==='f32')||ast.functions.some(f=>f.localTypes.includes('f32')||f.retType==='f32')||ast.run.localTypes.includes('f32');
 const fuelMode=options.fuelMode||(options.autoFuel||hasF32?'inline':'call');
 const tickOps=[0x23,0,0x41,1,0x6b,0x24,0,0x23,0,0x41,0,0x48,0x04,0x40,0x00,0x0b];
 const records=[];
 function fn(f,isRun){
  const points=[];
  function mark(t){if(t)points.push([code.length,t.line,t.column])}
  const options=f.hasFloat||ast.original?{...genOptions,noPureGroup:true,noAffineGroup:true,noLocalFuel:true,noRangeProof:true,noArrayOpt:true,noMemFusion:true,noStoreForward:true,noUnroll:true}:genOptions;
  const code=[],temp=f.locals.size+f.loops,emit=(...x)=>code.push(...x),icon=n=>emit(0x41,...signed(n)),get=n=>emit(0x20,...u(n)),set=n=>emit(0x21,...u(n)),call=n=>{if(localMeter){flush();emit(0x10,...u(n));emit(0x23,0);set(meter)}else emit(0x10,...u(n))};
  let fastMeter=false;const meter=temp+7;let localMeter=hasF32&&!options.project&&!options.noCachedFuel;let prepaidLocal=false;
  function flush(){if(fastMeter||localMeter){get(meter);emit(0x24,0)}}
  function trap(){flush();emit(0x00)}
  function finish(){flush();if(options.profile){icon(0);call(trace)}emit(0x0f)}
  function tick(n=1){if(localMeter&&prepaidLocal){get(meter);icon(n);emit(0x6b);set(meter);return}if(localMeter){get(meter);icon(n);emit(0x6b,0x22,...u(meter));icon(0);emit(0x48,0x04,0x40);trap();emit(0x0b);return}if(fastMeter){get(meter);icon(n);emit(0x6b);set(meter);return}if(n===1){if(fuelMode==='call')call(fuelIndex);else emit(...tickOps)}else {emit(0x23,0);icon(n);emit(0x6b,0x24,0,0x23,0);icon(0);emit(0x48,0x04,0x40,0x00,0x0b)}}
  let vectorUsed=false,floatScratchUsed=false;
  // Only pure, non-trapping expressions are allowed in a precharged group.
  // No array accesses, memory operations, division or user-call side effects.
  function leaf(x){return x.k==='n'||x.k==='v'}
  function rewrite(x,bind=null,allowCalls=true){
   if(x.k==='n')return {x,cost:0};
   if(x.k==='v')return {x:bind?bind[x.idx]:x,cost:0};
   if(x.k==='un'){let q=rewrite(x.x,bind,allowCalls);return q?{x:{...x,x:q.x},cost:q.cost}:null}
   if(x.k==='bin'&&!['/','%','&&','||'].includes(x.op)){let a=rewrite(x.a,bind,allowCalls),b=rewrite(x.b,bind,allowCalls);return a&&b?{x:{...x,a:a.x,b:b.x},cost:a.cost+b.cost}:null}
   if(x.k==='call'&&(intrinsic.has(x.name)||i32Scalar.has(x.name))){let a=x.a.map(q=>rewrite(q,bind,allowCalls));return a.every(Boolean)?{x:{...x,a:a.map(q=>q.x)},cost:a.reduce((n,q)=>n+q.cost,0)}:null}
   if(!options.profile&&x.k==='call'&&allowCalls&&x.a.every(leaf)){
    let target=ast.functions.find(q=>q.name===x.name);
    if(!target||target.hasFloat||target.body.length!==1||target.body[0].k!=='ret')return null;
    let a=x.a.map(q=>rewrite(q,bind,allowCalls));if(!a.every(Boolean))return null;
    let q=rewrite(target.body[0].x,a.map(q=>q.x),false);return q?{x:q.x,cost:q.cost+2}:null
   }
   return null
  }

  // The caller has already checked n>0 and charged all original steps.
  // Fold independent increments and sums over them using wrapping i32.
  // A dependent sum must read the old value of its induction variable,
  // so emit sums first. Anything else keeps the original loop.
  function foldSeries(list,group,n){
   if(options.noSeries||!list.length||list.length>12)return false;
   const updates=new Map();
   for(let j=0;j<list.length;j++){
    const {idx}=list[j],{x}=group[j];
    if(updates.has(idx)||x.k!=='bin'||!['+','-'].includes(x.op)||
       x.a.k!=='v'||x.a.idx!==idx||!leaf(x.b))return false;
    updates.set(idx,{idx,j,delta:x.b,op:x.op})
   }
   const step=q=>q.delta.k==='v'?updates.get(q.delta.idx):null;
   for(const q of updates.values()){
    const inc=step(q);
    if(inc&&(inc===q||step(inc)))return false
   }
   for(const dependent of [true,false])for(const q of updates.values()){
    const inc=step(q);
    if(!!inc!==dependent)continue;
    get(q.idx);get(n);e(q.delta);emit(0x6c);
    if(inc){
     // n*(n-1)/2, or n*(n+1)/2 if the increment came first.
     // Widen the product before dividing, even for custom host budgets.
     get(n);emit(0xad);get(n);icon(1);emit(inc.j<q.j?0x6a:0x6b,0xad,0x7e,0x42,1,0x88,0xa7);
     e(inc.delta);emit(0x6c,ops[inc.op])
    }
    emit(ops[q.op]);set(q.idx)
   }
   return true
  }

  function affineGroup(list,group){
   const aliases=new Map();
   const con=v=>({base:null,m:0,c:v|0});
   const add=(a,b,sign=1)=>{if(!a||!b||a.base!==null&&b.base!==null&&a.base!==b.base)return null;return {base:a.base??b.base,m:(a.m+sign*b.m)|0,c:(a.c+sign*b.c)|0}};
   const scale=(a,b)=>a?{base:a.base,m:Math.imul(a.m,b),c:Math.imul(a.c,b)}:null;
   function aff(x){if(x.k==='n')return con(x.v);if(x.k==='v')return aliases.get(x.idx)||{base:x.idx,m:1,c:0};
    if(x.k==='bin'){let a=aff(x.a),b=aff(x.b);if(!a||!b)return null;
     if(x.op==='+')return add(a,b);if(x.op==='-')return add(a,b,-1);
     if(x.op==='*'){if(a.base===null)return scale(b,a.c);if(b.base===null)return scale(a,b.c)}
    }return null
   }
   const num=v=>({k:'n',v:v|0}),v=idx=>({k:'v',idx}),bin=(op,a,b)=>({k:'bin',op,a,b});
   function make(a){if(a.base===null||a.m===0)return num(a.c);let x=a.m===1?v(a.base):bin('*',v(a.base),num(a.m));return a.c===0?x:bin('+',x,num(a.c))}
   return group.map((g,i)=>{const q=list[i],a=aff(g.x),isComplex=g.x.k==='bin';
    // Substitute only within arithmetic chains; retain simple variable copies.
    const x=isComplex&&a?make(a):g.x;
    // Old base values change when the assigned local is overwritten.
    for(const [k,z] of aliases)if(k===q.idx||z.base===q.idx)aliases.delete(k);
    if(a&&a.base!==q.idx)aliases.set(q.idx,a);
    return {...g,x}
   })
  }

  const ranges=new Map();
  function range(x,m=ranges){
   if(isFloat(x.ty))return null;if(x.k==='n')return [x.v|0,x.v|0];
   if(x.k==='v')return m.get(x.idx)||null;
   if(x.k==='un'&&x.op==='!')return [0,1];
   if(x.k==='call'&&intrinsic.has(x.name)){
    let a=range(x.a[0],m),b=range(x.a[1],m);
    if(x.name==='band'){
     if(a&&a[0]===a[1]&&a[0]>=0)return [0,a[0]];
     if(b&&b[0]===b[1]&&b[0]>=0)return [0,b[0]];
    }
    if(x.name==='ushr'){
     if(b&&b[0]===b[1]){const n=b[0]&31;if(n>0)return a&&a[0]>=0?[a[0]>>>n,a[1]>>>n]:[0,0xffffffff>>>n];}
     if(a&&a[0]>=0)return [0,a[1]];
    }
   }
   if(x.k==='call'&&i32Scalar.has(x.name)){
    if(x.name==='abs_i32'){
     const a=range(x.a[0],m);if(!a)return null;
     if(a[0]>=0)return a;
     if(a[1]<0&&a[0]>-2147483648)return [-a[1],-a[0]];
     return null
    }
    if(x.name==='clamp_i32'){
     const a=range(x.a[0],m),lo=range(x.a[1],m),hi=range(x.a[2],m);if(!a||!lo||!hi||lo[1]>hi[0])return null;
     // max(lo, min(hi, x)) is monotone in each argument while every lo <= every hi.
     const at=(v,l,h)=>Math.max(l,Math.min(h,v));
     return [at(a[0],lo[0],hi[0]),at(a[1],lo[1],hi[1])]
    }
    const a=range(x.a[0],m),b=range(x.a[1],m);if(!a||!b)return null;
    return x.name==='min_i32'?[Math.min(a[0],b[0]),Math.min(a[1],b[1])]:[Math.max(a[0],b[0]),Math.max(a[1],b[1])]
   }
   if(x.k==='bin'){
    if(['==','!=','<','>','<=','>=','&&','||'].includes(x.op))return [0,1];
    const a=range(x.a,m),b=range(x.b,m);if(!a||!b)return null;let v;
    if(x.op==='+')v=[a[0]+b[0],a[1]+b[1]];
    else if(x.op==='-')v=[a[0]-b[1],a[1]-b[0]];
    else if(x.op==='*'){let z=[a[0]*b[0],a[0]*b[1],a[1]*b[0],a[1]*b[1]];v=[Math.min(...z),Math.max(...z)]}
    if(v&&v[0]>=-2147483648&&v[1]<=2147483647)return v
   }
   return null
  }
  function inBounds(x,size,m=ranges){if(options.noRangeProof)return false;const q=range(x,m);return !!q&&q[0]>=0&&q[1]<size}
  function remember(q,x=q.x){const v=range(x);if(v)ranges.set(q.idx,v);else ranges.delete(q.idx)}
  function safeExpr(x,m){
   if(x.k==='n'||x.k==='v')return true;
   if(x.k==='un')return safeExpr(x.x,m);
   if(x.k==='bin')return !['/','%'].includes(x.op)&&safeExpr(x.a,m)&&safeExpr(x.b,m);
   if(x.k==='arr')return safeExpr(x.i,m)&&inBounds(x.i,x.size,m);
   if(x.k==='call')return (intrinsic.has(x.name)||i32Scalar.has(x.name))&&x.a.every(q=>safeExpr(q,m));
   if(x.k==='memop')return !reductions.has(x.name)&&!['zero','clear','copy'].includes(x.name)&&x.a.every(q=>safeExpr(q,m))&&inBounds(x.a[0],Math.floor(x.size/2),m);
   return false
  }
  function safeStraight(list,initial=new Map()){
   const m=new Map(initial);for(const q of list){
    if(q.k==='let'||q.k==='set'){if(!safeExpr(q.x,m))return false;let v=range(q.x,m);if(v)m.set(q.idx,v);else m.delete(q.idx)}
    else if(q.k==='astore'){if(!safeExpr(q.i,m)||!inBounds(q.i,q.size,m)||!safeExpr(q.x,m))return false}
    else if(q.k==='drop'){if(!safeExpr(q.x,m))return false}
    else return false
   }return true
  }
  // For a unit-stride loop, intersect the legal initial indices of its
  // accesses. Failure goes through the original loop, preserving partial
  // writes, fuel, and the first trapping instruction.
  function streamPlan(s,seed){
   if(options.noStream||options.noRangeProof||options.noLoopRange||options.noArrayOpt||
      s.x.k!=='n'||s.x.v<4||s.x.v>50000||s.b.length<2||s.b.length>16)return null;
   const last=s.b.at(-1),step=last.x,id=last.idx,len=s.x.v;
   if(last.k!=='set'||step.k!=='bin'||step.op!=='+'||step.a.k!=='v'||
      step.a.idx!==id||step.b.k!=='n'||step.b.v!==1)return null;
   // The final increment must be the only assignment to the induction variable.
   // A conditional store need not execute, so a failed guard retains the old loop.
   function stable(q){
    if(q.k==='if'&&!options.noBranchProof)return q.b.every(stable)&&q.e.every(stable);
    return q.k==='astore'||q.k==='set'&&q.idx!==id
   }
   if(!s.b.slice(0,-1).every(stable))return null;
   function delta(x){
    if(x.k==='v'&&x.idx===id)return 0;
    if(x.k==='bin'&&x.a.k==='v'&&x.a.idx===id&&x.b.k==='n'){
     if(x.op==='+')return x.b.v;
     if(x.op==='-')return -x.b.v
    }
    return null
   }
   const offsets=new Map();
   let lo=0,hi=2147483647-len,bias=0;
   function scan(x){
    if(x.k==='if'){scan(x.x);x.b.forEach(scan);x.e.forEach(scan);return}
    if(x.k==='arr'||x.k==='astore'){
     const d=delta(x.i);
     if(d!==null&&Math.abs(d)<=5000000){
      lo=Math.max(lo,-d);hi=Math.min(hi,x.size-len-d);
      const off=x.base+4*d;offsets.set(x,off);bias=Math.min(bias,off)
     }
     scan(x.i)
    }
    if(x.k==='bin'){scan(x.a);scan(x.b)}
    if(x.k==='un'||x.k==='set'||x.k==='astore')scan(x.x);
    if(x.k==='call'||x.k==='memop')x.a.forEach(scan)
   }
   s.b.forEach(scan);
   if(lo>hi||!offsets.size)return null;
   const known=seed.get(id),guard=!known||known[0]<lo||known[1]>hi+len-1;
   if(guard)seed.set(id,[lo,hi+len-1]);
   return {id,len,lo,hi,bias,guard,offsets}
  }
  // Only one output store per iteration. Reading the same array at a
  // different offset could observe a previous lane's write, so stay scalar.
  function vectorStore(s,plan,n){
   if(!plan||options.noSIMD||!simdAvailable||s.b.length!==2)return false;
   const {id,len,bias,offsets}=plan,out=s.b[0];
   if(out.k!=='astore'||out.op||!offsets.has(out)||len%4)return false;
   const op={'+':174,'-':177,'*':181};
   let nodes=0;
   function supported(x){
    if(++nodes>48)return false;
    if(x.k==='n'||x.k==='v')return x.idx!==id;
    if(x.k==='arr')return offsets.has(x)&&(x.name!==out.name||offsets.get(x)===offsets.get(out));
    return x.k==='bin'&&Object.hasOwn(op,x.op)&&supported(x.a)&&supported(x.b)
   }
   if(!supported(out.x))return false;
   const width=!options.noUnroll&&len%16===0&&nodes<=20?16:4;
   const simd=k=>emit(0xfd,...u(k)),ptr=temp+1;
   function expr(x,shift){
    if(x.k==='bin'){expr(x.a,shift);expr(x.b,shift);simd(op[x.op])}
    else if(x.k==='arr'){get(ptr);simd(0);emit(2,...u(offsets.get(x)-bias+shift))}
    else{e(x);simd(17)}
   }
   get(id);icon(2);emit(0x74);if(bias){icon(bias);emit(0x6a)}set(ptr);
   emit(0x03,0x40);
   for(let j=0;j<width*4;j+=16){
    get(ptr);expr(out.x,j);simd(11);emit(2,...u(offsets.get(out)-bias+j))
   }
   get(ptr);icon(width*4);emit(0x6a);set(ptr);
   get(n);icon(width);emit(0x6b,0x22,...u(n),0x0d,0,0x0b);
   get(id);icon(len);emit(0x6a);set(id);
   return true
  }
  // For a dynamic ~count{a[i]=constant_or_invariant;i++} prove the
  // complete write interval at run time. Fall back to the original loop
  // when a bounds or fuel failure could expose a partial write.
  function dynamicFill(s){
   if(s.x.k==='n'||s.b.length!==2||options.noFill||options.noSIMD||!simdAvailable||
      options.noRangeProof||options.noArrayOpt||options.noLoopRange)return null;
   const [out,step]=s.b;
   if(out.k!=='astore'||out.op||out.i.k!=='v'||!leaf(out.x)||out.x.idx===out.i.idx||
      step.k!=='set'||step.idx!==out.i.idx||step.x.k!=='bin'||step.x.op!=='+'||
      step.x.a.k!=='v'||step.x.a.idx!==step.idx||step.x.b.k!=='n'||step.x.b.v!==1)return null;
   return out
  }
  function emitFill(out,n){
   const id=out.i.idx,ptr=temp+1;
   emit(0x23,0);get(n);icon(3);emit(0x6c,0x6b,0x24,0);
   get(id);icon(2);emit(0x74);set(ptr);
   get(id);get(n);emit(0x6a);set(id);
   for(const width of [4,1]){
    get(n);icon(width);emit(0x4f,0x04,0x40,0x03,0x40);
    get(ptr);e(out.x);
    if(width===4)emit(0xfd,17,0xfd,11,2,...u(out.base));
    else emit(0x36,2,...u(out.base));
    get(ptr);icon(4*width);emit(0x6a);set(ptr);
    get(n);icon(width);emit(0x6b,0x22,...u(n));icon(width);emit(0x4f,0x0d,0,0x0b,0x0b)
   }
  }
  function addr(x){
   if(x.element==='f32'){
    if(x.i.k==='n'&&x.i.v>=0&&x.i.v<x.size){icon(0);return x.base+x.i.v*4}
    // Only local, exact integer proofs; evaluate the index once, preserving side effects.
    const q=x.i, valid=v=>v?.k==='n'&&v.v>=0&&v.v<x.size;
    const proven=q.k==='call'&&(q.name==='band'&&(valid(q.a[0])||valid(q.a[1]))||
     q.name==='clamp_i32'&&valid(q.a[1])&&valid(q.a[2])&&q.a[1].v<=q.a[2].v);
    if(proven){e(q);icon(2);emit(0x74);return x.base}
    e(x.i);emit(0x22,...u(temp));icon(x.size);emit(0x4f,0x04,0x40);trap();emit(0x0b);get(temp);icon(2);emit(0x74);return x.base}
   if(x.element==='f64'){e(x.i);emit(0x22,...u(temp));icon(x.size);emit(0x4f,0x04,0x40);trap();emit(0x0b);get(temp);icon(3);emit(0x74);return x.base}
   if(!options.noArrayOpt&&x.i.k==='n'){const i=x.i.v;if(i<0||i>=x.size){trap();icon(0);return 0}icon(0);return x.base+i*4}
   if(!options.noArrayOpt&&inBounds(x.i,x.size)){e(x.i);icon(2);emit(0x74);return x.base}
   e(x.i);if(options.noArrayOpt){set(temp);get(temp);icon(x.size);emit(0x49,0x45,0x04,0x40);trap();emit(0x0b);get(temp);icon(4);emit(0x6c);icon(x.base);emit(0x6a);return 0}
   emit(0x22,...u(temp));icon(x.size);emit(0x4f,0x04,0x40);trap();emit(0x0b);get(temp);icon(2);emit(0x74);return x.base
  }
  // Keep the address and the old cell on the stack: the right-hand side may reuse every scratch local.
  function store(s){
   if(s.element==='big'){
    icon(s.base);icon(s.size);icon(s.base);icon(s.size);e(s.i);call(bigImport+5);
    if(s.op){
     emit(0x22,...u(temp+6));
     icon(bigOps[s.op]);icon(s.base);icon(s.size);get(temp+6);call(bigImport+3);
     e(s.x);call(bigImport+1);
    }else e(s.x);
    call(bigImport+4);return
   }
   const off=addr(s);
   if(s.element==='f32'){
    if(s.op){emit(0x22,...u(temp));get(temp);emit(0x2a,2,...u(off));e(s.x);emit(f32Ops[s.op])}else e(s.x);
    emit(0x38,2,...u(off));return
   }
   if(s.element==='f64'){
    if(s.op){emit(0x22,...u(temp));get(temp);emit(0x2b,3,...u(off));e(s.x);emit(floatOps[s.op])}
    else e(s.x);
    emit(0x39,3,...u(off));return
   }
   if(s.op){emit(0x22,...u(temp+6));emit(0x28,2,...u(off));set(temp+3);get(temp+6);get(temp+3);e(s.x);emit(ops[s.op])}
   else e(s.x);
   emit(0x36,2,...u(off))
  }
  // Sum or dot over an i32 slice. All arguments are evaluated before entering
  // here. Validate both arrays with unsigned subtraction before any load.
  function reduceI32(x,ptr,count,acc,second=ptr){
   // Packed dot operands address signed halfwords, including odd offsets.
   const half=x.name==='dot_i16',stride=half?2:4,lanes=half?8:4,scale=half?2:1;
   const size=scale*(x.other?Math.min(x.size,x.other.size):x.size);
   function check(start,limit){
    get(start);icon(limit);emit(0x4b,0x04,0x40);trap();emit(0x0b);
    get(count);icon(limit);get(start);emit(0x6b,0x4b,0x04,0x40);trap();emit(0x0b)
   }
   if(second===ptr)check(ptr,size);
   else{check(ptr,x.size*scale);check(second,x.other.size*scale)}
   // One fuel unit per item, including the tail, on both execution paths.
   emit(0x23,0);get(count);emit(0x6b,0x24,0,0x23,0);icon(0);emit(0x48,0x04,0x40);trap();emit(0x0b);
   get(ptr);icon(half?1:2);emit(0x74);set(ptr);
   if(second!==ptr){get(second);icon(half?1:2);emit(0x74);set(second)}
   const simd=op=>emit(0xfd,...u(op)),vecLocal=temp+8;
   function advance(n){
    get(ptr);icon(n*stride);emit(0x6a);set(ptr);
    if(second!==ptr){get(second);icon(n*stride);emit(0x6a);set(second)}
    get(count);icon(n);emit(0x6b);set(count)
   }
   function load(base,vector,start=ptr){
    get(start);if(vector)simd(0);else emit(half?0x2e:0x28);
    emit(half?1:2,...u(base))
   }
   if(simdAvailable&&!options.noSIMD){
    vectorUsed=true;
    icon(0);simd(17);set(vecLocal); // i32x4.splat
    // Use independent pairs of loads before reducing into the accumulator.
    // The small vector loop and scalar tail never read past the slice.
    function chunks(width){
     emit(0x02,0x40,0x03,0x40);get(count);icon(width);emit(0x49,0x0d,1);
     get(vecLocal);
     for(let j=0;j<width;j+=lanes){
      load(x.base+j*stride,true);
      if(x.other){load(x.other.base+j*stride,true,second);simd(half?186:181)} // dot_i16x8_s or i32x4.mul
      // Balanced pairwise reduction over a power-of-two number of vectors.
      for(let pair=j/lanes;pair&1;pair>>=1)simd(174)
     }
     simd(174);set(vecLocal); // i32x4.add
     advance(width);emit(0x0c,0,0x0b,0x0b)
    }
    if(!options.noUnroll&&size>=lanes*8)chunks(lanes*8);
    chunks(lanes);
    for(let lane=0;lane<4;lane++){
     get(vecLocal);simd(27);emit(lane);if(lane)emit(0x6a)
    }
   }else icon(0);
   set(acc);
   emit(0x02,0x40,0x03,0x40);get(count);emit(0x45,0x0d,1);
   get(acc);load(x.base,false);
   if(x.other){load(x.other.base,false,second);emit(0x6c)}
   emit(0x6a);set(acc);advance(1);emit(0x0c,0,0x0b,0x0b);get(acc)
  }
  function memop(x,readAfter=false){
   // Evaluate arguments exactly once before storing them in scratch locals.
   x.a.forEach(e);for(let j=x.a.length-1;j>=0;j--)set(temp+1+j);
   const ix=temp+1,shift=temp+2,mask=temp+3,val=temp+4;
   if(reductions.has(x.name))return x.a.length===3?reduceI32(x,ix,mask,val,shift):reduceI32(x,ix,shift,val);
   if(x.name==='prefix_i32'){
    get(ix);icon(x.size);emit(0x4b,0x04,0x40);trap();emit(0x0b);
    get(shift);icon(x.size);get(ix);emit(0x6b,0x4b,0x04,0x40);trap();emit(0x0b);
    emit(0x23,0);get(shift);emit(0x6b,0x24,0,0x23,0);icon(0);emit(0x48,0x04,0x40,0x00,0x0b);
    get(ix);icon(2);emit(0x74);set(ix);icon(0);set(val);
    if(simdAvailable){vectorUsed=true;const v=temp+8;
     get(shift);icon(4);emit(0x4f,0x04,0x40,0x03,0x40);
     get(ix);emit(0xfd,0,2,...u(x.base));set(v);
     get(v);icon(0);emit(0xfd,17,0xfd,13,16,17,18,19,0,1,2,3,4,5,6,7,8,9,10,11);get(v);emit(0xfd,...u(174));set(v);
     get(v);icon(0);emit(0xfd,17,0xfd,13,16,17,18,19,20,21,22,23,0,1,2,3,4,5,6,7);get(v);emit(0xfd,...u(174));get(val);emit(0xfd,17,0xfd,...u(174));set(v);
     get(ix);get(v);emit(0xfd,11,2,...u(x.base));get(v);emit(0xfd,27,3);set(val);
     get(ix);icon(16);emit(0x6a);set(ix);get(shift);icon(4);emit(0x6b,0x22,...u(shift));icon(4);emit(0x4f,0x0d,0,0x0b,0x0b);
    }
    get(shift);icon(0);emit(0x4b,0x04,0x40,0x03,0x40);
    get(ix);get(val);get(ix);emit(0x28,2,...u(x.base));emit(0x6a,0x22,...u(val),0x36,2,...u(x.base));
    get(ix);icon(4);emit(0x6a);set(ix);get(shift);icon(1);emit(0x6b,0x22,...u(shift),0x0d,0,0x0b,0x0b);
    get(val);return
   }
   if(x.name==='clear'||x.name==='copy'){
    // Checked, atomic, metered range clear / overlapping move within one array.
    const count=x.name==='clear'?shift:mask;
    get(ix);icon(x.size);emit(0x4b,0x04,0x40);trap();emit(0x0b);
    get(count);icon(x.size);get(ix);emit(0x6b,0x4b,0x04,0x40);trap();emit(0x0b);
    if(x.name==='copy'){
     get(shift);icon(x.size);emit(0x4b,0x04,0x40);trap();emit(0x0b);
     get(count);icon(x.size);get(shift);emit(0x6b,0x4b,0x04,0x40);trap();emit(0x0b);
    }
    emit(0x23,0);get(count);emit(0x6b,0x24,0,0x23,0);icon(0);emit(0x48,0x04,0x40,0x00,0x0b);
    get(ix);icon(2);emit(0x74);icon(x.base);emit(0x6a);
    if(x.name==='clear')icon(0);else{get(shift);icon(2);emit(0x74);icon(x.base);emit(0x6a)}
    get(count);icon(2);emit(0x74);emit(0xfc,x.name==='clear'?0x0b:0x0a,0);if(x.name==='copy')emit(0);icon(1);return
   }
   if(x.name==='zero'||!inBounds(x.a[0],Math.floor(x.size/2))){get(ix);icon(x.name==='zero'?x.size:Math.floor(x.size/2));emit(x.name==='zero'?0x4b:0x4f,0x04,0x40);trap();emit(0x0b);}
   if(x.name==='zero'){
    // Atomic bounded clear: charged by cell count, preserving a finite fuel budget.
    emit(0x23,0);get(ix);emit(0x6b,0x24,0,0x23,0);icon(0);emit(0x48,0x04,0x40,0x00,0x0b);
    icon(x.base);icon(0);get(ix);icon(2);emit(0x74,0xfc,0x0b,0);icon(1);return
   }
   // Checked 64-bit word in two consecutive i32 array cells, native WASM i64.
   get(ix);icon(3);emit(0x74);emit(0x29,2,...u(x.base));emit(0x21,...u(temp+5));
   get(temp+5);get(shift);emit(0xad,0x88,0xa7);get(mask);emit(0x71);
   if(x.name==='wread')return;
   set(temp+6);
   get(ix);icon(3);emit(0x74);
   get(temp+5);get(mask);emit(0xad);get(shift);emit(0xad,0x86);emit(0x42,0x7f,0x85,0x83);
   get(val);get(mask);emit(0x71,0xad);get(shift);emit(0xad,0x86,0x84);
   if(readAfter&&!options.noStoreForward)emit(0x22,...u(temp+5));
   emit(0x37,2,...u(x.base));get(temp+6);
   if(readAfter){
    // In fixed, non-shared WASM memory there cannot be an intervening write.
    // Forward the exact stored i64 to the immediately following proven-equal
    // read. Shifting the actual 64-bit value also preserves edge truncation.
    if(options.noStoreForward){get(ix);icon(3);emit(0x74,0x29,2,...u(x.base))}else get(temp+5);
    get(shift);emit(0xad,0x88,0xa7);get(mask);emit(0x71)
   }
  }
  // Arguments are already evaluated once in source order. Bind them in
  // scratch locals, then charge the precise cost of the chosen path.
  function smallReturn(body,argc){
   for(let j=argc-1;j>=0;j--)set(temp+1+j);
   function scalar(x){
    if(x.k==='v')return get(temp+1+x.idx);
    if(x.k==='call'){x.a.forEach(scalar);if(intrinsic.has(x.name))emit(intrinsic.get(x.name));else i32op(x);return}
    if(x.k==='arr'){scalar(x.i);icon(2);emit(0x74,0x28,2,...u(x.base));return}
    if(x.k==='n')return icon(x.v);
    if(x.k==='un'){
     if(x.op==='!'){scalar(x.x);emit(0x45)}
     else{icon(0);scalar(x.x);emit(0x6b)}
     return
    }
    if(x.op==='&&'||x.op==='||'){
     // Both subtrees are total, so eager evaluation is equivalent here.
     scalar(x.a);emit(0x45,0x45);scalar(x.b);emit(0x45,0x45,x.op==='&&'?0x71:0x72)
    }else{scalar(x.a);scalar(x.b);emit(ops[x.op])}
   }
   function branch(j){
    const q=body[j];
    if(q.k==='ret'){tick(j+2);scalar(q.x);return}
    if(j===body.length-2){
     tick(j+3);
     scalar(q.b[0].x);scalar(body[j+1].x);scalar(q.x);emit(0x1b)
    }else{
     scalar(q.x);emit(0x04,0x7f);tick(j+3);scalar(q.b[0].x);
     emit(0x05);branch(j+1);emit(0x0b)
    }
   }
   branch(0)
  }
  // Arguments are already on the stack. abs/min/max/clamp never trap.
  // smallReturn keeps up to three arguments in temp+1..temp+3, and temp+7 is the fuel counter.
  function i32op(x){
   if(x.name==='abs_i32'){
    set(temp+6);
    get(temp+6);get(temp+6);icon(31);emit(0x75,0x73);
    get(temp+6);icon(31);emit(0x75,0x6b);return
   }
   if(x.name==='clamp_i32'){
    set(temp+6);set(temp+4);set(temp);
    get(temp);get(temp+6);get(temp);get(temp+6);emit(0x48,0x1b);set(temp);
    get(temp);get(temp+4);get(temp);get(temp+4);emit(0x4a,0x1b);return
   }
   set(temp+6);set(temp);
   get(temp);get(temp+6);get(temp);get(temp+6);
   emit(x.name==='min_i32'?0x48:0x4a,0x1b)
  }
  function mask4(x){
   if(!simdAvailable)throw new TrashError(x.t,'mask4_f32 requires SIMD');
   vectorUsed=true;const vec=temp+8,stride=x.a[1].v;
   e(x.a[0]);emit(0x22,...u(temp));icon(stride-3);emit(0x4f,0x04,0x40);trap();emit(0x0b);
   for(let ax=0;ax<3;ax++){get(temp);icon(2);emit(0x74,0xfd,0,2,...u(x.base+ax*stride*4));e(x.a[3+ax]);emit(0xfd,19,0xfd,...u(229));emit(0x22,...u(vec));get(vec);emit(0xfd,...u(230));if(ax)emit(0xfd,...u(228));}
   set(vec);icon(0);get(vec);emit(0xfd,11,2,...u(x.base+4*x.a[2].v));
   function splat(v){const a=new Uint8Array(4);new DataView(a.buffer).setFloat32(0,v,true);emit(0x43,...a,0xfd,19)}
   get(vec);splat(16);emit(0xfd,70);get(vec);splat(0.000001);emit(0xfd,67,0xfd,80,0xfd,77,0xfd,...u(164))
  }
  function mathCall(name){vectorUsed=true;floatScratchUsed=true;const a=temp+9,b=a+1,c=a+2,d=a+3;
   if(name==='clamp_f32'){
    set(c);set(b);set(a);get(b);get(c);get(a);get(a);get(c);emit(0x5e,0x1b);get(a);get(b);emit(0x5d,0x1b);
   }else{
    set(d);set(c);set(b);set(a);get(a);get(a);emit(0x94);get(b);get(b);emit(0x94,0x92);get(c);get(c);emit(0x94,0x92);get(d);emit(0x92,0x91)
   }
  }
  function e(x){switch(x.k){
   case'memop':{if(x.name==='mask4_f32'){mask4(x);break}const cached=localMeter;if(cached){flush();localMeter=false}memop(x);if(cached){localMeter=true;emit(0x23,0);set(meter)}break;}case'n':icon(x.v);break;case'big':icon(intern(x.v));call(bigImport);break;case'float':{let a=new Uint8Array(x.single?4:8);if(x.single)new DataView(a.buffer).setFloat32(0,x.v,true);else new DataView(a.buffer).setFloat64(0,x.v,true);emit(x.single?0x43:0x44,...a);break}case'v':get(x.idx);break;
   case'str':icon(intern(x.v));break;
   case'arr':{if(x.element==='big'){icon(x.base);icon(x.size);e(x.i);call(bigImport+3);break}const off=addr(x);if(x.element==='f64')emit(0x2b,3,...u(off));else if(x.element==='f32')emit(0x2a,2,...u(off));else emit(0x28,2,...u(off));break}
   case'call':x.a.forEach(e);if(intrinsic.has(x.name))emit(intrinsic.get(x.name));else if(i32Scalar.has(x.name))i32op(x);else if(typedIntrinsic.has(x.name)){if(localMeter&&['trunc_i32','trunc_i32_f32'].includes(x.name))flush();if(x.name==='clamp_f32'||x.name==='norm3_f32')mathCall(x.name);else emit(...typedIntrinsic.get(x.name)[2])}else if(small.has(x.name))smallReturn(small.get(x.name),x.a.length);else call(fnIdx.get(x.name));break;
   case'un':if(x.op==='!'){e(x.x);emit(0x45)}else if(x.ty==='big'){icon(0);e(x.x);icon(0);call(bigImport+1)}else if(isFloat(x.ty)){e(x.x);emit(x.ty==='f32'?0x8c:0x9a)}else{icon(0);e(x.x);emit(0x6b)}break;
   case'bin':if(x.a.ty==='big'){icon(bigOps[x.op]);e(x.a);e(x.b);call(bigImport+1)}else if(isFloat(x.a.ty)){e(x.a);e(x.b);emit((x.a.ty==='f32'?f32Ops:floatOps)[x.op])}else if(!options.noMemFusion&&x.op!=='&&'&&x.op!=='||'&&x.a.k==='memop'&&x.b.k==='memop'&&x.a.name==='wwrite'&&x.b.name==='wread'&&x.a.array===x.b.array&&x.a.a.slice(0,3).every((v,i)=>['n','v'].includes(v.k)&&v.k===x.b.a[i].k&&(v.k==='n'?v.v===x.b.a[i].v:v.idx===x.b.a[i].idx))){
    memop(x.a,true);emit(ops[x.op])
   }else if(x.op==='&&'){e(x.a);emit(0x04,0x7f);e(x.b);emit(0x45,0x45,0x05);icon(0);emit(0x0b)}
    else if(x.op==='||'){e(x.a);emit(0x04,0x7f);icon(1);emit(0x05);e(x.b);emit(0x45,0x45,0x0b)}
    else if((x.op==='/'||x.op==='%')&&x.b.k==='n'&&pow2(x.b.v)&&range(x.a)?.[0]>=0){
     e(x.a);if(x.op==='/'){icon(31-Math.clz32(x.b.v));emit(0x75)}else{icon(x.b.v-1);emit(0x71)}
    }else{e(x.a);e(x.b);if(localMeter&&['/','%'].includes(x.op))flush();emit(ops[x.op])}break;
   default:throw Error('internal expression')
  }}
  // Scalar while with no observable partial effects. Charge one condition
  // check up front, then the body and following test as a single unit.
  // A remainder is total when its divisor is guarded and not yet modified.
  function localWhile(s){
   if(!options.autoFuel||options.noLocalFuel||fastMeter||!s.b.length||s.b.length>16)return false;
   const guard=s.x.k==='v'?s.x:s.x.k==='bin'&&s.x.op==='!='&&s.x.b.k==='n'&&s.x.b.v===0?s.x.a:null;
   if(guard?.k!=='v')return false;
   let guarded=true;
   function safe(x){
    if(leaf(x))return true;
    if(x.k==='un')return safe(x.x);
    if(x.k==='call')return (intrinsic.has(x.name)||i32Scalar.has(x.name))&&x.a.every(safe);
    if(x.k!=='bin'||x.op==='/')return false;
    if(x.op==='%'&&!(guarded&&x.b.k==='v'&&x.b.idx===guard.idx))return false;
    return safe(x.a)&&safe(x.b)
   }
   for(const q of s.b){
    if(q.k!=='set'||!safe(q.x))return false;
    if(q.idx===guard.idx)guarded=false
   }
   emit(0x23,0);icon(1);emit(0x6b);set(meter);
   emit(0x02,0x40,0x03,0x40);
   get(guard.idx);emit(0x45,0x0d,1);
   get(meter);icon(1+s.b.length);emit(0x6b,0x22,...u(meter));
   icon(0);emit(0x48,0x0d,1);
   for(const q of s.b){e(q.x);set(q.idx)}
   emit(0x0c,0,0x0b,0x0b);
   get(meter);emit(0x24,0);
   get(meter);icon(0);emit(0x48,0x04,0x40,0x00,0x0b);
   return true
  }
  // A completed load in an if condition proves the index was valid on
  // both outgoing edges. Only record direct, unconditionally evaluated
  // reads. Do not speculate a skipped RHS, or reuse a fact past a write.
  function provedRead(x){
   if(x.k==='bin'){
    provedRead(x.a);
    if(x.op!=='&&'&&x.op!=='||')provedRead(x.b);
    return
   }
   if(x.k!=='arr')return;
   let i=x.i,d=0;
   if(i.k==='bin'&&i.b.k==='n'&&(i.op==='+'||i.op==='-')){
    d=i.op==='+'?i.b.v:-i.b.v;i=i.a
   }
   // With a small displacement a signed wrap cannot end inside a Trash array.
   if(i.k!=='v'||Math.abs(d)>5000000)return;
   const r=ranges.get(i.idx),lo=Math.max(-d,r?.[0]??-2147483648),hi=Math.min(x.size-1-d,r?.[1]??2147483647);
   if(lo<=hi)ranges.set(i.idx,[lo,hi])
  }
  function narrow(idx,lo,hi){
   const r=ranges.get(idx)||[-2147483648,2147483647];
   const n=[Math.max(r[0],lo),Math.min(r[1],hi)];
   if(n[0]<=n[1])ranges.set(idx,n);else ranges.delete(idx)
  }
  function assume(x,truth,seen=new Set()){
   if(!x||options.noRangeProof)return;
   if(x.k==='call'){
    const target=ast.functions.find(f=>f.name===x.name);
    if(!target||target.body.length!==1||target.body[0].k!=='ret'||seen.has(target.name))return;
    seen.add(target.name);
    const bind=node=>{
     if(!node||typeof node!=='object')return node;
     if(node.k==='v'&&node.idx<target.params.length)return x.a[node.idx];
     if(Array.isArray(node))return node.map(bind);
     const out={...node};
     for(const [k,v] of Object.entries(node))if(k!=='t'&&v&&typeof v==='object')out[k]=bind(v);
     return out
    };
    return assume(bind(target.body[0].x),truth,seen)
   }
   if(x.k==='un'&&x.op==='!')return assume(x.x,!truth,seen);
   if(x.k==='bin'&&x.op==='&&'){if(truth){assume(x.a,true,seen);assume(x.b,true,seen)}return}
   if(x.k==='bin'&&x.op==='||'){if(!truth){assume(x.a,false,seen);assume(x.b,false,seen)}return}
   let left=x.a,right=x.b,op=x.op;
   if(x.k!=='bin'||!['==','!=','<','>','<=','>='].includes(op))return;
   if(left.k==='n'&&right.k==='v'){const t=left;left=right;right=t;op={ '<':'>','>':'<','<=':'>=','>=':'<=','==':'==','!=':'!=' }[op]}
   if(left.k!=='v'||right.k!=='n')return;
   if(!truth)op={'==':'!=','!=':'==','<':'>=','>':'<=','<=':'>','>=':'<'}[op];
   const c=right.v|0,idx=left.idx;
   if(op==='==')narrow(idx,c,c);
   else if(op==='>=')narrow(idx,c,2147483647);
   else if(op==='>'&&c<2147483647)narrow(idx,c+1,2147483647);
   else if(op==='<=')narrow(idx,-2147483648,c);
   else if(op==='<'&&c>-2147483648)narrow(idx,-2147483648,c-1)
  }
  function pow2(n){return n>1&&(n&(n-1))===0}
  function branch(s){
   e(s.x);emit(0x04,0x40);
   if(options.noBranchProof||options.noLoopRange||options.noRangeProof||options.noArrayOpt){
    ranges.clear();b(s.b);if(s.e.length){emit(0x05);ranges.clear();b(s.e)}
    emit(0x0b);ranges.clear();return
   }
   provedRead(s.x);
   // Facts proved only for the true path must not survive into the false path.
   const before=new Map(ranges);
   assume(s.x,true);
   b(s.b);
   const left=new Map(ranges);
   ranges.clear();for(const [k,r] of before)ranges.set(k,r);
   if(s.e.length){emit(0x05);assume(s.x,false);b(s.e)}
   emit(0x0b);
   for(const [k,r] of ranges){
    const l=left.get(k);
    if(!l)ranges.delete(k);
    else ranges.set(k,[Math.min(l[0],r[0]),Math.max(l[1],r[1])])
   }
  }
  function alwaysReturns(list){const last=list.at(-1);return !!last&&(last.k==='ret'||(last.k==='if'&&alwaysReturns(last.b)&&alwaysReturns(last.e)))}
  let controlDepth=-1;
  function boundedLocal(list){
   function exprSafe(x){if(!x||typeof x!=='object')return true;if(Array.isArray(x))return x.every(exprSafe);if(x.k==='memop'&&x.name!=='mask4_f32')return false;if(x.k==='call'&&!typedIntrinsic.has(x.name)&&!intrinsic.has(x.name)&&!i32Scalar.has(x.name))return false;return Object.entries(x).every(([k,v])=>k==='t'||exprSafe(v));}
   let count=0;for(const q of list){if(!exprSafe(q.x)||!exprSafe(q.i))return -1;count++;
    if(q.k==='if'){let u=boundedLocal(q.b),v=boundedLocal(q.e);if(u<0||v<0)return -1;count+=Math.max(u,v)}
    else if(!['let','set','astore','drop','ret','break','continue'].includes(q.k))return -1;
    if(count>128)return -1
   }return count
  }
  function controlled(s){
   const outer=controlDepth;
   controlDepth=0;
   const n=f.locals.size+s.id;
   if(s.k==='loop'){e(s.x);set(n)}
   ranges.clear();emit(0x02,0x40,0x03,0x40);mark(s.t);
   if(s.k==='loop'){
    get(n);icon(0);emit(0x4c,0x0d,1);tick();
    get(n);icon(1);emit(0x6b);set(n)
   }else{tick();e(s.x);emit(0x45,0x0d,1)}
   const cap=localMeter&&!prepaidLocal?boundedLocal(s.b):-1;
   if(cap>=4){get(meter);icon(cap);emit(0x4e,0x04,0x40);controlDepth++;prepaidLocal=true;b(s.b);prepaidLocal=false;emit(0x05);b(s.b);controlDepth--;emit(0x0b)}else b(s.b);
   emit(0x0c,0,0x0b,0x0b);ranges.clear();controlDepth=outer
  }
  function b(list){for(let j=0;j<list.length;j++){
  const s=list[j];mark(s.t);
  if(!options.noPureGroup&&['let','set','ret'].includes(s.k)){
   let group=[],count=0;
   for(let k=j;k<list.length;k++){let q=list[k];if(!['let','set','ret'].includes(q.k))break;let z=rewrite(q.x);if(!z)break;group.push({q,z});count+=1+z.cost;if(q.k==='ret')break}
   if(group.length){tick(count);for(const {q,z}of group){e(z.x);if(q.k==='ret'){finish()}else {remember(q,z.x);set(q.idx)}}j+=group.length-1;continue}
  }
  tick();
  if(ast.original&&(s.k==='loop'||s.k==='while')){controlled(s);continue}
  switch(s.k){
  case'break':case'continue':emit(0x0c,...u(controlDepth+(s.k==='break'?1:0)));break;
  case'let':case'set':e(s.x);remember(s);set(s.idx);break;
  case'astore':{store(s);break}
  case'drop':e(s.x);emit(0x1a);break;
  case'ret':e(s.x);finish();break;
  case'out':if(s.x.ty==='str'&&s.x.k!=='str'){
    e(s.x);emit(0x22,...u(temp));icon(4);emit(0x6a);get(temp);emit(0x28,2,0);call(1)
   }else if(s.x.k==='str'){let bytes=[...enc.encode(s.x.v)];if(offset+bytes.length>(ast.cells<=10000?65536:ast.cells*4+65536))throw new TrashError(null,'Строки не помещаются в память');icon(offset);icon(bytes.length);call(1);data.push([0,0x41,...signed(offset),0x0b,...u(bytes.length),...bytes]);offset+=bytes.length}else{e(s.x);if(isFloat(s.x.ty)){if(s.x.ty==='f32')emit(0xbb);call(floatOutIndex)}else if(s.x.ty==='big')call(bigImport+2);else call(0)}break;
  case'if':controlDepth++;branch(s);controlDepth--;if(!s.e.length&&alwaysReturns(s.b))assume(s.x,false);break;
  case'loop':{let n=f.locals.size+s.id;
   // Fixed-trip straight-line loop: retain only invariants and exact single-step
   // induction intervals which cannot wrap i32, including the last update.
   const seed=new Map();
   if(!options.noLoopRange&&!options.noRangeProof&&s.x.k==='n'&&s.x.v>0&&s.b.every(q=>['set','let','astore','drop'].includes(q.k))){
    for(const [id,r] of ranges){
     const writes=s.b.filter(q=>['set','let'].includes(q.k)&&q.idx===id);
     if(!writes.length){seed.set(id,r);continue}
     if(writes.length!==1||r[0]!==r[1])continue;
     const x=writes[0].x;if(x.k!=='bin'||!['+','-'].includes(x.op)||x.a.k!=='v'||x.a.idx!==id||x.b.k!=='n')continue;
     const d=x.op==='+'?x.b.v:-x.b.v,end=r[0]+d*s.x.v,last=r[0]+d*(s.x.v-1);
     if(Number.isSafeInteger(end)&&end>=-2147483648&&end<=2147483647)seed.set(id,[Math.min(r[0],last),Math.max(r[1],last)]);
    }
   }
   e(s.x);set(n);ranges.clear();
   let group=s.b.map(q=>['let','set'].includes(q.k)?rewrite(q.x):null);
   let prepaid=!options.noPureGroup&&group.every(Boolean);
   if(prepaid){let cost=1+group.reduce((a,q)=>a+1+q.cost,0);

    // Pure nontrapping loop, fuel charged in advance and original work count preserved.
    get(n);icon(0);emit(0x4a,0x04,0x40);
    get(n);emit(0x23,0);icon(cost);emit(0x6d,0x4a,0x04,0x40,0x41,0x7f,0x24,0,0x00,0x0b);
    emit(0x23,0);get(n);icon(cost);emit(0x6c,0x6b,0x24,0);
    if(foldSeries(s.b,group,n)){emit(0x0b);break}
    if(!options.noAffineGroup)group=affineGroup(s.b,group);
    const body=()=>{ranges.clear();s.b.forEach((q,i)=>{e(group[i].x);set(q.idx)})};
    // A short pure loop can safely execute four iterations per branch. No additional
    // side effects, no change in the exact fuel reservation or remainder semantics.
    if(!options.noUnroll&&s.b.length<=12&&s.b.length>0){
     get(n);icon(4);emit(0x4e,0x04,0x40,0x03,0x40);
     body();body();body();body();
     get(n);icon(4);emit(0x6b,0x22,...u(n));icon(4);emit(0x4e,0x0d,0,0x0b,0x0b);
     get(n);icon(0);emit(0x4a,0x04,0x40,0x03,0x40);
     body();get(n);icon(1);emit(0x6b,0x22,...u(n),0x0d,0,0x0b,0x0b,0x0b);break
    }
    emit(0x03,0x40);body();
    get(n);icon(1);emit(0x6b,0x22,...u(n),0x0d,0,0x0b,0x0b);break
   }
   const loopCap=!fastMeter&&!options.noLocalFuel?bound(s.b):-1;
   if(loopCap>=0&&loopCap<=128){
    // A bounded loop can keep an exact local fuel counter on the fast path.
    // Bounds traps flush it. When the full worst-case budget is unavailable,
    // the original slow path still applies partial effects one statement at a time.
    const plan=streamPlan(s,seed),fill=dynamicFill(s);
    get(n);icon(0);emit(0x4a);get(n);emit(0x23,0);icon(loopCap+1);emit(0x6d,0x4c,0x71);
    if(fill){
     get(fill.i.idx);icon(fill.size);emit(0x4d,0x71);
     get(n);icon(fill.size);get(fill.i.idx);emit(0x6b,0x4d,0x71)
    }
    if(plan?.guard){
     get(plan.id);icon(plan.lo);emit(0x6b);icon(plan.hi-plan.lo);emit(0x4d,0x71)
    }
    emit(0x04,0x40);
    if(fill){
     emitFill(fill,n);emit(0x05)
    }else if(!options.noRangeProof&&safeStraight(s.b,seed)){
     emit(0x23,0);get(n);icon(loopCap+1);emit(0x6c,0x6b,0x24,0);
     const effectBody=()=>{ranges.clear();for(const [k,v] of seed)ranges.set(k,v);for(const q of s.b){if(q.k==='let'||q.k==='set'){e(q.x);remember(q);set(q.idx)}else if(q.k==='astore')store(q);else{e(q.x);emit(0x1a)}}};
     if(vectorStore(s,plan,n)){
      // All lanes were proven in bounds and charged above.
     }else if(!options.noUnroll&&s.b.length<=12&&s.b.length>0){
      get(n);icon(2);emit(0x4e,0x04,0x40,0x03,0x40);
      effectBody();effectBody();get(n);icon(2);emit(0x6b,0x22,...u(n));icon(2);emit(0x4e,0x0d,0,0x0b,0x0b);
      get(n);icon(0);emit(0x4a,0x04,0x40);effectBody();emit(0x0b)
     }else{emit(0x03,0x40);effectBody();get(n);icon(1);emit(0x6b,0x22,...u(n),0x0d,0,0x0b)}
     ranges.clear();emit(0x05);
    }else{
     emit(0x23,0);set(meter);fastMeter=true;
     // Indexed gathers stay scalar and ordered. Reload the indirect index
     // every time so aliases, the first trap and partial writes stay observable.
     const stride=plan&&!options.noBranchProof&&!options.noUnroll&&plan.len%4===0&&
      s.b.length===2&&s.b[0].k==='astore'&&s.b[0].x.k==='arr'&&s.b[0].x.i.k==='arr'?4:1;
     emit(0x03,0x40);
     for(let lane=0;lane<stride;lane++){
      ranges.clear();if(plan)for(const [k,v] of seed)ranges.set(k,v);tick();b(s.b)
     }
     get(n);icon(stride);emit(0x6b,0x22,...u(n),0x0d,0,0x0b);
     flush();fastMeter=false;ranges.clear();emit(0x05);
    }
    emit(0x02,0x40,0x03,0x40);get(n);icon(0);emit(0x4c,0x0d,1);
    tick();b(s.b);get(n);icon(1);emit(0x6b);set(n);emit(0x0c,0,0x0b,0x0b,0x0b);ranges.clear();break
   }
   emit(0x02,0x40,0x03,0x40);get(n);icon(0);emit(0x4c,0x0d,1);
   tick();b(s.b);
   get(n);icon(1);emit(0x6b);set(n);emit(0x0c,0,0x0b,0x0b);ranges.clear();break}
  case'while':ranges.clear();if(localWhile(s))break;emit(0x02,0x40,0x03,0x40);tick();e(s.x);emit(0x45,0x0d,1);assume(s.x,true);b(s.b);emit(0x0c,0,0x0b,0x0b);ranges.clear();break;
  default:throw Error('internal statement')
  }}}
  // A statically bounded leaf can use a local counter when the whole call's
  // maximum cost is available. Exact fuel is flushed on returns and bounds traps.
  // Calls with insufficient fuel take the original per-statement path.
  // Count all inlined return paths, including calls nested in arguments.
  // An unknown or trapping expression prevents local metering.
  function extra(x){
   if(!x||x.k==='n'||x.k==='v')return 0;
   if(x.k==='arr')return extra(x.i);
   if(x.k==='un')return extra(x.x);
   if(x.k==='bin'&&!['/','%'].includes(x.op))return extra(x.a)+extra(x.b);
   if(x.k==='call'||x.k==='memop'){
    const args=x.a.reduce((cost,a)=>cost+extra(a),0);
    if(x.k==='call'&&small.has(x.name))return args+small.get(x.name).length+1;
    if(x.k==='call'?(intrinsic.has(x.name)||i32Scalar.has(x.name)):['wread','wwrite'].includes(x.name))return args
   }
   return Infinity
  }
  function bound(list){
   let n=0;
   for(const q of list){
    n+=1+extra(q.x);
    if(q.k==='astore'){
     if(q.op==='/'||q.op==='%')return -1; // traps must expose consumed fuel
     n+=extra(q.i)
    }
    else if(q.k==='if'){
     const a=bound(q.b),z=bound(q.e);if(a<0||z<0)return -1;
     n+=Math.max(a,z)
    }else if(!['let','set','ret','drop'].includes(q.k))return -1;
    if(n>128)return -1
   }return n
  }
  if(options.profile&&!isRun){icon(fnIdx.get(f.name)-start);call(trace)}
  if(direct(f))emit(0x23,1,0x24,0);
  if(small.has(f.name)){
   if(localMeter){emit(0x23,0);set(meter)}
   f.params.forEach((_,i)=>get(i));
   smallReturn(small.get(f.name),f.params.length);
   if(localMeter)flush();emit(0x0b)
  }else{
  if(localMeter){emit(0x23,0);set(meter)}
  const cap=!isRun&&!options.noLocalFuel?bound(f.body):-1;
  if(cap>=(options.autoFuel?2:4)&&cap<=128){
   emit(0x23,0);icon(cap+1);emit(0x4e,0x04,0x40);
   emit(0x23,0);set(meter);fastMeter=true;tick();b(f.body);emit(0x00);fastMeter=false;ranges.clear();emit(0x0b)
  }
  tick();b(f.body);if(!isRun){if(localMeter)flush();emit(0x00)}else if(localMeter)flush();emit(0x0b);
  }
  const num=f.locals.size-f.params.length+f.loops+5;
  const groups=f.hasFloat?[]:[[num,0x7f],[1,0x7e],[2,0x7f]];
  if(f.hasFloat){
   const locals=[...f.localTypes.slice(f.params.length).map(wt),...Array(f.loops+5).fill(0x7f),0x7e,0x7f,0x7f];
   for(const ty of locals){
    if(groups.at(-1)?.[1]===ty)groups.at(-1)[0]++;
    else groups.push([1,ty])
   }
  }
  if(vectorUsed)groups.push([1,0x7b]);if(floatScratchUsed)groups.push([4,0x7d]);
  const fun=[...u(groups.length),...groups.flatMap(([n,t])=>[...u(n),t]),...code];
  records.push({fn:f.name,line:f.span?.start[0]??1,column:f.span?.start[1]??1,points,length:code.length});
  return [...u(fun.length),...fun];
 }
 const fuelBody=[0,...tickOps,0x0b],bodies=[fn(ast.run,true),...ast.functions.map(f=>fn(f,false)),...(fuelMode==='call'?[[...u(fuelBody.length),...fuelBody]]:[])],imports=vec([[...str('trash'),...str('number'),0,0],[...str('trash'),...str('text'),0,1],
  ...deps.map(f=>[...str('link'),...str(f.name),0,...u(signature(f))]),
  ...(options.profile?[[...str('trash'),...str('trace'),0,0]]:[]),
  ...(floatOut?[[...str('trash'),...str('number_f64'),0,...u(floatOutType)]]:[]),
  ...(ast.hasBig?['big_literal','big_op','big_print'].map((name,i)=>[...str('trash'),...str(name),0,...u(bigTypes[i])]):[]),
  ...(bigArrays?[[...str('trash'),...str('big_load'),0,...u(bigTypes[1])],[...str('trash'),...str('big_store'),0,...u(bigPutType)],[...str('trash'),...str('big_check'),0,...u(bigTypes[1])]]:[]),
  ...(imported?[[...str('trash'),...str('memory'),2,1,...u(pagesForData),...u(pagesForData)]]:[]),
  ...(options.project?[[...str('trash'),...str('fuel'),3,0x7f,1]]:[])]);
 const signatures=[2,...fnTypes,...(fuelMode==='call'?[2]:[])];
 const globals=options.project?[]:[[0x7f,1,0x41,0,0x0b]];
 const entries=[ast.run,...ast.functions],exportIds=entries.map((_,i)=>i+start);
 const exports=[[...str('run'),0,...u(start)],[...str('memory'),2,0],[...str('__fuel'),3,0]];
 if(options.autoFuel){
  // External calls receive fresh fuel. Internal calls always address the
  // original functions, so recursion cannot reset the counter.
  globals.push([0x7f,1,0x41,...signed(50000),0x0b]);
  exports.push([...str('trash.budget'),3,1]);
  entries.forEach((f,i)=>{
   if(direct(f))return;
   exportIds[i]=start+bodies.length;
   const wrapper=[0,0x23,1,0x24,0,...f.params.flatMap((_,j)=>[0x20,...u(j)]),0x10,...u(start+i),0x0b];
   bodies.push([...u(wrapper.length),...wrapper]);
   signatures.push(signatures[i])
  })
 }
 exports[0]=[...str('run'),0,...u(exportIds[0])];
 ast.functions.forEach((f,i)=>exports.push([...str(f.name),0,...u(exportIds[1+i])]));
 const pages=Math.max(1,Math.ceil(offset/65536));
 if(imported&&data.length)throw new TrashError(null,'Shared modules cannot initialize globals or static text');
 const trailer=data.length?sec(11,vec(data)):[];
 // A custom section describes only the exports that use opaque BigInt
 // handles. Old programs and R1 local-only BigInt binaries are unchanged.
 const bigSignatures=ast.hasBig?ast.functions.flatMap(f=>{const params=f.localTypes.slice(0,f.params.length);return f.retType==='big'||params.includes('big')?[{name:f.name,params,returns:f.retType}]:[]}):[];
 const metaBytes=bigSignatures.length?enc.encode(JSON.stringify(bigSignatures)):null;
 if(metaBytes?.length>65536)throw new TrashError(null,'BigInt: превышен предел метаданных ABI',{code:'BIGINT_ABI'});
 const bigMeta=metaBytes?sec(0,[...str('trash.bigint.v1'),...metaBytes]):[];
 const bytes=new Uint8Array([0,97,115,109,1,0,0,0,...sec(1,vec(types)),...sec(2,imports),
  ...sec(3,vec(signatures.map(u))),...(imported?[]:sec(5,[1,1,...u(pages),...u(pages)])),
  ...sec(6,vec(globals)),...sec(7,vec(exports)),...sec(10,vec(bodies)),...trailer,...bigMeta]);
 let end=bytes.length-trailer.length-bigMeta.length;
 const map=new Map();
 for(let i=bodies.length-1;i>=0;i--){
   const row=records[i];
   if(row)map.set(start+i,{...row,start:end-row.length});
   end-=bodies[i].length
 }
 maps.set(bytes,map);
 if(!WebAssembly.validate(bytes))throw Error('Ошибка внутренней генерации WASM');return bytes
}
const name=i=>i<26?String.fromCharCode(97+i):'a'+i;
function compact(ast,options={arrays:false,functions:false}){
 if(ast.original!==undefined)return ast.original;
 const reserved=new Set([...reductions,...memops.keys(),...intrinsic.keys(),...typedIntrinsic.keys(),...i32Scalar.keys(),...(ast.links??[]).map(f=>f.name),...ast.arrays.map(a=>a.name),...ast.functions.map(f=>f.name)]),counts=new Map();
 function walk(x){if(!x||typeof x!=='object')return;if(x.k==='call')counts.set(x.name,(counts.get(x.name)||0)+1);if(Array.isArray(x))for(const q of x)walk(q);else for(const [k,v]of Object.entries(x))if(k!=='t')walk(v)}
 walk(ast.run.body);for(const f of ast.functions)walk(f.body);
 const alias=new Map(),arrNames=new Map();let cursor=0,seed=options.seed||0,letters='abcdefghijklmnopqrstuvwxyz'.split('');
 if(seed){for(let i=letters.length-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;let j=seed%(i+1);[letters[i],letters[j]]=[letters[j],letters[i]]}}
 const nm=i=>i<26?letters[i]:name(i);
 function next(){let n;do{n=nm(cursor++)}while(reserved.has(n)||words.has(n));reserved.add(n);return n}
 for(const a of ast.arrays)if(options.arrays!==false&&a.name.length>2)arrNames.set(a.name,next());
 for(const f of [...ast.functions].sort((a,b)=>(counts.get(b.name)||0)*(b.name.length-1)-(counts.get(a.name)||0)*(a.name.length-1))){
  if(options.functions!==false&&(counts.get(f.name)||0)*(f.name.length-1)>(options.threshold??3)&&f.name.length>2)alias.set(f.name,next())
 }
 const localReserved=new Set([...memops.keys(),...intrinsic.keys(),...typedIntrinsic.keys(),...i32Scalar.keys(),...(ast.links??[]).map(f=>f.name),...ast.arrays.map(a=>arrNames.get(a.name)||a.name),...ast.functions.map(f=>f.name)]);const short=[];for(let i=0;short.length<512;i++){const s=nm(i);if(!localReserved.has(s))short.push(s)}
 const an=n=>arrNames.get(n)||n,fn=n=>alias.get(n)||n;
 function e(x,parent=0){if(x.k==='n')return String(x.v);if(x.k==='float')return x.raw;if(x.k==='v')return short[x.idx];if(x.k==='str')return JSON.stringify(x.v);if(x.k==='arr')return an(x.name)+'['+e(x.i)+']';if(x.k==='memop')return x.name+'('+an(x.array)+','+(x.other?an(x.other.name)+',':'')+x.a.map(a=>e(a)).join(',')+')';if(x.k==='call')return fn(x.name)+'('+x.a.map(a=>e(a)).join(',')+')';if(x.k==='un'){let s=x.op+e(x.x,7);return parent>7?'('+s+')':s}let p=priority[x.op],s=e(x.a,p)+x.op+e(x.b,p+1);return p<parent?'('+s+')':s}
 function b(a){return a.map(s=>{switch(s.k){case'let':return '@'+short[s.idx]+(s.ty==='f64'?':f64':'')+'='+e(s.x)+';';case'set':{const x=s.x,n=short[s.idx];if(x.k==='bin'&&['+','-','*','/','%'].includes(x.op)&&x.a.k==='v'&&x.a.idx===s.idx){if((x.op==='+'||x.op==='-')&&x.b.k==='n'&&x.b.v===1)return n+x.op+x.op+';';return n+x.op+'='+e(x.b)+';'}return n+'='+e(x)+';'}case'astore':return s.op?an(s.name)+'['+e(s.i)+']'+s.op+'='+e(s.x)+';':an(s.name)+'['+e(s.i)+']='+e(s.x)+';';case'out':return '>'+e(s.x)+';';case'ret':return '^'+e(s.x)+';';case'drop':return e(s.x)+';';case'loop':return '~'+e(s.x)+'{'+b(s.b)+'}';case'while':return '&'+e(s.x)+'{'+b(s.b)+'}';case'if':return '?'+e(s.x)+'{'+b(s.b)+'}'+(s.e.length?':{'+b(s.e)+'}':'')}}).join('').replace(/;$/,'')}
 return ast.arrays.map(a=>'@'+an(a.name)+'['+a.size+'];').join('')+ast.functions.map(f=>'$'+f.name+(alias.has(f.name)?':'+alias.get(f.name):'')+'('+f.params.map((_,i)=>short[i]+(f.localTypes[i]==='f64'?':f64':'')).join(',')+')'+(f.retType==='f64'?':f64':'')+'{'+b(f.body)+'}').join('')+b(ast.run.body)
}
function compile(s,options={}){let ast=parse(s,options.links,options.limits),bytes=generate(ast,options);return {ast,bytes,compact:options.skipCompact?undefined:compact(ast),...(ast.warnings?{warnings:ast.warnings}:{})}}
function same(a,b){return a.length===b.length&&a.every((x,i)=>x===b[i])}
function verifyPack(s,options={}){
 options={...options,skipCompact:false};const r=compile(s,options);let p;
 // Some short source spellings grow when packed. Never evade host bounds
 // for internally produced code; the already-compiled source is a safe fallback.
 try{p=compile(r.compact,options)}catch(e){if(!['LIMIT_SOURCE','LIMIT_TOKENS','LIMIT_FUNCTIONS'].includes(e.details?.code))throw e;r.compact=s;return r}
 if(!same(r.bytes,p.bytes))throw Error('Сжатие изменило бинарник');return r
}
function createBigArena(){
 // The arena is per exported call. Persistent arrays store only canonical
 // magnitudes, never transient handles. Export wrappers marshal exact values.
 let arena=[null],bigCount=0;
 function chargeBig(){if(++bigCount>BIG_OPS)throw bigError('BigInt: превышен бюджет операций')}
 function putBig(v){validBig(v);if(arena.length>BIG_VALUES)throw bigError('BigInt: превышен бюджет значений');arena.push(v);return arena.length-1}
 function getBig(h){if(!Number.isInteger(h)||h<1||h>=arena.length)throw bigError('BigInt: недопустимый дескриптор','BIGINT_HANDLE');return arena[h]}
 function bigLiteral(memory,p){chargeBig();const mem=memory();if(!Number.isInteger(p)||p<0||p>mem.byteLength-4)throw bigError('BigInt: недопустимый адрес','BIGINT_HANDLE');const n=new DataView(mem).getUint32(p,true);if(n<1||n>BIG_DIGITS||p+4+n>mem.byteLength)throw bigError('BigInt: недопустимый литерал','BIGINT_LIMIT');const value=dec.decode(new Uint8Array(mem,p+4,n));if(!/^\d+$/.test(value))throw bigError('BigInt: неверные цифры','BIGINT_HANDLE');return putBig(BigInt(value))}
 function bigBinary(op,a,b){chargeBig();const x=getBig(a);if(op===0)return putBig(-x);const y=getBig(b);switch(op){case 1:return putBig(x+y);case 2:return putBig(x-y);case 3:return putBig(x*y);case 4:case 5:if(y===0n)throw bigError('Деление BigInt на ноль','BIGINT_DIV_ZERO');return putBig(op===4?x/y:x%y);case 6:return +(x===y);case 7:return +(x!==y);case 8:return +(x<y);case 9:return +(x>y);case 10:return +(x<=y);case 11:return +(x>=y);default:throw bigError('BigInt: недопустимая операция','BIGINT_HANDLE')}}
 // Persistent cells are 516 bytes: signed byte count (little endian), then
 // 512 magnitude bytes in little-endian order. Zero-initialized memory is 0.
 function cell(memory,base,size,index){
  const mem=memory();
  if(!Number.isInteger(base)||!Number.isInteger(size)||!Number.isInteger(index)||base<0||base%4||size<1||index<0||index>=size||base+size*BIG_SLOT>mem.byteLength)throw bigError('BigInt: индекс массива вне границ','BIGINT_BOUNDS');
  return new DataView(mem,base+index*BIG_SLOT,BIG_SLOT)
 }
 function loadBig(memory,base,size,index){
  chargeBig();const slot=cell(memory,base,size,index),signed=slot.getInt32(0,true),len=Math.abs(signed);
  if(len>512)throw bigError('BigInt: повреждённая длина ячейки','BIGINT_HANDLE');
  let value=0n;for(let i=len-1;i>=0;i--)value=(value<<8n)|BigInt(slot.getUint8(4+i));
  if(len&&slot.getUint8(3+len)===0)throw bigError('BigInt: неканоническая ячейка','BIGINT_HANDLE');
  return putBig(signed<0?-value:value)
 }
 function storeBig(memory,base,size,index,handle){
  chargeBig();const slot=cell(memory,base,size,index),value=getBig(handle);
  writeBigSlot(slot,value)
 }
 function argument(v,t){if(t==='big'){if(typeof v==='bigint')return putBig(v);if(typeof v!=='string'||v.length>BIG_DIGITS+1||! /^-?\d+$/.test(v)||v.replace(/^-/,'').length>BIG_DIGITS)throw bigError('BigInt: ожидается точная десятичная строка или bigint','BIGINT_ABI');return putBig(BigInt(v))}if(typeof v!=='number'||t==='i32'&&(!Number.isInteger(v)||v<-2147483648||v>2147483647))throw bigError('BigInt ABI: неверный числовой аргумент','BIGINT_ABI');return v}
 return {reset(){arena=[null];bigCount=0},argument,get:getBig,imports(memory,push){return {big_literal:p=>bigLiteral(memory,p),big_op:bigBinary,big_print:h=>{chargeBig();push(getBig(h).toString())},big_load:(b,s,i)=>loadBig(memory,b,s,i),big_store:(b,s,i,h)=>storeBig(memory,b,s,i,h),big_check:(b,s,i)=>{chargeBig();cell(memory,b,s,i);return i}}}}
}
async function createRuntime(bytes,options={}){
 let instance,output=[],steps=0,siz=0,max=Math.max(1,Math.min(50000,Math.floor(Number(options.maxSteps)||50000)));
 function push(s){s=Object.is(s,-0)?'-0':String(s);siz+=s.length;if(output.length>=3000||siz>65536)throw Error('Лимит вывода');output.push(s)}
 const big=createBigArena();
 const inst=await WebAssembly.instantiate(bytes,{trash:{number:push,number_f64:push,...big.imports(()=>instance.exports.memory.buffer,push),text:(p,n)=>{if(p<0||n<0||p+n>instance.exports.memory.buffer.byteLength||n>65536)throw Error('Невалидная строка');push(dec.decode(new Uint8Array(instance.exports.memory.buffer,p,n)))},tick:()=>{if(++steps>max)throw Error('Лимит шагов: '+max)}}});instance=inst instanceof WebAssembly.Instance?inst:inst.instance;
 const fuel=instance.exports.__fuel,budget=instance.exports['trash.budget'];
 if(budget)budget.value=max;
 const module=inst instanceof WebAssembly.Instance?bytes:inst.module;
 const sections=WebAssembly.Module.customSections(module,'trash.bigint.v1'),bigABI=new Map();
 if(sections.length){
  if(sections.length!==1||sections[0].byteLength>65536)throw bigError('BigInt: неверные метаданные ABI','BIGINT_ABI');
  let rows;try{rows=JSON.parse(dec.decode(sections[0]))}catch{throw bigError('BigInt: неверные метаданные ABI','BIGINT_ABI')}
  if(!Array.isArray(rows)||rows.length>448)throw bigError('BigInt: неверные сигнатуры','BIGINT_ABI');
  for(const row of rows){const allowed=['i32','f32','f64','big'];if(!row||typeof row.name!=='string'||row.name==='run'||bigABI.has(row.name)||typeof instance.exports[row.name]!=='function'||!Array.isArray(row.params)||row.params.length>16||row.params.length!==instance.exports[row.name].length||!row.params.every(x=>allowed.includes(x))||!allowed.includes(row.returns)||!(row.returns==='big'||row.params.includes('big')))throw bigError('BigInt: неверная сигнатура','BIGINT_ABI');bigABI.set(row.name,row)}
 }

 function invoke(name,...args){
  if(name==='memory'||typeof instance.exports[name]!=='function')throw Error('Неизвестная функция экспорта');
  steps=0;output=[];siz=0;big.reset();if(fuel&&!budget)fuel.value=max;
  let value;const signature=bigABI.get(name);if(signature&&args.length!==signature.params.length)throw bigError('BigInt ABI: неверное количество аргументов','BIGINT_ABI');
  try{value=instance.exports[name](...(signature?args.map((v,i)=>big.argument(v,signature.params[i])):args));if(signature?.returns==='big')value=big.get(value).toString()}catch(err){throw locate(err,bytes,fuel&&fuel.value<0?max:0)}
  if(fuel)steps=max-fuel.value;return {value,output:[...output],steps,...(signature?.returns==='big'?{valueType:'big'}:{})}
 }
 // Opaque handles are not exposed by the public runtime's exports object.
 // Raw WASM users can inspect the custom ABI section and implement a host.
 const publicExports=bigABI.size?Object.freeze(Object.assign(Object.create(null),instance.exports,Object.fromEntries([...bigABI.keys()].map(name=>[name,(...args)=>invoke(name,...args).value])))):instance.exports;
 return {call:invoke,exports:publicExports}
}
async function run(bytes,opt={}){const runtime=await createRuntime(bytes,opt);return runtime.call('run')}
function explainRuntime(err){
 const m=String(err&&err.message||err);
 if(err instanceof WebAssembly.RuntimeError){
  if(/divide by zero/i.test(m))err.message='Деление на ноль';
  else if(/remainder by zero/i.test(m))err.message='Остаток от деления на ноль';
  else if(/unrepresentable/i.test(m))err.message='Переполнение деления i32';
  else if(/unreachable/i.test(m))err.message='Ловушка выполнения: граница массива, диапазон или недопустимая операция';
 }
 return err
}
const API={attachMap,locate,lex,parse,compile,run,createRuntime,createBigArena,verifyPack,compact,TrashError,same,explainRuntime,DEFAULT_LIMITS,HARD_LIMITS,LIMIT_FLAGS,DEFAULT_STEPS,MAX_STEPS,normalizeLimits,checkSource,runtimeWarning};if(typeof module==='object'&&module.exports)module.exports=API;else root.Trash=API;
})(typeof globalThis!=='undefined'?globalThis:this);
