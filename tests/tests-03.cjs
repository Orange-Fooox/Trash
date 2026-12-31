process.chdir(__dirname);
const T=require('../compiler');const assert=require('assert/strict');
(async()=>{
 const forms=[
 'array board[64];fn set_cell(x,v){board[x]=v;return board[x]}fn total(n){let i=0;let a=0;while i<n{a=a+board[i];i=i+1}return a}',
 'массив board[64];функция set_cell(x,v){board[x]=v;верни board[x]}функция total(n){пусть i=0;пусть a=0;пока i<n{a=a+board[i];i=i+1}верни a}',
 '数组 board[64];函数 set_cell(x,v){board[x]=v;返回 board[x]}函数 total(n){变量 i=0;变量 a=0;当 i<n{a=a+board[i];i=i+1}返回 a}'
 ];
 const all=forms.map(T.verifyPack);assert(all.every(x=>T.same(x.bytes,all[0].bytes)));
 let r=await T.createRuntime(all[0].bytes);assert.equal(r.call('set_cell',0,5).value,5);assert.equal(r.call('set_cell',63,7).value,7);assert.equal(r.call('total',64).value,12);
 for(let n of [-1,64,2147483647])assert.throws(()=>r.call('set_cell',n,1),/unreachable/);
 const safe=await T.createRuntime(T.verifyPack('@b[2];$ok(a){?a>=0&&a<2&&b[a]==0{^1}:{^0}}').bytes);assert.equal(safe.call('ok',-1).value,0);assert.equal(safe.call('ok',3).value,0);assert.equal(safe.call('ok',1).value,1);
 const ref=await T.createRuntime(T.verifyPack('$f(a){^g(a)+1}$g(x){^x*2}').bytes);assert.equal(ref.call('f',10).value,21);
 assert.throws(()=>T.compile('$f(a){@x=2}'),/вернуть/);assert.throws(()=>T.compile('$f(a){^g(a)}'),/Неизвестная функция/);assert.throws(()=>T.compile('$f(a){^g(a)}$g(a,b){^b}'),/количество/);
 const endless=await T.createRuntime(T.verifyPack('$loop(){&1{}^0}').bytes,{maxSteps:100});assert.throws(()=>endless.call('loop'),/Лимит шагов/);
 const recur=await T.createRuntime(T.verifyPack('$f(a){^f(a)}').bytes,{maxSteps:30});assert.throws(()=>recur.call('f',1),/Лимит шагов/);
 console.log('0.3 arrays, persistent state, 3 languages, strict bounds, calls, return, while, short-circuit, recursion gas: PASS')
})().catch(e=>{console.error(e);process.exit(1)})
