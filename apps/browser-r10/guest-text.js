function utf8Points(s){let out=[];for(let it of String(s)){let c=it.codePointAt(0);if(c>=0xd800&&c<=0xdfff)c=0xfffd;let bytes=c<=127?[c]:c<=2047?[192|(c>>6),128|(c&63)]:c<=65535?[224|(c>>12),128|((c>>6)&63),128|(c&63)]:[240|(c>>18),128|((c>>12)&63),128|((c>>6)&63),128|(c&63)];out.push([it.length,bytes])}return out}
class TextEncoder{
 get encoding(){return 'utf-8'}
 encode(input=''){let out=[];for(const [,b] of utf8Points(input))out.push(...b);return new Uint8Array(out)}
 encodeInto(input,destination){if(!(destination instanceof Uint8Array))throw TypeError('Expected Uint8Array');let read=0,written=0;for(const [len,b] of utf8Points(input)){if(written+b.length>destination.length)break;destination.set(b,written);read+=len;written+=b.length}return {read,written}}
}
class TextDecoder{
 constructor(label='utf-8',options={}){label=String(label).toLowerCase().trim();if(!['utf-8','utf8','unicode-1-1-utf-8'].includes(label))throw RangeError('Unsupported encoding');this.encoding='utf-8';this.fatal=!!options.fatal;this.ignoreBOM=!!options.ignoreBOM;this.pending=[];this.seen=false}
 decode(data,options={}){let a=data===undefined?new Uint8Array():data instanceof ArrayBuffer?new Uint8Array(data):ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):(()=>{throw TypeError('Expected BufferSource')})();let b=[...this.pending,...a];this.pending=[];let out='',i=0;const bad=()=>{if(this.fatal)throw TypeError('Invalid UTF-8');out+='\ufffd'};
 while(i<b.length){let first=b[i++];if(first<128){out+=String.fromCharCode(first);continue}let n=first>=194&&first<=223?1:first>=224&&first<=239?2:first>=240&&first<=244?3:0;if(!n){bad();continue}if(i+n>b.length&&options.stream){this.pending=b.slice(i-1);break}let c=first&((1<<(6-n))-1),ok=true,j=0;for(;j<n;j++){let v=b[i+j];if(v===undefined||v<128||v>191||j===0&&(first===224&&v<160||first===237&&v>159||first===240&&v<144||first===244&&v>143)){ok=false;break}c=(c<<6)|(v&63)}i+=j;if(!ok){bad();continue}out+=String.fromCodePoint(c)}
 if(!this.seen&&out.length){this.seen=true;if(!this.ignoreBOM&&out.charCodeAt(0)===0xfeff)out=out.slice(1)}if(!options.stream){this.pending=[];this.seen=false}return out
 }
}
