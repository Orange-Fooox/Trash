class Event{
 constructor(type,opt={}){this.type=String(type);this.bubbles=!!opt.bubbles;this.cancelable=!!opt.cancelable;this.composed=!!opt.composed;this.defaultPrevented=false;this.target=null;this.currentTarget=null;this.eventPhase=0;this.timeStamp=Date.now();this.isTrusted=false;this._stopped=false;this._immediate=false;this._passive=false;this._path=[]}
 preventDefault(){if(this.cancelable&&!this._passive)this.defaultPrevented=true}
 stopPropagation(){this._stopped=true}
 stopImmediatePropagation(){this._immediate=this._stopped=true}
 composedPath(){return this._path.slice()}
 get cancelBubble(){return this._stopped}set cancelBubble(v){if(v)this.stopPropagation()}
 get returnValue(){return !this.defaultPrevented}set returnValue(v){if(!v)this.preventDefault()}
}
Object.assign(Event,{NONE:0,CAPTURING_PHASE:1,AT_TARGET:2,BUBBLING_PHASE:3});Object.assign(Event.prototype,Event);
class CustomEvent extends Event{constructor(type,opt={}){super(type,opt);this.detail=opt.detail??null}}
class MouseEvent extends Event{constructor(type,opt={}){super(type,opt);for(const k of ['clientX','clientY','screenX','screenY','button','buttons'])this[k]=Number(opt[k])||0;for(const k of ['ctrlKey','shiftKey','altKey','metaKey'])this[k]=!!opt[k]}}
class KeyboardEvent extends Event{constructor(type,opt={}){super(type,opt);this.key=String(opt.key||'');this.code=String(opt.code||'');this.repeat=!!opt.repeat;for(const k of ['ctrlKey','shiftKey','altKey','metaKey'])this[k]=!!opt[k]}}
function onDOM(n,t,f,opt){if(typeof f!=='function'&&typeof f?.handleEvent!=='function')return;const k=n.id+':'+String(t),capture=typeof opt==='boolean'?opt:!!opt?.capture;let q=listeners.get(k)||[];if(opt?.signal?.aborted||q.some(x=>x.f===f&&x.capture===capture)||q.length>=256||listeners.size>=4096&&!listeners.has(k))return;q.push({f,capture,once:!!opt?.once,passive:!!opt?.passive,signal:opt?.signal});listeners.set(k,q)}
function offDOM(n,t,f,opt){let k=n.id+':'+String(t),capture=typeof opt==='boolean'?opt:!!opt?.capture,q=listeners.get(k)||[];q=q.filter(x=>x.f!==f||x.capture!==capture);if(q.length)listeners.set(k,q);else listeners.delete(k)}
function eventTarget(n){return n===tree?document:wrap(n)}
function fire(id,type,supplied=null){
 let z=find(id),handled=false;if(!z)return {prevented:false,handled};
 let event=supplied instanceof Event?supplied:type==='click'?new MouseEvent(type,{bubbles:true,cancelable:true,composed:true}):type==='keydown'?new KeyboardEvent(type,{key:'Enter',code:'Enter',bubbles:true,cancelable:true,composed:true}):new Event(type,{bubbles:type!=='DOMContentLoaded',cancelable:true,composed:type==='input'});
 if(event.eventPhase!==0)throw Error('Event already dispatching');event._stopped=event._immediate=false;
 const path=[z.n],original=z.n;while(path.length<128){const p=eventParent(path.at(-1),original,event);if(!p||path.includes(p))break;path.push(p)}
 event.target=eventTarget(path[0]);event._path=path.map(eventTarget);
 function invoke(n,capture,phase){event.target=eventTarget(eventRetarget(original,n));event._path=eventVisiblePath(path,n).map(eventTarget);event.currentTarget=eventTarget(n);event.eventPhase=phase;event._immediate=false;const k=n.id+':'+type;let q=(listeners.get(k)||[]).slice();
 for(const x of q){if(event._immediate)break;if(x.capture!==capture||x.signal?.aborted||!(listeners.get(k)||[]).includes(x))continue;if(x.once)offDOM(n,type,x.f,capture);handled=true;event._passive=x.passive;try{if(typeof x.f==='function')x.f.call(event.currentTarget,event);else x.f.handleEvent(event)}finally{event._passive=false}}
 if(!capture&&!event._immediate&&type==='click'){const fn=handlers.get(n.id);if(fn){handled=true;if(fn.call(event.currentTarget,event)===false)event.preventDefault()}if(n.attrs.onclick){handled=true;if(new Function('event',n.attrs.onclick).call(event.currentTarget,event)===false)event.preventDefault()}}
 }
 try{for(let i=path.length-1;i>0&&!event._stopped;i--)invoke(path[i],true,1);
 if(!event._stopped){invoke(path[0],true,2);if(!event._immediate)invoke(path[0],false,2)}
 if(event.bubbles&&!event._stopped)for(let i=1;i<path.length&&!event._stopped;i++)invoke(path[i],false,3);
 return {prevented:event.defaultPrevented,handled};}finally{event.target=eventTarget(eventRetarget(original,path.at(-1)));event.currentTarget=null;event.eventPhase=0;event._path=[]}
}
