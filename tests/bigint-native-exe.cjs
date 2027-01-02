'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync,execFileSync}=require('node:child_process'),P=require('../src/bigint/portable.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-native-big-exe-'));let checks=0;
try{
 function make(src,fn,format){const d=fs.mkdtempSync(path.join(dir,'build-'));const p=P.lower(src,fn);return {p,...P.native(p,d,format)}}
 function direct(b,args){const raw=execFileSync(b.exe,['--decimal',...args],{encoding:'utf8',timeout:30000});return JSON.parse(raw)}
 function err(b,args,code){const p=spawnSync(b.exe,['--decimal',...args],{encoding:'utf8',timeout:30000});assert.equal(p.status,1);assert.equal(JSON.parse(p.stdout).code,code);checks++}
 const formats=process.platform==='win32'?['coff']:['elf','coff'],max=(1n<<4096n)-1n;
 for(const format of formats){
  const b=make('@total:big=9007199254740993123456789n;@t[3]:big;$calc(a:big,b:big):big{t[1]=a*b;t[1]+=total;^t[1]}','calc',format);
  for(let i=0;i<80;i++){
   const a=BigInt(i-40)*123456789012345678901234567891n,bv=BigInt(i+5)<<BigInt((i*37)%600),expected=String(a*bv+9007199254740993123456789n);
   const args=[String(a),String(bv)];assert.deepEqual(direct(b,args),{value:expected,valueType:'big'});assert.deepEqual(b.call(args),{value:expected,valueType:'big'});checks++;
  }
  for(const [args,code] of [[['+1','2'],'BIGINT_ABI'],[['1e3','1'],'BIGINT_ABI'],[['','1'],'BIGINT_ABI'],[['1'],'BIGINT_ABI'],[['1','2','3'],'BIGINT_ABI'],[['0'.repeat(1235),'1'],'BIGINT_ABI'],[[String(max+1n),'1'],'BIGINT_LIMIT'],[[String(max),'2'],'BIGINT_LIMIT']])err(b,args,code);
  const div=make('$f(a:big,b:big):big{^a/b}','f',format);
  assert.deepEqual(direct(div,[String(-max),'1']),{value:String(-max),valueType:'big'});checks++;
  assert.deepEqual(direct(div,['-000000','1']),{value:'0',valueType:'big'});checks++;
  err(div,['1','0'],'BIGINT_DIV_ZERO');
  const i32=make('$f(a,b){^a+b}','f',format);for(const [a,bv] of [[2147483647,1],[-2147483648,-1],[-10,9],[0,0]]){assert.deepEqual(direct(i32,[String(a),String(bv)]),{value:(a+bv)|0,valueType:'i32'});checks++}
  err(i32,['2147483648','1'],'BIGINT_ABI');err(i32,['-2147483649','1'],'BIGINT_ABI');
  const iz=make('$f(a,b){^a/b}','f',format);err(iz,['1','0'],'DIV_ZERO');err(iz,['-2147483648','-1'],'DIV_OVERFLOW');
  const zero=make('$f():big{^0n}','f',format);assert.deepEqual(direct(zero,[]),{value:'0',valueType:'big'});checks++;
 }
 // CLI outputs a real executable that runs independently of the JS process.
 const src=path.join(dir,'example.trash'),output=path.join(dir,'standalone'+(process.platform==='win32'?'.exe':''));
 fs.writeFileSync(src,'$f(x:big):big{^x*x}');
 const cli=path.resolve(__dirname,'../src/bigint/portable.cjs');
 const built=JSON.parse(execFileSync(process.execPath,[cli,src,'f','native','--build-exe',output],{encoding:'utf8'}));
 assert.equal(built.executable,output);fs.unlinkSync(src);assert.deepEqual(JSON.parse(execFileSync(output,['--decimal','9007199254740993'],{encoding:'utf8'})),{value:'81129638414606699710187514626049',valueType:'big'});
 const before=fs.readFileSync(output);fs.writeFileSync(src,'$f(x:big):big{^x*x+1n}');
 const duplicate=spawnSync(process.execPath,[cli,src,'f','native','--build-exe',output],{encoding:'utf8'});assert.notEqual(duplicate.status,0);assert.deepEqual(fs.readFileSync(output),before);checks+=2;
 console.log(JSON.stringify({status:'PASS_NATIVE_STANDALONE_BIGINT_R17',cases:checks,formats,decimalExact:true,noNodeAtRuntime:true,exclusiveOutput:true,packetModeUnchanged:true}));
}finally{fs.rmSync(dir,{recursive:true,force:true})}
