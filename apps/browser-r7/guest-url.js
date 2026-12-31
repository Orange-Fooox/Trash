class URLSearchParams{
  constructor(init=''){this._pairs=[];this._change=null;if(typeof init==='string'){let s=init.replace(/^\?/,'');for(let part of s.split('&'))if(part){let i=part.indexOf('=');this._pairs.push([this._decode(i<0?part:part.slice(0,i)),this._decode(i<0?'':part.slice(i+1))])}}else if(init instanceof URLSearchParams)this._pairs=init._pairs.map(p=>[...p]);else if(init&&typeof init[Symbol.iterator]==='function'){for(const p of init){let a=[...p];if(a.length!==2)throw TypeError('Expected pair');this._pairs.push(a.map(String))}}else if(init&&typeof init==='object')for(const [k,v] of Object.entries(init))this._pairs.push([k,String(v)])}
  _decode(s){s=s.replace(/\+/g,' ');try{return decodeURIComponent(s)}catch{return s}}
  _encode(s){return encodeURIComponent(s).replace(/%20/g,'+').replace(/[!'()~]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())}
  _notify(){if(this._change)this._change(this.toString())}
  append(k,v){this._pairs.push([String(k),String(v)]);this._notify()}
  delete(k,v){k=String(k);this._pairs=this._pairs.filter(p=>p[0]!==k||(v!==undefined&&p[1]!==String(v)));this._notify()}
  get(k){return this._pairs.find(p=>p[0]===String(k))?.[1]??null}
  getAll(k){return this._pairs.filter(p=>p[0]===String(k)).map(p=>p[1])}
  has(k,v){return this._pairs.some(p=>p[0]===String(k)&&(v===undefined||p[1]===String(v)))}
  set(k,v){k=String(k);v=String(v);let i=this._pairs.findIndex(p=>p[0]===k);if(i<0)this._pairs.push([k,v]);else{this._pairs[i][1]=v;this._pairs=this._pairs.filter((p,j)=>j===i||p[0]!==k)}this._notify()}
  sort(){this._pairs.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);this._notify()}
  get size(){return this._pairs.length}
  *entries(){for(const p of this._pairs)yield [...p]} *keys(){for(const p of this._pairs)yield p[0]} *values(){for(const p of this._pairs)yield p[1]}
  [Symbol.iterator](){return this.entries()} forEach(fn,thisArg){for(const [k,v] of this._pairs)fn.call(thisArg,v,k,this)}
  toString(){return this._pairs.map(([k,v])=>this._encode(k)+'='+this._encode(v)).join('&')}
}
function urlPath(v){let abs=v.startsWith('/'),parts=v.split('/'),out=[];for(let i=0;i<parts.length;i++){let x=parts[i];if(x==='.'||/^%2e$/i.test(x)){if(i===parts.length-1)out.push('');continue}if(x==='..'||/^(?:%2e\.|\.%2e|%2e%2e)$/i.test(x)){if(out.length>(abs?1:0))out.pop();if(i===parts.length-1)out.push('');continue}out.push(x)}return out.join('/')||(abs?'/':'')}
class URL{
 constructor(raw,base){this._assign(String(raw),base===undefined?undefined:String(base))}
 _assign(raw,base){raw=raw.trim();if(/[\u0000-\u001f]/.test(raw))throw TypeError('Invalid URL');let absolute=/^[a-z][a-z0-9+.-]*:/i.test(raw);
 if(!absolute){if(base===undefined)throw TypeError('Invalid URL');let b=new URL(base);if(raw.startsWith('//'))raw=b.protocol+raw;else if(raw.startsWith('#'))raw=b.href.split('#')[0]+raw;else if(raw.startsWith('?'))raw=b.href.split(/[?#]/)[0]+raw;else if(raw==='')raw=b.href.split('#')[0];else if(raw.startsWith('/'))raw=b.origin+raw;else raw=b.origin+b.pathname.slice(0,b.pathname.lastIndexOf('/')+1)+raw}
 let m=/^([a-z][a-z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i.exec(raw);if(!m)throw TypeError('Invalid URL');this._protocol=m[1].toLowerCase()+':';this._authority=m[2]!==undefined;let au=m[2]||'',j=au.lastIndexOf('@');this._user='';this._pass='';if(j>=0){let creds=au.slice(0,j).split(':');this._user=creds.shift()||'';this._pass=creds.join(':');au=au.slice(j+1)}
 let hm=/^(\[[^\]]+\]|[^:]*)(?::(\d+))?$/.exec(au);if(!hm||/^https?:$/.test(this._protocol)&&!hm[1])throw TypeError('Invalid URL');this._hostname=hm[1].toLowerCase();this._port=hm[2]||'';if(this._port&&Number(this._port)>65535)throw TypeError('Invalid port');if(this._protocol==='http:'&&this._port==='80'||this._protocol==='https:'&&this._port==='443')this._port='';
 this._pathname=this._authority?urlPath(m[3]||'/'):(m[3]||'');this._query=m[4]===undefined?'':'?'+m[4];this._hash=m[5]===undefined?'':'#'+m[5];this._params=new URLSearchParams(this._query);this._params._change=s=>{this._query=s?'?'+s:''}}
 get href(){return this._protocol+(this._authority?'//'+(this._user||this._pass?this._user+(this._pass?':'+this._pass:'')+'@':'')+this.host:'')+this._pathname+this._query+this._hash}set href(v){this._assign(String(v))}
 get protocol(){return this._protocol}get origin(){return /^https?:$/.test(this._protocol)?this._protocol+'//'+this.host:'null'}
 get host(){return this._hostname+(this._port?':'+this._port:'')}get hostname(){return this._hostname}get port(){return this._port}get username(){return this._user}get password(){return this._pass}
 get pathname(){return this._pathname}set pathname(v){this._pathname=urlPath((this._authority&&!String(v).startsWith('/')?'/':'')+String(v).replace(/[?#]/g,c=>encodeURIComponent(c)))}
 get hash(){return this._hash}set hash(v){v=String(v);this._hash=v?(v.startsWith('#')?v:'#'+v):''}
 get search(){return this._query}set search(v){v=String(v);this._query=v?(v.startsWith('?')?v:'?'+v):'';this._params=new URLSearchParams(this._query);this._params._change=s=>{this._query=s?'?'+s:''}}
 get searchParams(){return this._params}toString(){return this.href}toJSON(){return this.href}
 static canParse(v,b){try{new URL(v,b);return true}catch{return false}}
 static parse(v,b){try{return new URL(v,b)}catch{return null}}
}
