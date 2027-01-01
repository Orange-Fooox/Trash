'use strict';
// Trusted process startup configuration. Request JSON does not override it.
const T=require('../compiler.js');
const options={
 'max-source-units':['sourceUnits','TRASH_MAX_SOURCE_UNITS'],
 'max-lexer-tokens':['lexerTokens','TRASH_MAX_LEXER_TOKENS'],
 'max-functions':['functions','TRASH_MAX_FUNCTIONS'],
 'max-steps':['maxSteps','TRASH_MAX_STEPS']
};
function number(value,key){
 if(typeof value!=='string'||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))
  throw new T.TrashError(null,'Invalid --'+key,{code:'LIMIT_CONFIG',limit:options[key][0]});
 return Number(value)
}
function hostPolicy(argv=[],env=process.env){
 const values={},seen=new Set();
 for(const [flag,[key,name]] of Object.entries(options))if(env[name]!==undefined)
  values[key]=number(env[name],flag);
 for(let i=0;i<argv.length;i++){
  if(!argv[i].startsWith('--'))continue;
  const [flag,raw]=argv[i].slice(2).split(/=(.*)/s);
  if(!Object.hasOwn(options,flag))continue;
  if(seen.has(flag))throw new T.TrashError(null,'Repeated --'+flag,{code:'LIMIT_CONFIG',limit:options[flag][0]});
  seen.add(flag);values[options[flag][0]]=number(raw??argv[++i],flag)
 }
 const {maxSteps=T.DEFAULT_STEPS,...limits}=values;
 if(!Number.isSafeInteger(maxSteps)||maxSteps<1||maxSteps>T.MAX_STEPS)
  throw new T.TrashError(null,'Invalid --max-steps (1..'+T.MAX_STEPS+')',{code:'LIMIT_CONFIG',limit:'maxSteps',hardMaximum:T.MAX_STEPS});
 const compile=Object.freeze(T.normalizeLimits(limits));
 // Preserve default transport bound. Larger source caps permit bigger normal
 // JSON documents, but the tokenizer/request transport retains a 200k ceiling.
 const wireUnits=Math.max(100000,Math.min(200000,compile.sourceUnits*2+20000));
 return Object.freeze({limits:compile,maxSteps,wireUnits})
}
function addWarnings(result,warnings){
 const filtered=warnings.filter(Boolean);
 return filtered.length?{...result,warnings:filtered}:result
}
function startupError(e){
 console.error(JSON.stringify({error:{message:e.message,line:e.line??null,column:e.column??null,...e.details}}));
 process.exitCode=2
}
module.exports={hostPolicy,addWarnings,startupError};
