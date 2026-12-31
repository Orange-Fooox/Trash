class EventTarget{
 constructor(){this._events=new Map()}
 addEventListener(type,listener,options){if(typeof listener!=='function')return;type=String(type);let list=this._events.get(type)||[];if(!list.some(x=>x.fn===listener))list.push({fn:listener,once:!!options?.once});this._events.set(type,list)}
 removeEventListener(type,listener){type=String(type);this._events.set(type,(this._events.get(type)||[]).filter(x=>x.fn!==listener))}
 dispatchEvent(event){let type=String(event.type||event),list=(this._events.get(type)||[]).slice();for(const x of list){if(x.once)this.removeEventListener(type,x.fn);x.fn.call(this,event)}const f=this['on'+type];if(typeof f==='function')f.call(this,event);return !event.defaultPrevented}
}
class AbortSignal extends EventTarget{
 constructor(){super();this.aborted=false;this.reason=undefined;this.onabort=null}
 _abort(reason){if(this.aborted)return;this.aborted=true;this.reason=reason===undefined?new Error('AbortError'):reason;this.dispatchEvent({type:'abort',target:this,currentTarget:this})}
 throwIfAborted(){if(this.aborted)throw this.reason}
 static abort(reason){let s=new AbortSignal;s._abort(reason);return s}
 static timeout(ms){let s=new AbortSignal;timer(()=>s._abort(new Error('TimeoutError')),Math.max(0,Number(ms)||0));return s}
 static any(signals){let s=new AbortSignal;for(const a of signals){if(a.aborted){s._abort(a.reason);break}a.addEventListener('abort',()=>s._abort(a.reason),{once:true})}return s}
}
class AbortController{
 constructor(){this.signal=new AbortSignal}
 abort(reason){this.signal._abort(reason)}
}
