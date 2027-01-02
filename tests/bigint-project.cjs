'use strict';
const assert=require('node:assert/strict'),{Project}=require('../project.cjs'),T=require('../compiler'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
(async()=>{
 const spec={entry:'app.calc',modules:{math:{},bridge:{use:{add:'math.add',mul:'math.mul',div:'math.div'}},app:{use:{relay:'bridge.relay',safeDiv:'bridge.safeDiv',lit:'math.literal'}}}};
 const sources=new Map([
 ['math','$add(x:big,y:big):big{^x+y}$mul(x:big,y:big):big{^x*y}$div(x:big,y:big):big{^x/y}$literal():big{^9007199254740993123456789n}'],
 ['bridge','$relay(x:big):big{^mul(add(x,9n),-3n)}$safeDiv(x:big,y:big):big{^div(x,y)}'],
 ['app','$calc(x:big):big{^relay(x)+lit()}$reportnum(){>lit();^0}$divide(x:big,y:big):big{^safeDiv(x,y)}$loopcalc(x:big):big{@y:big=x;@i=0;while i<30000{y=relay(y);i=i+1}^y}']
 ]);
 const p=new Project();p.build(spec,sources);
 const rt=p.runtime(),lit=9007199254740993123456789n;
 let seed=718231,count=0;
 for(let i=0;i<256;i++){seed=(Math.imul(seed,1664525)+1013904223)|0;let x=BigInt(seed)*(1n<<BigInt(32+i));let r=rt.call('app.calc',x.toString());assert.equal(r.value,((x+9n)*-3n+lit).toString());assert.equal(r.valueType,'big');count++}
 assert.equal(rt.call('app.calc',1n).value,(lit-30n).toString());
 assert.deepEqual(rt.call('app.reportnum').output,[lit.toString()]);
 assert.throws(()=>rt.call('app.calc',9007199254740993),/BigInt/);
 assert.throws(()=>rt.call('app.divide','1','0'),e=>e.details?.code==='BIGINT_DIV_ZERO');
 assert.throws(()=>rt.call('app.calc',(1n<<4095n).toString()),/BigInt/);
 assert.throws(()=>p.runtime(10).call('app.loopcalc','2'),/лимит|fuel|step/i);
 assert.equal(rt.call('app.calc','2').value,(lit-33n).toString());
 const calls=[{fn:'app.calc',args:['9007199254740993'],expect:((9007199254740993n+9n)*-3n+lit).toString()},{fn:'app.reportnum',expect:0,output:[lit.toString()]}];
 assert.equal(p.check({calls},true).ok,true);assert.equal(p.replay().ok,true);
 assert.equal(p.profile({calls}).calls,2);
 const parallel=await p.parallel([{calls},{calls}],2);assert.equal(parallel.ok,true);
 const live=p.live();assert.equal(live.call('app.calc','3').value,(lit-36n).toString());
 const patch=live.patch([{fn:'math.add',from:'^x+y',to:'^y+x'}],{calls});
 assert.equal(patch.applied,true);assert.equal(live.call('app.calc','4').value,(lit-39n).toString());
 const passSpec={entry:'a.go',modules:{m:{},a:{use:{get:'m.f'}}}},passSrc=new Map([['m','$f():big{^12345678901234567890n}'],['a','$go(){>get();^0}']]);
 const pass=new Project();pass.build(passSpec,passSrc);assert.deepEqual(pass.runtime().call('a.go').output,['12345678901234567890']);
 assert.throws(()=>T.compile('$f():big{^1n}',{project:true,memoryGroup:'shared'}),/BigInt/);
 assert.throws(()=>T.compile('$f(){^take()}',{project:true,links:[{name:'take',params:[],result:'big'}]}),/тип|type/i);
 const budget=new Project();budget.build({entry:'main.go',modules:{math:{},main:{use:{step:'math.inc'}}}},new Map([['math','$inc(x:big):big{^x+1n}'],['main','$go(x:big):big{@y:big=x;~5000{y=step(y)}^y}']]));
 const br=budget.runtime();assert.throws(()=>br.call('main.go','1'),e=>e.details?.code==='BIGINT_LIMIT'&&e.details.frames.length===2);assert.equal(br.call('math.inc','1').value,'2');
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'trash-big-linked-'));
 try{const diskSpec={...spec,modules:Object.fromEntries(Object.entries(spec.modules).map(([k,v])=>[k,{...v,file:k+'.trash'}]))};fs.writeFileSync(path.join(d,'trash.json'),JSON.stringify(diskSpec));for(const [k,v] of sources)fs.writeFileSync(path.join(d,k+'.trash'),v);
 const out=JSON.parse(cp.execFileSync(process.execPath,[path.join(__dirname,'../project.cjs'),path.join(d,'trash.json'),'1'],{encoding:'utf8'}));assert.equal(out.value,(lit-30n).toString());assert.equal(out.valueType,'big');
 }finally{fs.rmSync(d,{recursive:true,force:true})}
 console.log(JSON.stringify({status:'PASS_BIGINT_PROJECT_R3',exactCrossModuleCases:count,perCallArena:true,profile:true,parallel:true,livePatch:true,linkOnly:true,cli:true,sharedMemoryRejected:true}));
})().catch(e=>{console.error(e);process.exit(1)});
