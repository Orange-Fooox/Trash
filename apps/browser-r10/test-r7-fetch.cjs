'use strict';
const assert=require('node:assert/strict'),{createRealm}=require('./realm.cjs'),{parseHTML,content}=require('./dom.cjs');
(async()=>{let hostCalls=[];const r=await createRealm(parseHTML('<html><body><output id="result">pending</output></body></html>'),'https://example.org/path',[`
(async()=>{
 const h=new Headers([['X-Test','a'],['x-test','b']]);h.set('Content-Type','text/test');if(h.get('X-TEST')!=='a, b'||[...h.keys()].join(',')!=='content-type,x-test')throw Error('header normalization');h.delete('x-test');if(h.has('X-Test'))throw Error('header delete');
 const req=new Request('/ok?q=1#frag');if(req.url!=='https://example.org/ok?q=1'||req.method!=='GET'||req.clone().url!==req.url)throw Error('request url/clone');
 const json=Response.json({x:3});if(json.headers.get('Content-Type')!=='application/json'||(await json.clone().json()).x!==3||json.bodyUsed)throw Error('response clone');
 if(await json.text()!=='{"x":3}'||!json.bodyUsed)throw Error('response consume');let blocked=false;try{await json.json()}catch{blocked=true}if(!blocked)throw Error('consumed response reused');
 const params=new URLSearchParams([['a','hello world'],['a','again']]);const post=new Request('/post',{method:'post',body:params});if(post.method!=='POST'||(await post.clone().formData()).getAll('a').join(',')!=='hello world,again'||post.bodyUsed)throw Error('request body');
 let d=new FormData();d.append('a',new File(['sample'],'x.txt',{type:'text/plain'}));const multipart=new Request('/upload',{method:'POST',body:d});if(!multipart.headers.get('content-type').startsWith('multipart/form-data; boundary=')||(await multipart.clone().formData()).get('a').name!=='x.txt'||!(await multipart.text()).includes('sample'))throw Error('multipart');
 for(const x of [post,new Request('/secret',{credentials:'include'}),new Request('/secret',{headers:{Authorization:'secret'}}),new Request('https://evil.test/')]){let denied=false;try{await fetch(x)}catch{denied=true}if(!denied)throw Error('host security denied request was allowed')}
 const originalFetch=fetch;window.fetch=(...args)=>originalFetch(...args);let wrappedDenied=false;try{await fetch('https://evil.test/wrapped')}catch{wrappedDenied=true}if(!wrappedDenied)throw Error('wrapped fetch escaped host gate');const response=await fetch(req);if(!(response instanceof Response)||response.url!==req.url||!(await response.json()).ok)throw Error('bridge Response');
 const ctl=new AbortController();ctl.abort();let denied=false;try{await fetch(new Request('/cancel',{signal:ctl.signal}))}catch{denied=true}if(!denied)throw Error('aborted request allowed');
 document.getElementById('result').textContent='PASS';
})().catch(e=>document.getElementById('result').textContent='FAIL:'+e.message);
`],async u=>{hostCalls.push(u);return '{"ok":true}'});
 try{assert.equal(content(r.initial.root.children[0].children[0]),'PASS');assert.deepEqual(hostCalls,['https://example.org/ok?q=1']);assert.deepEqual(r.errors,[]);console.log('PASS Headers normalization, Request method/clone/body, Response consumption/clone, multipart, actual GET response, POST/credentials/custom headers/cross-origin/abort denial');}finally{r.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
