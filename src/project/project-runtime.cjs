'use strict';
const T=require('../../compiler.js');
const fail=message=>{throw Error(message)};
function target(s){
 const a=typeof s==='string'?s.split('.'):[];
 if(a.length!==2||!a[0]||!a[1])fail('Expected module.function');
 return a
}
function runtime(items,entry,maxSteps,profiler,state){
  if(!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>50000)fail('Expected 1..50000 steps');
  const instances=state?.instances??new Map(),groups=new Map();
  const big=T.createBigArena();
  const fuel=new WebAssembly.Global({value:'i32',mutable:true},0);
  let output=[],length=0,trace=[];
  function push(value){
   const s=Object.is(value,-0)?'-0':String(value);length+=s.length;
   if(output.length>=3000||length>65536)fail('Output limit');
   output.push(s)
  }
  function link(name){
   if(instances.has(name))return instances.get(name);
   const item=items.get(name),imports=Object.create(null);
   for(const dep of item.links){
    const fn=link(dep.from)[dep.symbol];
    imports[dep.name]=function trashImport(...args){
     try{return fn(...args)}
     catch(err){trace.push({name:dep.from,bytes:items.get(dep.from).bytes});throw err}
    }
   }
   const text=(p,n)=>{
    if(p<0||n<0||n>65536||p+n>ex.memory.buffer.byteLength)fail('Invalid string');
    push(Buffer.from(ex.memory.buffer,p,n).toString('utf8'))
   };
   let mod=item.module;
   const trash={fuel,number:push,number_f64:push,text,...big.imports(()=>ex.memory.buffer,push)};
   if(item.memoryGroup){
    const n=Math.max(1,Math.ceil(item.cells*4/65536));
    if(!groups.has(item.memoryGroup))groups.set(item.memoryGroup,new WebAssembly.Memory({initial:n,maximum:n}));
    trash.memory=groups.get(item.memoryGroup)
   }
   if(profiler){
    mod=new WebAssembly.Module(T.compile(item.source,{project:true,memoryGroup:item.memoryGroup,links:item.links,skipCompact:true,profile:true}).bytes);
    trash.trace=profiler.bind(name,item.functions,fuel)
   }
   const ex=new WebAssembly.Instance(mod,{link:imports,trash}).exports;
   instances.set(name,ex);return ex
  }
  if(state?.prelink)for(const call of state.prelink)link(target(call.fn)[0]);
  // Copy only declared arrays. Static strings are owned by the new module.
  if(state?.previous){
   for(const [name,old] of state.previous){
    const length=items.get(name).cells*4;
    const ex=link(name);
    new Uint8Array(ex.memory.buffer,0,length).set(new Uint8Array(old.memory.buffer,0,length))
   }
   delete state.previous
  }
  return {slice(qualified,start,count){
   const [name,array]=target(qualified),item=items.get(name);
   if(!item?.layout)fail('Unknown module or layout');
   const row=JSON.parse(item.layout).find(x=>x[0]===array);
   if(!row||!Number.isInteger(start)||!Number.isInteger(count)||start<0||count<0||start>row[2]-count)
    fail('Invalid slice');
   if(row[3]==='big')fail('BigInt: raw slice недоступен; используй типизированную функцию');
   const type=row[3]==='f64'?Float64Array:row[3]==='f32'?Float32Array:Int32Array;
   return new type(link(name).memory.buffer,row[1]+type.BYTES_PER_ELEMENT*start,count)
  },call(qualified=entry,...args){
   const [module,fn]=target(qualified),sig=items.get(module)?.functions.get(fn);
   if(!sig)fail('Unknown export: '+qualified);
   if(args.length!==sig.params.length||args.some((x,i)=>sig.params[i]!=='big'&&(!Number.isFinite(x)||
    (sig.params[i]==='i32'&&(!Number.isInteger(x)||x<-2147483648||x>2147483647)))))fail('Invalid arguments');
   const ex=link(module);
   output=[];length=0;trace=[];fuel.value=maxSteps;big.reset();
   let value;
   try{value=ex[fn](...args.map((x,i)=>sig.params[i]==='big'?big.argument(x,'big'):x));if(sig.result==='big')value=big.get(value).toString()}catch(e){trace.push({name:module,bytes:items.get(module).bytes});
    throw T.locate(e,null,fuel.value<0?maxSteps:0,trace)}
   return {value,output,steps:maxSteps-fuel.value,...(sig.result==='big'?{valueType:'big'}:{})}
  }}
}
module.exports={runtime,target};
