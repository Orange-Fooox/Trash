const blobBytes=new WeakMap(),blobTypes=new WeakMap(),blobURLs=new Map(),fileNames=new WeakMap(),fileTimes=new WeakMap();let objectURLBytes=0,objectURLId=0;
const BLOB_LIMIT=1048576,OBJECT_URL_LIMIT=4194304;
function blobData(b){const x=blobBytes.get(b);if(!x)throw TypeError('Illegal Blob invocation');return x}
function blobType(v){v=String(v??'').toLowerCase();return /^[\x20-\x7e]*$/.test(v)?v:''}
function blobPart(p){if(blobBytes.has(p))return blobData(p);if(p instanceof ArrayBuffer)return new Uint8Array(p);if(ArrayBuffer.isView(p))return new Uint8Array(p.buffer,p.byteOffset,p.byteLength);const s=String(p);if(s.length>BLOB_LIMIT)throw RangeError('Blob byte limit');let length=0;for(let i=0;i<s.length;i++){let c=s.codePointAt(i);if(c>65535)i++;length+=c<=127?1:c<=2047?2:c<=65535?3:4;if(length>BLOB_LIMIT)throw RangeError('Blob byte limit')}let out=new Uint8Array(length),n=0;for(let i=0;i<s.length;i++){let c=s.codePointAt(i);if(c>65535)i++;else if(c>=55296&&c<=57343)c=65533;if(c<=127)out[n++]=c;else if(c<=2047){out[n++]=192|(c>>6);out[n++]=128|(c&63)}else if(c<=65535){out[n++]=224|(c>>12);out[n++]=128|((c>>6)&63);out[n++]=128|(c&63)}else{out[n++]=240|(c>>18);out[n++]=128|((c>>12)&63);out[n++]=128|((c>>6)&63);out[n++]=128|(c&63)}}return out}
function blobFromBytes(bytes,type=''){const b=Object.create(Blob.prototype);blobBytes.set(b,bytes);blobTypes.set(b,blobType(type));return b}
class Blob{
 constructor(parts=[],options={}){if(parts==null||typeof parts==='string'||typeof parts[Symbol.iterator]!=='function')throw TypeError('Blob parts must be iterable');let chunks=[],size=0,count=0;for(const p of parts){if(++count>4096)throw RangeError('Blob part limit');const b=blobPart(p);size+=b.byteLength;if(size>BLOB_LIMIT)throw RangeError('Blob byte limit');chunks.push(new Uint8Array(b))}const out=new Uint8Array(size);let i=0;for(const part of chunks){out.set(part,i);i+=part.length}blobBytes.set(this,out);blobTypes.set(this,blobType(options?.type))}
 get size(){return blobData(this).byteLength}get type(){blobData(this);return blobTypes.get(this)}
 slice(start=0,end=this.size,type=''){let b=blobData(this),size=b.length;function pos(v){v=Number(v);if(Number.isNaN(v))v=0;v=Math.trunc(v);return v<0?Math.max(size+v,0):Math.min(v,size)}return blobFromBytes(b.slice(pos(start),Math.max(pos(start),pos(end))),type)}
 async arrayBuffer(){return blobData(this).slice().buffer}
 async bytes(){return blobData(this).slice()}
 async text(){return new TextDecoder().decode(blobData(this))}
 get [Symbol.toStringTag](){return 'Blob'}
}
class File extends Blob{
 constructor(bits,name,options={}){super(bits,options);fileNames.set(this,String(name).slice(0,4096));const n=options?.lastModified===undefined?Date.now():Number(options.lastModified);fileTimes.set(this,Number.isFinite(n)?Math.trunc(n):0)}
 get name(){if(!fileNames.has(this))throw TypeError('Illegal File invocation');return fileNames.get(this)}get lastModified(){if(!fileTimes.has(this))throw TypeError('Illegal File invocation');return fileTimes.get(this)}
 get webkitRelativePath(){return ''}get [Symbol.toStringTag](){return 'File'}
}
Object.defineProperties(URL,{
 createObjectURL:{value(obj){const bytes=blobData(obj);if(blobURLs.size>=64||objectURLBytes+bytes.length>OBJECT_URL_LIMIT)throw RangeError('Object URL budget');const id='blob:'+loc.origin+'/trash-'+(++objectURLId).toString(36)+'-'+Math.random().toString(36).slice(2);blobURLs.set(id,obj);objectURLBytes+=bytes.length;return id}},
 revokeObjectURL:{value(value){const key=String(value),b=blobURLs.get(key);if(b){objectURLBytes-=b.size;blobURLs.delete(key)}}}
});
const formEntries=new WeakMap(),FORM_LIMIT=512;
function formList(f){const x=formEntries.get(f);if(!x)throw TypeError('Illegal FormData invocation');return x}
function formName(v){const s=String(v);if(s.length>4096)throw RangeError('FormData name limit');return s}
function formValue(v,filename){if(blobBytes.has(v)){if(fileNames.has(v)&&filename===undefined)return v;return new File([v],filename===undefined?'blob':String(filename),{type:v.type,lastModified:fileTimes.get(v)??Date.now()})}if(filename!==undefined)throw TypeError('Filename requires Blob');const s=String(v);if(s.length>65536)throw RangeError('FormData value limit');return s}
class FormData{
 constructor(form,submitter){formEntries.set(this,[]);if(form===undefined)return;if(!form||form.tagName!=='FORM')throw TypeError('Expected HTML form');if(submitter!==undefined&&submitter?.closest('form')!==form)throw TypeError('Submitter must belong to form');for(const e of form.querySelectorAll('input,select,textarea,button').slice(0,FORM_LIMIT)){const name=e.name,type=(e.type||'').toLowerCase();if(!name||e.disabled||e.closest('fieldset[disabled]'))continue;if(['checkbox','radio'].includes(type)&&!e.checked)continue;if(['submit','button','reset','image'].includes(type)||e.tagName==='BUTTON'){if(e!==submitter)continue}if(type==='file'){this.append(name,new File([],'',{type:'application/octet-stream'}));continue}if(e.tagName==='SELECT'&&e.hasAttribute('multiple')){for(const option of e.options||[])if(option.selected&&!option.disabled)this.append(name,option.value);continue}let value=e.tagName==='TEXTAREA'?(e.getAttribute('value')??e.textContent):['checkbox','radio'].includes(type)?(e.getAttribute('value')??'on'):e.value;this.append(name,value)}}
 append(name,value,filename){const a=formList(this);if(a.length>=FORM_LIMIT)throw RangeError('FormData entry limit');a.push([formName(name),formValue(value,filename)])}
 set(name,value,filename){const a=formList(this),key=formName(name),p=a.findIndex(x=>x[0]===key),v=formValue(value,filename);if(p<0){if(a.length>=FORM_LIMIT)throw RangeError('FormData entry limit');a.push([key,v])}else{a[p]=[key,v];for(let i=a.length-1;i>p;i--)if(a[i][0]===key)a.splice(i,1)}}
 delete(name){const key=formName(name),a=formList(this);for(let i=a.length-1;i>=0;i--)if(a[i][0]===key)a.splice(i,1)}
 get(name){return formList(this).find(x=>x[0]===formName(name))?.[1]??null}getAll(name){return formList(this).filter(x=>x[0]===formName(name)).map(x=>x[1])}has(name){return formList(this).some(x=>x[0]===formName(name))}
 *entries(){for(const [k,v] of formList(this))yield [k,v]}*keys(){for(const [k] of formList(this))yield k}*values(){for(const [,v] of formList(this))yield v}[Symbol.iterator](){return this.entries()}forEach(fn,thisArg){for(const [k,v] of this)fn.call(thisArg,v,k,this)}
 get [Symbol.toStringTag](){return 'FormData'}
}
