const fs=require('fs'),assert=require('assert/strict'),T=require('../compiler'),cp=require('child_process');
const dir=__dirname+'/benchmarks/chess/compact-equivalent';const cells=T.parse(fs.readFileSync(__dirname+'/../games/chess/chess.trash','utf8')).cells, size=cells*4;
async function wasmEngine(kind){
 if(kind==='trash'){const x=await T.createRuntime(fs.readFileSync(__dirname+'/../games/chess/chess.wasm'));return {c:(...a)=>x.call(...a).value,snap:()=>new Uint8Array(x.exports.memory.buffer).slice(0,size),restore:b=>new Uint8Array(x.exports.memory.buffer).set(b)}}
 const {instance:i}=await WebAssembly.instantiate(fs.readFileSync(dir+'/'+kind+'.wasm'),{}),e=i.exports;e.__wasm_call_ctors?.();let ptr=kind==='rust'?e.alloc_mem():e.blood_alloc(size,16);assert(ptr>0,kind+' memory pointer');return {c:(name,...a)=>e[name](ptr,cells,...a),snap:()=>new Uint8Array(e.memory.buffer,ptr,size).slice(),restore:b=>new Uint8Array(e.memory.buffer,ptr,size).set(b)}
}
const sq=s=>'abcdefgh'.indexOf(s[0])+8*(+s[1]-1);
function run(engine,deep){
 const {c,snap,restore}=engine, results=[];
 function move(a,b,p=5){return c('play',sq(a),sq(b),p)}
 function mvs(){let out=[],side=c('turn');for(let i=0;i<64;i++){let piece=c('square',i);if(Math.sign(piece)!==side)continue;for(let j=0;j<64;j++){for(const p of Math.abs(piece)===1&&(j<8||j>=56)?[2,3,4,5]:[5])if(c('legal',i,j,p))out.push([i,j,p])}}return out}
 function perft(d){if(d===0)return 1;const m=mvs();if(d===1)return m.length;const b=snap();let n=0;for(let v of m){assert.equal(c('play',...v),1);n+=perft(d-1);restore(b)}return n}
 c('reset');results.push(c('status'),mvs().length,perft(2));if(deep)results.push(perft(3));c('reset');
 results.push(move('f2','f3'),move('e7','e5'),move('g2','g4'),move('d8','h4'),c('status'),mvs().length);
 c('reset');results.push(move('e2','e4'),move('a7','a6'),move('e4','e5'),move('d7','d5'),move('e5','d6'),c('square',sq('d5')),c('square',sq('d6')));
 c('clear_position',1);for(let [s,p] of Object.entries({e1:6,a1:4,h1:4,e8:-6}))c('set_square',sq(s),p);c('set_info',1,1);c('set_info',2,1);results.push(c('legal',sq('e1'),sq('c1'),5),move('e1','g1'),c('square',sq('g1')),c('square',sq('f1')));
 c('clear_position',1);for(let [s,p] of Object.entries({e1:6,e8:-6,a7:1}))c('set_square',sq(s),p);results.push(move('a7','a8',2),c('square',sq('a8')));
 c('clear_position',-1);for(let [s,p] of Object.entries({a8:-6,c6:6,b6:5}))c('set_square',sq(s),p);results.push(c('status'));
 c('reset');let seed=1701;for(let k=0;k<40;k++){let moves=mvs();if(!moves.length)break;seed=(Math.imul(seed,1664525)+1013904223)>>>0;let m=moves[seed%moves.length];results.push(...m,c('play',...m),c('status'));for(let i=0;i<64;i++)results.push(c('square',i))}
 return results
}
module.exports={run};
if(require.main===module)(async()=>{let data={},med={};for(const name of ['trash','rust','blood']){let engine=await wasmEngine(name),start=performance.now();let res=run(engine,true);data[name]=res;med[name]=performance.now()-start;console.log(name,'perft',res.slice(0,4),'full result count',res.length,'ms',med[name].toFixed(1))};assert.deepEqual(data.trash,data.rust);assert.deepEqual(data.trash,data.blood);assert.deepEqual(data.trash.slice(0,4),[0,20,400,8902]);
fs.writeFileSync(dir+'/wasm-equivalence.json',JSON.stringify({passed:true,results:data.trash,timingsMs:med},null,2));console.log('3 WASM engines exact match')})().catch(e=>{console.error(e);process.exit(1)})
