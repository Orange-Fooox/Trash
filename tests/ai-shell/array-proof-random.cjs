const A=require('./compiler-before-array'),B=require('../../compiler'),assert=require('node:assert/strict');
(async()=>{let count=0,seed=0xc0de;function rand(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n}
for(let k=0;k<400;k++){
 const size=1+rand(64),start=rand(80)-8,n=rand(70),step=rand(9)-4;
 const update=step>=0?'i+='+step:'i-='+(-step);
 const body=(k%4===0?'a[i]=x;'+update:k%4===1?update+';a[i]=x':k%4===2?'a[i]=x;'+update+';i+=1':'a[i]=x;'+update+';x+=1');
 const src='@a['+size+'];$f(x){@i='+start+';~'+n+'{'+body+'}^i}';
 const o=A.verifyPack(src),p=B.verifyPack(src);
 for(const budget of [1,5,50,50000]){const a=await A.createRuntime(o.bytes,{maxSteps:budget}),b=await B.createRuntime(p.bytes,{maxSteps:budget});function invoke(r){try{return r.call('f',3)}catch(e){return e.message}}
 assert.deepEqual(invoke(a),invoke(b),src);assert.deepEqual(new Int32Array(a.exports.memory.buffer).slice(0,size),new Int32Array(b.exports.memory.buffer).slice(0,size),src);count++}
}
console.log('PASS random loop/memory/trap/fuel parity',count)
})().catch(e=>{console.error(e);process.exit(1)})
