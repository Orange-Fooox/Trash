'use strict';
const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const T=require('../compiler');
const seed=0x59c0de;
const next=(()=>{let x=seed;return n=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)%n}})();
const pick=a=>a[next(a.length)];
function expression(depth){
 if(depth<=0||next(3)===0)return pick(['n','0','1','99','-2','2147483647','-2147483648','0x40']);
 return '('+expression(depth-1)+pick(['+','-','*','==','!=','<','>='])+expression(depth-1)+')'
}
function source(){
 return '$f(n){@a='+expression(3)+';?n<0{a+=1}^a}>'+ 'f('+String(next(25)-12)+')'
}
const corpus=[
 '$f(n){^n+1}>f(2)',
 '@a[2]:f32;a[0]=1.0f32;>to_f64(a[0])',
 '@s:str="мир";>s',
 'пусть x=1;выведи x',
 '变量 x=1;输出 x',
 'struct Pair{x:i32,y:i32}$f(){@p:Pair=Pair(1,2);^p.x+p.y}>f()'
];
const fragments=['(',')','{','}','[',']','@','$','^','>','/*','*/','//','"','\\','😀','\u0000','\r','\n',';','a','42','f32','1e+','0x',':',',','?'];
function mutate(s){
 for(let j=0,k=1+next(4);j<k;j++){
  const at=next(s.length+1),frag=pick(fragments),op=next(3);
  s=op===0?s.slice(0,at)+frag+s.slice(at):
    op===1?s.slice(0,at)+s.slice(at+1):s.slice(0,at)+frag+s.slice(at+1)
 }
 return s.slice(0,256)
}
if(process.argv.includes('--child')){
 let accepted=0,rejected=0;
 function check(s,valid,i){
  let r;
  try{r=T.compile(s,{skipCompact:true})}
  catch(e){
   if(valid||!(e instanceof T.TrashError))throw Error('seed=0x'+seed.toString(16)+' case='+i+' source='+JSON.stringify(s),{cause:e});
   assert(Number.isInteger(e.line)&&e.line>0);assert(Number.isInteger(e.column)&&e.column>0);rejected++;return
  }
  assert(WebAssembly.validate(r.bytes),'Invalid bytecode: '+JSON.stringify(s));
  const again=T.compile(s,{skipCompact:true});
  assert.deepEqual(r.bytes,again.bytes,'Nondeterministic bytecode: '+JSON.stringify(s));
  accepted++
 }
 for(let i=0;i<200;i++)check(source(),true,i);
 for(let i=0;i<1200;i++){
  const s=next(2)?source():pick(corpus);
  check(mutate(s),false,i+200)
 }
 console.log('PASS parser fuzz seed=0x'+seed.toString(16)+' cases=1400 accepted='+accepted+' rejected='+rejected);
}else{
 const child=spawnSync(process.execPath,[__filename,'--child'],{stdio:'inherit',timeout:15000});
 if(child.status!==0)throw child.error??Error('Parser fuzz worker failed: '+child.status)
}
