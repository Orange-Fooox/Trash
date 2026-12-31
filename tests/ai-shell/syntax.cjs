const assert=require('node:assert/strict'),old=require('./compiler-0.4-baseline'),T=require('../../compiler');
(async()=>{
 for(const [op,assign] of [['+','+='],['-','-='],['*','*='],['/','/='],['%','%=']]){
  let a='$f(x,y){x=x'+op+'(y+2);^x}',b='$f(x,y){x'+assign+'y+2;^x}';
  assert(T.same(old.compile(a).bytes,T.verifyPack(b).bytes));
  for(let i=-30;i<30;i++){let r=await T.createRuntime(T.compile(b).bytes);assert.equal(r.call('f',i,3).value,await (async()=>{let t=await old.createRuntime(old.compile(a).bytes);return t.call('f',i,3).value})())}
 }
 for(const [op,sh] of [['+','++'],['-','--']]){let a='$f(x){x=x'+op+'1;^x}',b='$f(x){x'+sh+';^x}';assert(T.same(old.compile(a).bytes,T.verifyPack(b).bytes))}
 let f='$f(x:f64,y:f64):f64{x+=y;^x}';assert(T.same(old.compile('$f(x:f64,y:f64):f64{x=x+y;^x}').bytes,T.verifyPack(f).bytes));assert.throws(()=>T.compile('$f(x:f64):f64{x++;^x}'));
 assert.throws(()=>T.compile('a++'));assert.throws(()=>T.compile('@a[3];a[0]++'));assert.throws(()=>T.compile('@x=1;x+=1.0'));
 let x='$f(n){@i=0;@s=0;~n{s=s+i;i=i+1}^s}';let y=T.verifyPack(x);assert(T.same(y.bytes,old.compile(x).bytes));
 console.log('PASS 300 arithmetic checks + increment/float/type/array rejection and byte parity; compact:',y.compact);
})().catch(e=>{console.error(e);process.exit(1)})
