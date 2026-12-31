process.chdir(__dirname);
const fs=require('fs'),T=require('../compiler.js'),{spawnSync}=require('child_process'),assert=require('assert/strict');
const cases=[
 {name:'Сумма 100 начислений',src:'create variable sum with value 0\nrepeat 100 times {increase sum by 7}\nshow sum',rust:'fn main(){let mut s=0;for _ in 0..100{s+=7}println!("{}",s)}'},
 {name:'Условное начисление',src:'let count=17\nlet total=0\nif count>10 {total=count*5} else {total=count*3}\nprint total',rust:'fn main(){let n=17;println!("{}",if n>10{n*5}else{n*3})}'},
 {name:'Вложенный расчёт',src:'let result=0\nrepeat 17 {repeat 19{result=result+4}}\nprint result',rust:'fn main(){let mut n=0;for _ in 0..17{for _ in 0..19{n+=4}}println!("{}",n)}'},
 {name:'Последовательность Фибоначчи',src:'let a=0\nlet b=1\nlet temp=0\nrepeat 20 {temp=a+b; a=b; b=temp}\nprint a\nprint b',rust:'fn main(){let(mut a,mut b)=(0,1);for _ in 0..20{(a,b)=(b,a+b)}println!("{}\\n{}",a,b)}'},
 {name:'Проверки и вывод',src:'let x=0\nlet even=0\nlet odd=0\nrepeat 25{x=x+1; if x%2==0{even=even+x}else{odd=odd+x}}\nprint even\nprint odd',rust:'fn main(){let(mut e,mut o)=(0,0);for x in 1..=25{if x%2==0{e+=x}else{o+=x}}println!("{}\\n{}",e,o)}'}
];
(async()=>{let result=[];for(let i=0;i<cases.length;i++){let c=cases[i],r=T.verifyPack(c.src);const output=(await T.run(r.bytes)).output.join('\n');const p='/tmp/trash02-bench-'+i;fs.writeFileSync(p+'.rs',c.rust);let x=spawnSync(process.env.RUSTC||'rustc',['--crate-name','bench','-O',p+'.rs','-o',p],{encoding:'utf8'});if(x.status!==0)throw Error(x.stderr);let ru=spawnSync(p,[],{encoding:'utf8'});assert.equal(ru.status,0);assert.equal(ru.stdout.trimEnd(),output);result.push({...c,compact:r.compact,output,wasmBytes:r.bytes.length})}fs.writeFileSync('results/benchmark-results.json',JSON.stringify(result,null,2));console.log('5/5 identical output')})().catch(e=>{console.error(e);process.exit(1)})
