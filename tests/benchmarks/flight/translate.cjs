'use strict';
// Single-source comparison. Only the subset used by flight.trash is supported.
// Both entry points operate on the same linear, little-endian i32 arena.
const fs=require('node:fs'),path=require('node:path'),T=require('../../../compiler');
function translate(source){
 const ast=T.parse(source),lines=['namespace flight'];
 let depth=0,names;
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
   case 'arr':return 'm[('+expr(x.i)+').to_u64()]';
   case 'bin':return '('+expr(x.a)+x.op+expr(x.b)+')';
   case 'un':if(x.op==='-')return '-('+expr(x.x)+')';break;
   case 'call':{
    const a=x.a.map(expr);
    if(x.name==='band'||x.name==='shr')return '('+a.join(x.name==='band'?'&':'>>')+')';
    return 'w_'+x.name+'(mut m,'+a.join(',')+')'
   }
  }
  throw Error('unsupported '+x.k)
 }
 function block(stmts){
  for(const s of stmts){
   switch(s.k){
    case 'let':case 'set':emit((s.k==='let'?'let ':'')+names[s.idx]+'='+expr(s.x));break;
    case 'astore':emit('m[('+expr(s.i)+').to_u64()]='+expr(s.x));break;
    case 'ret':emit('return '+expr(s.x));break;
    case 'if':open('if '+test(s.x));block(s.b);close();
     if(s.e.length){open('else');block(s.e);close()}break;
    case 'loop':open('for _ in 0i32..('+expr(s.x)+')');block(s.b);close();break;
    case 'while':open('while '+test(s.x));block(s.b);close();break;
    case 'drop':{
     // The copy in this scene always has disjoint source and target.
     if(!['clear','copy'].includes(s.x.name))throw Error(s.x.name);
     const a=s.x.a.map(expr),n=a.pop();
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
 return {'main.blood':lines.join('\n')+'\n','package.blood':'Package {\n name: "flight"\n version: "0.1.0"\n entry: "flight.w_strip"\n ffi: Ffi { symbols: ['+ast.functions.map(f=>JSON.stringify(f.name)).join(', ')+'] }\n}\n'}
}
module.exports=translate;
if(require.main===module){
 for(const [name,data] of Object.entries(translate(fs.readFileSync(path.join(__dirname,'flight.trash'),'utf8'))))fs.writeFileSync(path.join(__dirname,name),data)
}
