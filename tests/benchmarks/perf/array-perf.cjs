const T=require('../../../compiler'),O=require('./compiler-0.3.0.js'),assert=require('assert/strict'),fs=require('fs');
const examples={
 static:'@a[32];$work(n){@i=0;@s=0;~n{a[7]=i;a[8]=i+1;s=s+a[7]+a[8];i=i+1}^s}',
 dynamic:'@a[1000];$work(n){@i=0;@s=0;~n{a[i%1000]=i;s=s+a[i%1000];i=i+1}^s}',
 mixed:'@a[1001];$work(n){@i=0;@s=0;a[1000]=3;~n{a[i%1000]=a[1000]+i;s=s+a[i%1000];i=i+1}^s}'
};
(async()=>{let data={};for(let [key,src] of Object.entries(examples)){let variants={old:O.verifyPack(src),fuelOnly:T.verifyPack(src,{fuelMode:'call',noArrayOpt:true}),new:T.verifyPack(src,{fuelMode:'call'})},rt={},res;for(let [k,v] of Object.entries(variants)){rt[k]=await T.createRuntime(v.bytes);const q=rt[k].call('work',6000);if(res)assert.deepEqual(q,res);else res=q;for(let i=0;i<10;i++)rt[k].call('work',6000)}
let names=Object.keys(rt),timings=Object.fromEntries(names.map(k=>[k,[]]));for(let i=0;i<9;i++)for(let k of [...names.slice(i%3),...names.slice(0,i%3)]){let time=performance.now();for(let j=0;j<200;j++)assert.deepEqual(rt[k].call('work',6000),res);timings[k].push(performance.now()-time)}
data[key]={result:res,variants:Object.fromEntries(names.map(k=>[k,{bytes:variants[k].bytes.length,medianMs:[...timings[k]].sort((a,b)=>a-b)[4],runs:timings[k]}]))}}
console.log(JSON.stringify(data,null,2));fs.writeFileSync(require('path').join(__dirname,'array-perf-results.json'),JSON.stringify(data,null,2))})().catch(e=>{console.error(e);process.exit(1)})
