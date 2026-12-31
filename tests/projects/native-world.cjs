'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {reference}=require('../../examples/native-world/reference.cjs');
const {build}=require('../../examples/native-world/build.cjs');
const {inspect}=require('../../examples/native-world/inspect.cjs');
async function main() {
  const oracle=await reference(true);
  assert.deepEqual(oracle.hits,[16643,12257,8694,6842]);
  assert.deepEqual(oracle.histogram,[420789,558619,50729,10837,3632,3970]);
  assert.equal(oracle.calls,14078);
  assert.equal(oracle.steps,31858246);
  assert.equal(oracle.records.length,10);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trash-native-world-'));
  try {
    for(const format of ['linux','ms_abi']) {
      const exe=path.join(dir,format),dest=exe+'.bin';
      build(exe,format,oracle);
      const report=execFileSync(exe,['--dump',dest],{encoding:'utf8',timeout:30000});
      assert.match(report,/PASS/);
      const data=fs.readFileSync(dest);
      let offset=0;
      for(const [i,record] of oracle.records.entries()) {
        const actual=data.subarray(offset,offset+record.length);
        assert.equal(actual.length,record.length);
        if (!record.equals(actual)) {
          for(let j=0;j<record.length;j+=4) {
            const a=actual.readInt32LE(j),b=record.readInt32LE(j);
            assert.equal(a,b,format+' snapshot '+Math.floor(i/2)+' '+(i%2?'array':'trace')+' word '+j/4+': '+a+' vs '+b);
          }
        }
        offset+=record.length;
      }
      assert.equal(offset,data.length);
      if(format==='linux') {
        const html=path.join(dir,'world.html');
        await inspect(dest,html);
        const doc=fs.readFileSync(html,'utf8');
        const runs=Buffer.from(doc.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64');
        let count=0;
        const last=data.length-4*1048576;
        for(let i=0;i<runs.length;i+=2) {
          for(let n=0;n<runs[i];n++) {
            assert.equal(runs[i+1],data.readInt32LE(last+4*count++));
          }
        }
        assert.equal(count,1048576);
        const fd=fs.openSync(dest,'r+');
        try {fs.writeSync(fd,Buffer.from([data[0]^1]),0,1,0)}
        finally {fs.closeSync(fd)}
        await assert.rejects(inspect(dest,html+'.invalid'),/mismatch/);
        assert(!fs.existsSync(html+'.invalid'));
        console.log('PASS viewer matches all 1048576 blocks and rejects a modified trace');
      }
      console.log('PASS',format,oracle.calls,'calls with exact fuel and results, 5 array snapshots,',offset,'bytes');
    }
  } finally {fs.rmSync(dir,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
