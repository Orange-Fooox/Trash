'use strict';
// Machine code for a single entry point, specialized to a Trash module.
// Keep RSP fixed on both ABIs. R10 is the state pointer, R11D is remaining
// fuel. EAX carries expression results, ECX and EDX are scratch registers.
const {parse} = require('./compiler.js');
const STATUS = Object.freeze({ok:0,invalid:1,fuel:2,bounds:3,divisionByZero:4,overflow:5});
const DATA = 18; // result, fuel, 16 arguments, then persistent arrays
const opcodes = new Map(Object.entries({
  '+':[0x01,0xc8], '-':[0x29,0xc8], '*':[0x0f,0xaf,0xc1],
  band:[0x21,0xc8], bor:[0x09,0xc8], bxor:[0x31,0xc8],
  shl:[0xd3,0xe0], shr:[0xd3,0xf8], ushr:[0xd3,0xe8]
}));
const cmp = new Map(Object.entries({'==':0x94,'!=':0x95,'<':0x9c,'<=':0x9e,'>':0x9f,'>=':0x9d}));
const unsupported = reason=>{throw Error('Unsupported checked x64: '+reason)};
const imm = n=>[n&255,(n>>>8)&255,(n>>>16)&255,n>>>24];

function emitChecked(source, name, win) {
  const ast = parse(source);
  const functions = new Map(ast.functions.map(f=>[f.name,f]));
  const root = functions.get(name);
  if (!root) throw Error('Unknown function: '+name);
  const code = [], labels = new Map(), fixups = [], stack = new Set();
  const start = DATA+ast.cells;
  let words = start;
  function emit(...bytes) {
    if (code.length+bytes.length > 2**20) unsupported('inlined code exceeds 1 MiB');
    code.push(...bytes);
  }
  function patch(offset,n) {
    const bytes = imm(n);
    for (let i=0;i<4;i++) code[offset+i]=bytes[i];
  }
  function mark(label) { labels.set(label,code.length); }
  function branch(label,condition) {
    if (condition===undefined) emit(0xe9);
    else emit(0x0f,condition);
    fixups.push([code.length,label]); emit(0,0,0,0);
  }
  function address(i) {
    if (!Number.isInteger(i) || i<0 || i>=start+65536) unsupported('scratch size');
    words=Math.max(words,i+1);
    return imm(i*4);
  }
  const load = i=>emit(0x41,0x8b,0x82,...address(i));
  const store = i=>emit(0x41,0x89,0x82,...address(i));
  const loadC = i=>emit(0x41,0x8b,0x8a,...address(i));
  const loadD = i=>emit(0x41,0x8b,0x92,...address(i));
  const literal = n=>emit(0xb8,...imm(n));
  const test = ()=>emit(0x85,0xc0);
  const bool = condition=>emit(0x0f,condition,0xc0,0x0f,0xb6,0xc0);
  function tick() { emit(0x41,0xff,0xcb);branch('fuel',0x88); } // dec r11d / js
  function index(x,ctx,t) {
    expression(x.i,ctx,t);
    emit(0x3d,...imm(x.size));branch('bounds',0x83); // unsigned >=
  }
  function divide(remainder) {
    // x86 IDIV would fault for both zero and INT_MIN/-1. WASM rem_s
    // on the overflow pair is defined to yield zero.
    emit(0x85,0xc9);branch('divisionByZero',0x84);
    const normal = Symbol(), done = Symbol();
    emit(0x83,0xf9,0xff);branch(normal,0x85);
    if (remainder) {emit(0x31,0xc0);branch(done)}
    else {emit(0x3d,...imm(-2147483648));branch('overflow',0x84)}
    mark(normal);
    emit(0x99,0xf7,0xf9); // cdq / idiv ecx
    if (remainder) emit(0x89,0xd0);
    mark(done);
  }
  function memory(x,ctx,t) {
    if (!['clear','zero','sum_i32'].includes(x.name)) unsupported(x.name);
    const sum = x.name==='sum_i32';
    // Evaluate arguments exactly once, then validate count <= size-start
    // in unsigned arithmetic. Charge the entire range before any stores.
    if (x.name==='zero') {literal(0);store(t)}
    for (const [j,arg] of x.a.entries()) {
      const off=t+j+(x.name==='zero'?1:0);
      expression(arg,ctx,off);store(off);
    }
    load(t);loadD(t+1);
    emit(0xb9,...imm(x.size),0x29,0xc1);branch('bounds',0x82); // ecx = size-start
    emit(0x39,0xca);branch('bounds',0x87); // edx > ecx
    emit(0x41,0x29,0xd3);branch('fuel',0x88);
    emit(0x89,0xc1,0x31,0xc0,0x85,0xd2); // ecx=start, eax=0
    const loop=Symbol(),done=Symbol();
    branch(done,0x84);
    mark(loop);
    // add eax,[r10+rcx*4+disp32] or mov [r10+rcx*4+disp32],eax
    emit(0x41,sum?0x03:0x89,0x84,0x8a,...imm(DATA*4+x.base));
    emit(0xff,0xc1,0xff,0xca);branch(loop,0x85);
    mark(done);
    if (!sum) literal(1);
  }
  function expression(x,ctx,t) {
    if (x.ty!=='i32') unsupported(x.ty);
    switch (x.k) {
      case 'n': literal(x.v); return;
      case 'v': load(ctx.base+x.idx); return;
      case 'arr':
        index(x,ctx,t);
        emit(0x41,0x8b,0x84,0x82,...imm(DATA*4+x.base));return;
      case 'memop': memory(x,ctx,t);return;
      case 'un':
        expression(x.x,ctx,t);
        if (x.op==='-') emit(0xf7,0xd8);
        else if (x.op==='!') {test();bool(0x94)}
        else unsupported(x.op);
        return;
      case 'call':
        if (functions.has(x.name)) {
          for (const [i,arg] of x.a.entries()) {expression(arg,ctx,t+i);store(t+i)}
          inline(functions.get(x.name),t);
          return;
        }
        // Intrinsics and infix operators both take two i32 arguments.
        if (!opcodes.has(x.name)) unsupported(x.name);
        binary(x.name,x.a[0],x.a[1],ctx,t);return;
      case 'bin': binary(x.op,x.a,x.b,ctx,t);return;
      default: unsupported(x.k);
    }
  }
  function binary(op,left,right,ctx,t) {
    expression(left,ctx,t);
    if (op==='&&' || op==='||') {
      const done=Symbol();
      test();branch(done,op==='&&'?0x84:0x85);
      expression(right,ctx,t);
      mark(done);test();bool(0x95);return;
    }
    store(t);expression(right,ctx,t+1);
    emit(0x89,0xc1);load(t);
    if (cmp.has(op)) { emit(0x39,0xc8);bool(cmp.get(op)); }
    else if (op==='/'||op==='%') divide(op==='%');
    else if (opcodes.has(op)) emit(...opcodes.get(op));
    else unsupported(op);
  }
  function statements(body,ctx,t) {
    for (const s of body) {
      tick();
      switch (s.k) {
        case 'let': case 'set':
          expression(s.x,ctx,t);store(ctx.base+s.idx);break;
        case 'astore':
          index(s,ctx,t);store(t);
          expression(s.x,ctx,t+1);loadC(t);
          emit(0x41,0x89,0x84,0x8a,...imm(DATA*4+s.base));break;
        case 'drop': expression(s.x,ctx,t);break;
        case 'ret': expression(s.x,ctx,t);branch(ctx.done);break;
        case 'if': {
          const otherwise=Symbol(), done=Symbol();
          expression(s.x,ctx,t);test();branch(otherwise,0x84);
          statements(s.b,ctx,t);branch(done);
          mark(otherwise);statements(s.e,ctx,t);mark(done);break;
        }
        case 'loop': {
          const loop=Symbol(),done=Symbol();
          expression(s.x,ctx,t);test();branch(done,0x8e); // skip count <= 0
          store(t);
          mark(loop);tick();statements(s.b,ctx,t+1);
          emit(0x41,0xff,0x8a,...address(t));branch(loop,0x85);
          mark(done);break;
        }
        case 'while': {
          const loop=Symbol(),done=Symbol();
          mark(loop);tick();expression(s.x,ctx,t);test();branch(done,0x84);
          statements(s.b,ctx,t);branch(loop);mark(done);break;
        }
        default: unsupported(s.k);
      }
    }
  }
  // t is the first free scratch word. Each caller reserves previous
  // arguments and live temporaries while computing the next argument.
  function inline(f,base) {
    if (stack.has(f.name)) unsupported('recursive call: '+f.name);
    if (stack.size>=32) unsupported('call path longer than 32 functions');
    if (f.hasFloat) unsupported('f64 in '+f.name);
    stack.add(f.name);
    const ctx={base,done:Symbol()};
    tick();
    statements(f.body,ctx,base+f.localTypes.length);
    mark(ctx.done);
    stack.delete(f.name);
  }

  // int32_t symbol(int32_t *state, uint32_t words, uint32_t budget).
  // The host owns the buffer. Reject null or undersized buffers before
  // accessing the result, fuel, argument or array words.
  if (win) emit(0x49,0x89,0xca,0x45,0x89,0xc3); // rcx,r8d
  else emit(0x49,0x89,0xfa,0x41,0x89,0xd3); // rdi,edx
  emit(0x4d,0x85,0xd2);branch('invalid',0x84);
  emit(0x81,win?0xfa:0xfe);const sizeOffset=code.length;emit(0,0,0,0);
  branch('invalid',0x82);
  emit(0x41,0x81,0xfb,...imm(50000));branch('invalid',0x87);
  for (let i=0;i<root.params.length;i++) {load(2+i);store(start+i)}
  inline(root,start);
  store(0);
  emit(0x31,0xc0);branch('finish');
  for (const key of ['bounds','divisionByZero','overflow','fuel']) {
    mark(key);
    if (key==='fuel') emit(0x45,0x31,0xdb); // normalize exhaustion to zero
    literal(STATUS[key]);branch('finish');
  }
  mark('finish');emit(0x45,0x89,0x5a,0x04,0xc3);
  mark('invalid');literal(STATUS.invalid);emit(0xc3);
  patch(sizeOffset,words);
  for (const [off,label] of fixups) {
    if (!labels.has(label)) throw Error('Missing x64 label');
    patch(off,labels.get(label)-off-4);
  }
  return {text:Buffer.from(code),layout:{
    abi:'trash-checked-i32-v1',words,arity:root.params.length,
    result:0,remaining:1,args:2,data:DATA,cells:ast.cells,status:STATUS,
    arrays:ast.arrays.map(a=>({name:a.name,offset:DATA+a.base/4,size:a.size}))
  }};
}
module.exports = {emitChecked};
