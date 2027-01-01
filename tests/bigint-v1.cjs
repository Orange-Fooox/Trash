'use strict';
const assert=require('node:assert/strict'),T=require('../compiler'),{request}=require('../trash-cli.cjs');
(async()=>{
 let seed=0x9e3779b97f4a7c15n;const rand=()=>{seed=BigInt.asUintN(512,seed*6364136223846793005n+1442695040888963407n);return seed};
 const lits=x=>x<0n?'(-'+(-x)+'n)':x+'n';let cases=0;
 for(let i=0;i<96;i++){
  const a=rand()*(i%2?-1n:1n),b=rand()*(i%3?-1n:1n)||1n;
  const expected=[a+b,a-b,a*b,a/b,a%b,BigInt(a===b),BigInt(a!==b),BigInt(a<b),BigInt(a>b),BigInt(a<=b),BigInt(a>=b)].map(String);
  const source=['+','-','*','/','%','==','!=','<','>','<=','>='].map(op=>'>'+lits(a)+op+lits(b)).join(';');
  for(const options of [{},{autoFuel:true}]){const compiled=T.verifyPack(source,options);assert.deepEqual((await T.run(compiled.bytes)).output,expected);cases+=expected.length}
 }
 const program='@x:big=9007199254740993123456789n; x+=1n; >x; ~5{x*=10n};>x; >-7n/3n;>-7n%3n; >1.5;>21';
 const v=T.verifyPack(program);assert.deepEqual((await T.run(v.bytes)).output,['9007199254740993123456790','900719925474099312345679000000','-2','-1','1.5','21']);
 const rt=await T.createRuntime(T.compile('$pow(k){@x:big=1n;~k{x*=10n};>x;^0}').bytes);for(let n of [0,5,50,100,100])assert.deepEqual(rt.call('pow',n).output,[(10n**BigInt(n)).toString()]);
 for(const source of ['>1n+1','>1n+1.0','>1n&&2n','>!2n','@a[2]:big','@x:big=1','@x:i32=1n','$f(a:big){^0}','$f():big{^1n}','@x:big=1n;$f(){>x;^0}',`>${'9'.repeat(1235)}n`])assert.throws(()=>T.compile(source),source);
 for(const source of ['>1n/0n','>1n%0n'])await assert.rejects(T.run(T.compile(source).bytes),e=>e.details?.code==='BIGINT_DIV_ZERO');
 const huge=(1n<<4095n).toString();assert.deepEqual((await T.run(T.compile('>'+huge+'n').bytes)).output,[huge]);assert.throws(()=>T.compile('>'+(1n<<4096n)+'n'),e=>e.details?.code==='BIGINT_LIMIT');await assert.rejects(T.run(T.compile('>'+huge+'n*2n').bytes),e=>e.details?.code==='BIGINT_LIMIT');
 const exhausted='@x:big=0n;~10000{x+=1n};>x';await assert.rejects(T.run(T.compile(exhausted).bytes),e=>e.details?.code==='BIGINT_LIMIT');
 assert.throws(()=>T.compile('$f(){>1n;^0}',{project:true}),/BigInt/);
 const {compileObject,compileCheckedObject}=require('../x64.cjs');for(let fn of [compileObject,compileCheckedObject])assert.throws(()=>fn('$f(){@x:big=1n;^0}','f','elf'),/BigInt|Unsupported/);
 const old=T.compile('>1;>2.5').bytes;assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(old)).map(x=>x.name),['number','text','number_f64']);
 const cli=await request({action:'run',source:'>9007199254740993123456789n+1n'});assert.deepEqual(cli.output,['9007199254740993123456790']);assert(JSON.stringify(cli).includes('9007199254740993123456790'));
 console.log(JSON.stringify({status:'PASS_BIGINT_V1',exactOracleComparisons:cases,bigintBits:4096,typedScopes:true,divisionZero:true,resourceGuards:true,oldABI:true,cli:true,projectNativeRejected:true}));
})().catch(e=>{console.error(e);process.exit(1)});
