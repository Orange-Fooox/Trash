'use strict';
const assert=require('node:assert/strict');
const {createRealm}=require('./realm.cjs'),{parseHTML,content}=require('./dom.cjs');
(async()=>{let network=0;const r=await createRealm(parseHTML('<html><body><form id="f"><input name="user" value="val"><input name="yes" type="checkbox" checked><input name="no" type="checkbox"><input name="off" disabled><select name="s"><option value="x" selected>x</option></select></form><output id="result">pending</output></body></html>'),'https://example.org/',[`
(async()=>{
 const a=new Uint8Array([0,255,65]),b=new Blob(['Привет ',a],{type:'Text/Plain'});a[0]=42;
 if(b.size!==16||b.type!=='text/plain')throw Error('blob size/type '+b.size);
 const tail=new Uint8Array(await b.slice(-3).arrayBuffer());if([...tail].join()!=='0,255,65')throw Error('blob copied input');
 const t=new Blob(['one','я']);if(await t.text()!=='oneя')throw Error('utf8 blob');
 const f=new File([t],'a.txt',{type:'text/plain',lastModified:123});if(f.name!=='a.txt'||f.lastModified!==123||f.size!==5)throw Error('file');
 const data=new FormData(document.getElementById('f'));if(data.get('user')!=='val'||data.get('yes')!=='on'||data.has('no')||data.has('off')||data.get('s')!=='x')throw Error('form successful controls '+JSON.stringify([...data]));
 data.append('user','duplicate');data.set('user','new');data.append('file',f,'b.txt');if(data.getAll('user').length!==1||data.get('file').name!=='b.txt'||await data.get('file').text()!=='oneя')throw Error('form file');
 const url=URL.createObjectURL(f);if(!url.startsWith('blob:https://example.org/'))throw Error('object URL');
 const response=await fetch(url);if(await response.clone().text()!=='oneя'||(await response.arrayBuffer()).byteLength!==5||response.headers.get('content-type')!=='text/plain')throw Error('local fetch blob');
 URL.revokeObjectURL(url);let denied=false;try{await fetch(url)}catch{denied=true}if(!denied)throw Error('revoke');
 denied=false;try{await fetch('blob:https://other.test/no')}catch{denied=true}if(!denied)throw Error('foreign objectURL');
 denied=false;try{new Blob([new Uint8Array(1048577)])}catch{denied=true}if(!denied)throw Error('blob cap failed');
 denied=false;try{await fetch('https://internal.test/no')}catch{denied=true}if(!denied)throw Error('cross origin leak');
 document.getElementById('result').textContent='PASS';
})().catch(e=>document.getElementById('result').textContent='FAIL:'+e.message);
`],async()=>{network++;return 'unexpected'});
try{const o=r.initial.root.children[0].children[0].children[1];assert.equal(content(o),'PASS');assert.equal(network,0);assert.deepEqual(r.errors,[]);console.log('PASS Blob bytes/copy/type/slice UTF-8, File metadata, FormData controls/files, object URL local fetch/revoke/foreign deny/byte cap, cross-origin host blocked')}finally{r.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
