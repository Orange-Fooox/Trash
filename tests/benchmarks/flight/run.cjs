'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict'),{execFileSync,spawn}=require('node:child_process');
const {once}=require('node:events'),T=require('../../../compiler');
const B=process.env.BLOOD||'blood',read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const src=read('flight.trash'),pack=T.verifyPack(src,{autoFuel:true});
const dir=process.env.OUT||fs.mkdtempSync(path.join(os.tmpdir(),'flight-'));
const file=n=>path.join(dir,n),mesh=require('./eagle.cjs')();
function build(){
 for(const [n,s] of Object.entries(require('./translate.cjs')(src)))assert.equal(read(n),s,'run node translate.cjs');
 fs.writeFileSync(file('trash.wasm'),pack.bytes);
 execFileSync(B,['build','flight.w_strip','--target','wasm32-unknown-unknown','--emit','cdylib','--release','--opt','3','-o',file('blood.wasm')],{cwd:__dirname,stdio:'inherit'})
}
const runtime=require('./runtime.cjs');
function load(){
 const layers=JSON.parse(fs.readFileSync(file('layers.json')));
 for(const [i,l] of layers.entries()){
  const b=fs.readFileSync(file('layer'+i+'.bin'));
  l.data=new Int32Array(b.buffer,b.byteOffset,b.length/4)
 }
 return runtime.prepare(layers)
}
function engine(lang,layers){
 const e=runtime.engine(lang,layers,fs.readFileSync(file(lang+'.wasm')),pack.ast.cells,mesh);
 e.buffer=Buffer.from(e.buffer.buffer,e.buffer.byteOffset,e.buffer.byteLength);
 return e
}
const fps=60,frames=600;
function stats(samples){
 const result={};
 for(const [i,k] of ['frame','terrain','poseAndClear','raster','resolve'].entries()){
  const xs=samples.map(s=>s[i]).sort((a,b)=>a-b);
  const round=x=>+x.toFixed(3);
  result[k]={median:round((xs[299]+xs[300])/2),p95:round(xs[569]),mean:round(xs.reduce((a,b)=>a+b,0)/frames)}
 }
 return result
}
function benchmark(a,b){
 const names=['trash','blood'],times={trash:[],blood:[]},engines={trash:a,blood:b};
 const hash=require('node:crypto').createHash('sha256');
 for(let f=-12;f<frames;f++){
  const frame=f<0?-f*47:f;
  for(const key of f&1?names:names.slice().reverse()){
   const sample=engines[key].render(frame);
   if(f>=0)times[key].push(sample)
  }
  assert(a.buffer.equals(b.buffer),'raw pixels disagree at '+frame);
  if(f>=0)hash.update(a.buffer);
  if(f>=0&&(f+1)%100===0)console.error('checked',f+1)
 }
 const report={node:process.version,cpu:os.cpus()[0].model,bloodVersion:execFileSync(B,['--version'],{encoding:'utf8'}).trim(),
  width:1920,height:1080,frames,fps,warmup:12,triangles:mesh.faces.length/4,vertices:mesh.vertices.length/4,
  matchedPixels:1920*1080*frames,rgbaSha256:hash.digest('hex'),wasmBytes:{trash:a.bytes,blood:b.bytes},
  trashMs:stats(times.trash),bloodMs:stats(times.blood)};
 fs.writeFileSync(file('results.json'),JSON.stringify(report,null,2)+'\n');
 fs.writeFileSync(file('samples.csv'),'frame,trashMs,bloodMs\n'+times.trash.map((s,i)=>[i,s[0].toFixed(5),times.blood[i][0].toFixed(5)].join(',')).join('\n')+'\n');
 console.log(JSON.stringify(report,null,2));return report
}
async function movie(a,target,reference){
 const ff=spawn('ffmpeg',['-loglevel','error','-n','-f','rawvideo','-pix_fmt','rgba','-s','1920x1080',
  '-framerate','60','-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709,format=yuv420p',
  '-c:v','libx264','-preset','fast','-crf','15','-threads','6','-colorspace','bt709',
  '-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',target],{stdio:['pipe','ignore','inherit']});
 const hash=require('node:crypto').createHash('sha256');
 const done=once(ff,'close');
 try{
  for(let f=0;f<frames;f++){
   // Export only the Trash module, checking all frames against the measured sequence.
   a.render(f);hash.update(a.buffer);
   await new Promise((ok,fail)=>ff.stdin.write(a.buffer,e=>e?fail(e):ok()));
   if((f+1)%100===0)console.error('encoded',f+1)
  }
 }finally{ff.stdin.end()}
 assert.equal((await done)[0],0);assert.equal(hash.digest('hex'),reference.rgbaSha256)
}
async function main(){
 if(process.argv[2]==='--trash-only'){
  if(!process.env.OUT||!process.argv[3])throw Error('Set OUT and specify a new MP4 path');
  assert.deepEqual(fs.readFileSync(file('trash.wasm')),Buffer.from(pack.bytes));
  const report=JSON.parse(fs.readFileSync(file('results.json')));
  return movie(engine('trash',load()),process.argv[3],report)
 }
 const target=process.argv[2];
 if(!process.env.OUT||!fs.existsSync(file('layers.json')))require('./landscape.cjs').build(dir);
 build();
 const layers=load(),a=engine('trash',layers),b=engine('blood',layers);
 const report=benchmark(a,b);
 if(target)await movie(a,target,report);
}
module.exports={load,engine,build,dir,file,movie};
if(require.main===module)main().finally(()=>{if(!process.env.OUT)fs.rmSync(dir,{recursive:true,force:true})}).catch(e=>{console.error(e);process.exitCode=1});
