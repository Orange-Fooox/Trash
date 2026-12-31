'use strict';
const dns=require('node:dns'),https=require('node:https'),http=require('node:http'),net=require('node:net'),zlib=require('node:zlib');
function publicIP(addr){if(net.isIP(addr)===4){let [a,b]=addr.split('.').map(Number);return !(a===0||a===10||a===127||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||a===100&&b>=64&&b<=127||a>=224||a===198&&(b===18||b===19)||a===192&&b===0)}
if(net.isIP(addr)===6){let a=addr.toLowerCase();if(a.startsWith('::ffff:'))return false;return /^[23][0-9a-f]{3}:/.test(a)}return false}
function publicLookup(host,opt,cb){dns.lookup(host,{all:true,verbatim:true},(e,rows)=>{if(e)return cb(e);let safe=rows.filter(x=>publicIP(x.address));if(!safe.length)return cb(Error('Private/loopback resource blocked'));if(opt?.all)return cb(null,safe);let x=safe[0];cb(null,x.address,x.family)})}
function get(url,base,kind='text',limit=600000){const u=new URL(url,base),b=new URL(base),cross=u.origin!==b.origin;if(!/^https?:$/.test(u.protocol)||u.username||u.password)throw Error('Invalid resource URL');if(cross&&u.protocol!=='https:')throw Error('Cross-origin non-HTTPS resource blocked');if(cross&&net.isIP(u.hostname.replace(/^\[|\]$/g,''))&&!publicIP(u.hostname.replace(/^\[|\]$/g,'')))throw Error('Private address blocked');return one(u,cross,kind,limit,0,b.origin)}
function one(u,cross,kind,limit,hops,baseOrigin){return new Promise((resolve,reject)=>{
 if(hops>5)return reject(Error('Resource redirect limit'));
 const lib=u.protocol==='https:'?https:http;
 const req=lib.get(u,{headers:{'User-Agent':'TrashBrowser/0.4 (independent text and visual browser)','Accept':kind==='image'?'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/*':kind==='css'?'text/css,*/*;q=0.1':'application/javascript,text/javascript,application/json,text/plain,*/*;q=0.1','Accept-Encoding':'identity'},...(cross?{lookup:publicLookup}:{})},res=>{
  if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){res.resume();try{let a=new URL(res.headers.location,u),c=a.origin!==baseOrigin;if(!/^https?:$/.test(a.protocol)||a.username||a.password||c&&a.protocol!=='https:')throw Error('Redirect resource blocked');if(c&&net.isIP(a.hostname.replace(/^\[|\]$/g,''))&&!publicIP(a.hostname.replace(/^\[|\]$/g,'')))throw Error('Private redirect blocked');one(a,c,kind,limit,hops+1,baseOrigin).then(resolve,reject)}catch(e){reject(e)}return}
  if(res.statusCode!==200){res.resume();return reject(Error('HTTP '+res.statusCode))}
  const rawType=(res.headers['content-type']||'').split(';')[0].toLowerCase();
  if(kind==='image'&&!['image/png','image/jpeg','image/jpg','image/webp','image/gif','image/svg+xml'].includes(rawType)){res.resume();return reject(Error('Image format unsupported: '+rawType))}
  if(kind==='css'&&rawType!=='text/css'&&rawType!=='text/plain'){res.resume();return reject(Error('Stylesheet MIME rejected'))}
  if(kind==='script'&&!/javascript|ecmascript|text\/plain/.test(rawType)){res.resume();return reject(Error('Script MIME rejected'))}
  let stream=res;if(res.headers['content-encoding']==='gzip')stream=res.pipe(zlib.createGunzip());else if(res.headers['content-encoding']==='br')stream=res.pipe(zlib.createBrotliDecompress());
  let n=0,parts=[];stream.on('data',chunk=>{n+=chunk.length;if(n>limit){req.destroy();stream.destroy();reject(Error('Resource size limit'))}else parts.push(chunk)});
  stream.on('end',()=>{if(n<=limit)resolve({bytes:Buffer.concat(parts),mime:rawType,url:u.href})});stream.on('error',reject);
 });req.setTimeout(7000,()=>req.destroy(Error('Resource timeout')));req.on('error',reject)
})}
module.exports={get,publicIP};
