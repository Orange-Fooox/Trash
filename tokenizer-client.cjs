'use strict';
const {spawn}=require('node:child_process'),readline=require('node:readline'),path=require('node:path');
let child=null,pending=new Map(),seq=0,mode='hf';
function configure(m){if(!['hf','tiktoken'].includes(m))throw Error('Tokenizer backend: hf or tiktoken');if(child)throw Error('Tokenizer already active');mode=m}
function start(){
 child=spawn(process.env.TRASH_TOKENIZER_PYTHON||'python3',[path.join(__dirname,'tokenizer_backend.py'),mode],{stdio:['pipe','pipe','ignore'],env:{...process.env,RAYON_NUM_THREADS:process.env.RAYON_NUM_THREADS||'4'}});
 const c=child;const rl=readline.createInterface({input:c.stdout,crlfDelay:Infinity});
 function fail(e){if(child===c)child=null;for(const p of pending.values()){clearTimeout(p.timer);p.reject(e)}pending.clear()}
 c.on('error',fail);c.on('close',()=>fail(Error('Tokenizer process stopped')));
 rl.on('line',line=>{let q;try{q=JSON.parse(line)}catch{return}const p=pending.get(q.id);if(!p)return;pending.delete(q.id);clearTimeout(p.timer);q.error?p.reject(Error(q.error)):p.resolve(q)})
}
function count(texts){if(!child)start();const id=++seq,c=child;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(Error('Tokenizer timed out'));c.kill()},15000);pending.set(id,{resolve,reject,timer});c.stdin.write(JSON.stringify({id,texts})+'\n',err=>{if(err){pending.delete(id);clearTimeout(timer);reject(err)}})})}
function close(){if(child)child.stdin.end()}
module.exports={count,configure,close};
