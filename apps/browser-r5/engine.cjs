'use strict';
const fs=require('node:fs'), path=require('node:path');
const LIMIT=262144, RECORDS=220000;
function str(a,b,n){if(!Number.isInteger(b)||!Number.isInteger(n)||b<0||n<0||b+n>a.length)return '';let s='';for(let i=b;i<b+n;i+=4096)s+=String.fromCodePoint(...a.subarray(i,Math.min(b+n,i+4096)));return s}
function decodeAttr(s){return s.replace(/&(?:amp|quot|apos|lt|gt|nbsp|#\d+|#x[0-9a-f]+);/gi,m=>{const x=m.slice(1,-1).toLowerCase();const k={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};if(x in k)return k[x];let n=x[1]==='x'?parseInt(x.slice(2),16):Number(x.slice(1));return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'\ufffd'})}
async function makeEngine(bytes=Buffer.from(fs.readFileSync(path.join(__dirname,'engine.wasm.b64'),'utf8').trim(),'base64')){
 const r=await WebAssembly.instantiate(bytes,{trash:{number(){throw Error('Unexpected output')},text(){throw Error('Unexpected output')}}}),e=r.instance.exports;
 return function render(html,cols=80){if(typeof html!=='string')throw Error('HTML required');
 const mem=new Int32Array(e.memory.buffer);let n=0;for(const c of html){if(n===LIMIT)break;mem[n++]=c.codePointAt(0)}
 e.__fuel.value=100_000_000;const count=e.layout(n,Math.max(16,Math.min(512,Math.floor(cols))));if(count<0||count>20000)throw Error('Layout rejected input');
 const src=mem.subarray(0,LIMIT),words=mem.subarray(LIMIT,LIMIT*2),r=mem.subarray(LIMIT*2,LIMIT*2+RECORDS),runs=[];
 for(let i=0;i<count;i++){const o=i*11;let [x,y,start,len,style,scale,hrefStart,hrefLen,fg,bg,node]=r.subarray(o,o+11);if(x<0||y<0||len<=0||start+len>LIMIT||scale<=0||scale>2)throw Error('Invalid layout record');runs.push({x,y,text:str(words,start,len),style,scale,fg,bg,node,href:hrefLen?decodeAttr(str(src,hrefStart,hrefLen)):''})}
 return {title:decodeAttr(str(src,e.title_start(),e.title_len())).slice(0,300),height:e.height(),truncated:!!e.truncated()||n===LIMIT,runs};
 };
}
module.exports={makeEngine,decodeAttr};
