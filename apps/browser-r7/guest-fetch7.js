const headerData=new WeakMap(),requestData=new WeakMap(),responseData=new WeakMap();
function headerName(x){let s=String(x).toLowerCase();if(!/^[!#$%&'*+.^_`|~0-9a-z-]{1,128}$/.test(s))throw TypeError('Invalid header name');return s}
function headerValue(x){let s=String(x).trim();if(/[\0\r\n]/.test(s)||s.length>8192)throw TypeError('Invalid header value');return s}
function headerList(x){const m=headerData.get(x);if(!m)throw TypeError('Illegal Headers invocation');return m}
class Headers{
 constructor(init){headerData.set(this,new Map());if(init==null)return;if(typeof init[Symbol.iterator]==='function'){for(const item of init){if(!Array.isArray(item)&&typeof item?.[Symbol.iterator]!=='function')throw TypeError('Invalid headers');const p=[...item];if(p.length!==2)throw TypeError('Invalid header pair');this.append(p[0],p[1])}}else if(typeof init==='object'){for(const [k,v] of Object.entries(init))this.append(k,v)}else throw TypeError('Invalid headers')}
 append(name,value){let m=headerList(this),k=headerName(name),v=headerValue(value),old=m.get(k);if(m.size>=128&&!m.has(k))throw RangeError('Header budget');if(old!==undefined)v=headerValue(old+', '+v);m.set(k,v)}
 set(name,value){let m=headerList(this),k=headerName(name);if(m.size>=128&&!m.has(k))throw RangeError('Header budget');m.set(k,headerValue(value))}
 get(name){return headerList(this).get(headerName(name))??null}has(name){return headerList(this).has(headerName(name))}delete(name){headerList(this).delete(headerName(name))}
 *entries(){for(const key of [...headerList(this).keys()].sort())yield [key,headerList(this).get(key)]}*keys(){for(const [k] of this)yield k}*values(){for(const [,v] of this)yield v}[Symbol.iterator](){return this.entries()}forEach(fn,thisArg){for(const [k,v] of this)fn.call(thisArg,v,k,this)}
 get [Symbol.toStringTag](){return 'Headers'}
}
function cloneFormData(data){let f=new FormData();for(const [k,v] of data)f.append(k,v);return f}
function bodyState(value,headers){
 let bytes=null,form=null;
 if(value!=null){let type='';if(blobBytes.has(value)){bytes=blobData(value).slice();type=value.type}else if(value instanceof URLSearchParams){bytes=blobPart(value.toString());type='application/x-www-form-urlencoded;charset=UTF-8'}else if(formEntries.has(value)){form=cloneFormData(value);let boundary='----TrashForm'+Math.random().toString(36).slice(2),parts=[];const escaped=x=>String(x).replace(/[\r\n"]/g,c=>c==='\r'?'%0D':c==='\n'?'%0A':'%22');for(const [k,v] of form){const p='--'+boundary+'\r\nContent-Disposition: form-data; name="'+escaped(k)+'"';if(blobBytes.has(v)){parts.push(p+'; filename="'+escaped(v.name)+'"\r\nContent-Type: '+(v.type||'application/octet-stream')+'\r\n\r\n',v,'\r\n')}else parts.push(p+'\r\n\r\n'+v+'\r\n')}parts.push('--'+boundary+'--\r\n');bytes=blobData(new Blob(parts));type='multipart/form-data; boundary='+boundary}else if(value instanceof ArrayBuffer||ArrayBuffer.isView(value)){const b=blobPart(value);if(b.length>BLOB_LIMIT)throw RangeError('Body byte limit');bytes=b.slice()}else{bytes=blobPart(String(value));type='text/plain;charset=UTF-8'}if(type&&!headers.has('content-type'))headers.set('content-type',type)}
 return {bytes,used:false,form};
}
function consume(s){if(s.used)throw TypeError('Body already consumed');s.used=s.bytes!==null;return s.bytes??new Uint8Array()}
function cloneState(s){if(s.used)throw TypeError('Body already consumed');return {bytes:s.bytes?.slice()??null,used:false,form:s.form?cloneFormData(s.form):null}}
function methods(ctor,states){Object.defineProperties(ctor.prototype,{bodyUsed:{get(){return states.get(this).body.used}},arrayBuffer:{value:async function(){return consume(states.get(this).body).slice().buffer}},bytes:{value:async function(){return consume(states.get(this).body).slice()}},text:{value:async function(){return new TextDecoder().decode(consume(states.get(this).body))}},json:{value:async function(){return JSON.parse(await this.text())}},blob:{value:async function(){return blobFromBytes(consume(states.get(this).body).slice(),this.headers.get('content-type')||'')}},formData:{value:async function(){const s=states.get(this).body;if(s.form){consume(s);return cloneFormData(s.form)}const type=this.headers.get('content-type')||'';if(!type.toLowerCase().startsWith('application/x-www-form-urlencoded'))throw TypeError('Unsupported form body type');let f=new FormData();for(const [k,v] of new URLSearchParams(await this.text()))f.append(k,v);return f}}})}
const NORMAL_METHODS=['DELETE','GET','HEAD','OPTIONS','POST','PUT'];
class Request{
 constructor(input,init={}){let old=requestData.get(input),url=old?.url??new URL(String(input),document.baseURI).href,method=String(init.method??old?.method??'GET');if(!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(method)||['CONNECT','TRACE','TRACK'].includes(method.toUpperCase()))throw TypeError('Invalid request method');if(NORMAL_METHODS.includes(method.toUpperCase()))method=method.toUpperCase();const u=new URL(url);if(u.username||u.password)throw TypeError('Credential URL not supported');u.hash='';url=u.href;const headers=new Headers(init.headers??old?.headers),body=init.body!==undefined?bodyState(init.body,headers):old?cloneState(old.body):bodyState(null,headers);if(['GET','HEAD'].includes(method)&&body.bytes!==null)throw TypeError('GET/HEAD body prohibited');
 const signal=init.signal??old?.signal??new AbortController().signal;if(!(signal instanceof AbortSignal))throw TypeError('Invalid AbortSignal');
 requestData.set(this,{url,method,headers,body,signal,credentials:String(init.credentials??old?.credentials??'same-origin'),mode:String(init.mode??old?.mode??'cors'),cache:String(init.cache??old?.cache??'default'),redirect:String(init.redirect??old?.redirect??'follow'),referrer:String(init.referrer??old?.referrer??'about:client'),referrerPolicy:String(init.referrerPolicy??old?.referrerPolicy??''),integrity:String(init.integrity??old?.integrity??''),keepalive:!!(init.keepalive??old?.keepalive)});
 }
 clone(){const old=requestData.get(this),r=Object.create(Request.prototype);requestData.set(r,{...old,headers:new Headers(old.headers),body:cloneState(old.body)});return r}
 get destination(){return ''}get [Symbol.toStringTag](){return 'Request'}
}
for(const k of ['url','method','headers','signal','credentials','mode','cache','redirect','referrer','referrerPolicy','integrity','keepalive'])Object.defineProperty(Request.prototype,k,{get(){return requestData.get(this)[k]}});
methods(Request,requestData);
class Response{
 constructor(body=null,init={}){const status=Number(init.status??200),statusText=String(init.statusText??'');if(!Number.isInteger(status)||status<200||status>599||/[\r\n]/.test(statusText))throw RangeError('Invalid response status');if([204,205,304].includes(status)&&body!==null)throw TypeError('Status forbids response body');const headers=new Headers(init.headers);responseData.set(this,{status,statusText,headers,body:bodyState(body,headers),url:'',type:'default',redirected:false})}
 clone(){const old=responseData.get(this),r=Object.create(Response.prototype);responseData.set(r,{...old,headers:new Headers(old.headers),body:cloneState(old.body)});return r}
 get ok(){return this.status>=200&&this.status<=299}
 static error(){const r=new Response();Object.assign(responseData.get(r),{status:0,type:'error'});return r}
 static redirect(url,status=302){if(![301,302,303,307,308].includes(status))throw RangeError('Invalid redirect status');return new Response(null,{status,headers:{location:new URL(url,document.baseURI).href}})}
 static json(data,init={}){const headers=new Headers(init.headers);if(!headers.has('content-type'))headers.set('content-type','application/json');return new Response(JSON.stringify(data),{...init,headers})}
 get [Symbol.toStringTag](){return 'Response'}
}
for(const k of ['status','statusText','headers','url','type','redirected'])Object.defineProperty(Response.prototype,k,{get(){return responseData.get(this)[k]}});
methods(Response,responseData);
function fetchedResponse(url,status,body){let r=new Response(body,{status});responseData.get(r).url=url;responseData.get(r).type='basic';responseData.get(r).headers.delete('content-type');return r}
function blobResponse(url){const b=blobURLs.get(url);if(!b)throw Error('Unknown or revoked object URL');const headers=new Headers({'content-length':String(b.size)});if(b.type)headers.set('content-type',b.type);const r=new Response(b,{status:200,headers});Object.assign(responseData.get(r),{url,type:'basic'});return r}
