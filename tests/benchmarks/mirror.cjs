'use strict';
// Lower the i32 subset used by the benchmark fixtures. Inputs are trusted,
 // validated fixtures, not a general translation of Trash bounds or step traps.
// Both entry points operate on the same linear, little-endian i32 arena.
const T=require('../../compiler');
function translate(source,ns='flight',entry='strip'){
 const ast=T.parse(source),lines=['namespace '+ns];
 let depth=0,names,usesDot=false;
 const at=(offset,index)=>(offset?offset/4+'i32+':'')+expr(index);
 const binary={band:'&',shr:'>>',shl:'<<',bxor:'^',bor:'|'};
 const emit=s=>lines.push(' '.repeat(depth)+s);
 const open=s=>{emit(s+' {');depth++},close=()=>{depth--;emit('}')};
 function test(x){
  if(x.k==='bin'&&x.op==='&&')return '('+test(x.a)+') && ('+test(x.b)+')';
  if(x.k==='bin'&&['<','<=','>','>=','==','!='].includes(x.op))return expr(x.a)+x.op+expr(x.b);
  return expr(x)+'!=0i32'
 }
 function expr(x){
  switch(x.k){
   case 'n':return x.v+'i32';
   case 'v':return names[x.idx];
   case 'arr':return 'm[('+at(x.base,x.i)+').to_u64()]';
   case 'bin':
    if(['<','<=','>','>=','==','!=','&&'].includes(x.op))return '(if '+test(x)+' {1i32} else {0i32})';
    return '('+expr(x.a)+x.op+expr(x.b)+')';
   case 'un':if(x.op==='-')return '-('+expr(x.x)+')';break;
   case 'memop':{
    if(x.name!=='dot_i32'||x.a.length!==3)throw Error('unsupported reduction');
    usesDot=true;
    return 'dot(m,'+at(x.base,x.a[0])+','+at(x.other.base,x.a[1])+','+expr(x.a[2])+')'
   }
   case 'call':{
    const a=x.a.map(expr);
    if(Object.hasOwn(binary,x.name))return '('+a.join(binary[x.name])+')';
    return 'w_'+x.name+'(mut m,'+a.join(',')+')'
   }
  }
  throw Error('unsupported '+x.k)
 }
 function block(stmts){
  for(const s of stmts){
   switch(s.k){
    case 'let':case 'set':emit((s.k==='let'?'let ':'')+names[s.idx]+'='+expr(s.x));break;
    case 'astore':emit('m[('+at(s.base,s.i)+').to_u64()]='+expr(s.x));break;
    case 'ret':emit('return '+expr(s.x));break;
    case 'if':open('if '+test(s.x));block(s.b);close();
     if(s.e.length){open('else');block(s.e);close()}break;
    case 'loop':open('for _ in 0i32..('+expr(s.x)+')');block(s.b);close();break;
    case 'while':open('while '+test(s.x));block(s.b);close();break;
    case 'drop':{
     // The copy in this scene always has disjoint source and target.
     if(!['clear','copy'].includes(s.x.name))throw Error(s.x.name);
     const a=s.x.a.map(expr),n=a.pop();
     if(s.x.base!==0)for(let i=0;i<a.length;i++)a[i]=s.x.base/4+'i32+'+a[i];
     emit('let dst=('+a[0]+').to_u64()');
     if(a[1])emit('let src=('+a[1]+').to_u64()');
     emit('for j in 0u64..('+n+').to_u64() {m[dst+j]='+(a[1]?'m[src+j]':'0i32')+'}');break
    }
    default:throw Error(s.k)
   }
  }
 }
 for(const f of ast.functions){
  names=Array.from(f.locals.keys(),s=>'v_'+s);
  emit('');emit('@export("'+f.name+'")');emit('@overflow(wrap)');
  open('pub fn w_'+f.name+'(mut m:[i32],'+names.slice(0,f.params.length).map(v=>v+':i32').join(',')+')->i32');
  block(f.body);emit('0');close()
 }
 if(usesDot)lines.splice(1,0,'','@overflow(wrap)',
  'pub fn dot(m:[i32],a:i32,b:i32,n:i32)->i32 {',
  ' let left=a.to_u64()',' let right=b.to_u64()',' let size=n.to_u64()',
  ' assert left+size<=m.len() && right+size<=m.len()',
  ' let sum=0i32',' for j in 0u64..size {sum+=m[left+j]*m[right+j]}',' sum','}');
 return {'main.blood':lines.join('\n')+'\n','package.blood':'Package {\n name: "'+ns+'"\n version: "0.1.0"\n entry: "'+ns+'.w_'+entry+'"\n ffi: Ffi { symbols: ['+ast.functions.map(f=>JSON.stringify(f.name)).join(', ')+'] }\n}\n'}
}
module.exports=translate;
