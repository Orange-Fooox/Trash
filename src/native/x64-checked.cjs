'use strict';
// Machine code for a single entry point, specialized to a Trash module.
// Keep RSP fixed on both ABIs. R10 is the state pointer, R11D is remaining
// fuel. EAX carries expression results, ECX and EDX are scratch registers.
// After the ABI prologue, R8D and R9D can hold two hot root locals. Inlined
// functions use disjoint scratch offsets and never allocate these registers.
const {parse} = require('../../compiler.js');
const STATUS = Object.freeze({ok:0,invalid:1,fuel:2,bounds:3,divisionByZero:4,overflow:5});
const FLOAT_STATUS=Object.freeze({...STATUS,conversion:6});
const fbits=x=>{const b=Buffer.alloc(4);b.writeFloatLE(x);return b.readInt32LE()};
const DATA = 18; // result, fuel, 16 arguments, then persistent arrays
const opcodes = new Map(Object.entries({
  '+':[0x01,0xc8], '-':[0x29,0xc8], '*':[0x0f,0xaf,0xc1],
  band:[0x21,0xc8], bor:[0x09,0xc8], bxor:[0x31,0xc8],
  shl:[0xd3,0xe0], shr:[0xd3,0xf8], ushr:[0xd3,0xe8]
}));
const cmp = new Map(Object.entries({'==':0x94,'!=':0x95,'<':0x9c,'<=':0x9e,'>':0x9f,'>=':0x9d}));
const unsupported = reason=>{throw Error('Unsupported checked x64: '+reason)};
const imm = n=>[n&255,(n>>>8)&255,(n>>>16)&255,n>>>24];

function emitChecked(source, name, win, {optimize=true}={}) {
  const ast = parse(source);
  if(ast.hasBig) unsupported("BigInt host ABI");
  if (ast.arrays.some(a=>a.ty==='f64')) unsupported('f64 memory');
  if (ast.functions.some(f=>f.localTypes.includes('str')||f.retType==='str')) unsupported('string handles');
  const functions = new Map(ast.functions.map(f=>[f.name,f]));
  const root = functions.get(name);
  if (!root) throw Error('Unknown function: '+name);
  const code = [], labels = new Map(), fixups = [], stack = new Set();
  // f32 shares the raw 32-bit word storage. Keep the established i32 ABI
  // and machine bytes unchanged when no f32 appears in the module.
  const containsF32=x=>!!x&&typeof x==='object'&&(Array.isArray(x)?x.some(containsF32):
    x.ty==='f32'||x.element==='f32'||['a','b','e','i','x'].some(k=>containsF32(x[k])));
  const floats=ast.arrays.some(a=>a.ty==='f32')||ast.functions.some(f=>
    f.localTypes.includes('f32')||f.retType==='f32'||containsF32(f.body));
  const status=floats?FLOAT_STATUS:STATUS;
  const mxcsr=DATA+ast.cells;
  const start=mxcsr+(floats?2:0);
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
  // Count reads/writes with a small loop weight. Only the root frame has
  // fixed offsets for the full lifetime of an invocation, including calls.
  const registers=new Map();
  if (optimize) {
    const uses=root.localTypes.map(()=>0);
    function visit(x,weight) {
      if (!x || typeof x!=='object') return;
      if (Array.isArray(x)) {for(const child of x) visit(child,weight);return}
      if (x.k==='v'||x.k==='set') uses[x.idx]+=weight;
      for (const key of ['a','i','x','e']) visit(x[key],weight);
      visit(x.b,x.k==='loop'||x.k==='while'?Math.min(weight*8,512):weight);
    }
    visit(root.body,1);
    const ids=uses.map((_,i)=>i).sort((a,b)=>uses[b]-uses[a]);
    for(const id of ids.slice(0,2)) if(uses[id]) registers.set(start+id,registers.size);
  }
  function move(i,opcode,reg) {
    if (registers.has(i)) emit(0x41,opcode,0xc0+(reg<<3)+registers.get(i));
    else emit(0x41,opcode,0x82+(reg<<3),...address(i));
  }
  const load = i=>move(i,0x8b,0);
  const store = i=>move(i,0x89,0);
  const loadC = i=>move(i,0x8b,1);
  const loadD = i=>move(i,0x8b,2);
  const literal = n=>emit(0xb8,...imm(n));
  const test = ()=>emit(0x85,0xc0);
  const bool = condition=>emit(0x0f,condition,0xc0,0x0f,0xb6,0xc0);
  const toXmm=()=>emit(0x66,0x0f,0x6e,0xc0,0x66,0x0f,0x6e,0xc9);
  const fromXmm=()=>emit(0x66,0x0f,0x7e,0xc0);
  const floatOps=new Map(Object.entries({'+':0x58,'-':0x5c,'*':0x59,'/':0x5e}));
  function floatBinary(op) {
    toXmm();
    if (floatOps.has(op)) {emit(0xf3,0x0f,floatOps.get(op),0xc1);fromXmm();return}
    // UCOMISS sets CF, PF, ZF on an unordered comparison (NaN).
    // SETcc does not modify flags, so ordered comparisons can mask PF.
    emit(0x0f,0x2e,0xc1);
    const cc={'==':0x94,'!=':0x95,'<':0x92,'<=':0x96,'>':0x97,'>=':0x93}[op];
    if(cc===undefined)unsupported(op);
    emit(0x0f,cc,0xc0);
    if(op==='!='||op==='=='||op==='<'||op==='<=') {
      emit(0x0f,op==='!='?0x9a:0x9b,0xc1,op==='!='?0x08:0x20,0xc8);
    }
    emit(0x0f,0xb6,0xc0);
  }
  function floatUnary(name) {
    if(name==='abs_f32') {emit(0x25,...imm(0x7fffffff));return}
    if(name==='i32_to_f32') {emit(0xf3,0x0f,0x2a,0xc0);fromXmm();return}
    if(name==='sqrt_f32') {emit(0x66,0x0f,0x6e,0xc0,0xf3,0x0f,0x51,0xc0);fromXmm();return}
    if(name==='trunc_i32_f32') {
      const done=Symbol();
      emit(0x89,0xc2,0x66,0x0f,0x6e,0xc0,0xf3,0x0f,0x2c,0xc0);
      emit(0x3d,...imm(0x80000000));branch(done,0x85);
      emit(0x81,0xfa,...imm(0xcf000000));branch('conversion',0x85);
      mark(done);return;
    }
    if(name==='floor_f32') {
      // SSE2 only. For magnitude >=2^23 already integral (or NaN/Inf).
      // Preserve both signs of zero, including floor(-0).
      const done=Symbol();
      emit(0x89,0xc2,0x25,...imm(0x7fffffff),0x3d,...imm(0x4b000000));
      const raw=Symbol();branch(raw,0x83);test();branch(raw,0x84);
      emit(0x66,0x0f,0x6e,0xc2,0xf3,0x0f,0x2c,0xc0); // trunc original
      emit(0xf3,0x0f,0x2a,0xc8,0x0f,0x2e,0xc8); // trunc as float > original?
      const integral=Symbol();branch(integral,0x86);
      emit(0xff,0xc8,0xf3,0x0f,0x2a,0xc8);
      mark(integral);emit(0x66,0x0f,0x7e,0xc8);branch(done);
      mark(raw);emit(0x89,0xd0);mark(done);return;
    }
    unsupported(name);
  }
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
  // ECX is the validated index, EDX the count, EAX the constant value.
  // SSE2 and volatile XMM0 are available on both supported x64 ABIs.
  function fill(base) {
    const vector=Symbol(),tail=Symbol(),scalar=Symbol(),done=Symbol();
    const disp=imm(DATA*4+base);
    emit(0x83,0xfa,4);branch(tail,0x82);
    emit(0x66,0x0f,0x6e,0xc0,0x66,0x0f,0x70,0xc0,0); // movd / pshufd
    mark(vector);
    emit(0xf3,0x41,0x0f,0x7f,0x84,0x8a,...disp); // movdqu [r10+rcx*4+disp],xmm0
    emit(0x83,0xc1,4,0x83,0xea,4,0x83,0xfa,4);branch(vector,0x83);
    mark(tail);emit(0x85,0xd2);branch(done,0x84);
    mark(scalar);
    emit(0x41,0x89,0x84,0x8a,...disp,0xff,0xc1,0xff,0xca);branch(scalar,0x85);
    mark(done);
  }
  // Specialize ~n{a[i]=value;i++} only for an invariant leaf. The original
  // loop handles any possible trap so partial stores and fuel stay observable.
  function fillLoop(s,ctx,done) {
    const [out,step]=s.b;
    if (s.b.length!==2 || out.k!=='astore' || out.op || out.i.k!=='v' ||
        !['n','v'].includes(out.x.k) || out.i.idx===out.x.idx ||
        step.k!=='set' || step.idx!==out.i.idx || step.x.k!=='bin' ||
        step.x.op!=='+' || step.x.a.k!=='v' || step.x.a.idx!==step.idx ||
        step.x.b.k!=='n' || step.x.b.v!==1) return;
    const slow=Symbol(),pos=ctx.base+out.i.idx;
    // EAX is positive. Cap before multiplying by three to prevent wrap.
    emit(0x3d,...imm(Math.floor(50000/3)));branch(slow,0x87);
    loadC(pos);
    emit(0xba,...imm(out.size),0x29,0xca);branch(slow,0x82); // size-index
    emit(0x39,0xd0);branch(slow,0x87); // count > space
    emit(0x8d,0x14,0x40,0x41,0x39,0xd3);branch(slow,0x82); // fuel < 3*count
    emit(0x41,0x29,0xd3,0x89,0xc2,0x01,0xc8);store(pos);
    if (out.x.k==='n') literal(out.x.v); else load(ctx.base+out.x.idx);
    fill(out.base);branch(done);
    mark(slow);
  }
  function memory(x,ctx,t) {
    if(x.name==='mask4_f32') {
      const stride=x.a[1].v,dst=x.a[2].v;
      expression(x.a[0],ctx,t);emit(0x3d,...imm(stride-3));branch('bounds',0x83);store(t);
      for(let ax=0;ax<3;ax++){
        expression(x.a[3+ax],ctx,t+1);
        emit(0x66,0x0f,0x6e,0xc8,0x66,0x0f,0x70,0xc9,0); // splat coordinate
        loadC(t);emit(0x41,0x0f,0x10,0x84,0x8a,...imm(DATA*4+x.base+ax*stride*4));
        emit(0x0f,0x5c,0xc1,0x0f,0x59,0xc0); // four f32 differences, squares
        emit(0x0f,ax?0x58:0x28,0xd0); // first move, then add in original order
      }
      emit(0x41,0x0f,0x11,0x92,...imm(DATA*4+x.base+4*dst));
      literal(fbits(16));emit(0x66,0x0f,0x6e,0xc0,0x66,0x0f,0x70,0xc0,0,0x0f,0xc2,0xc2,2);
      literal(fbits(.000001));emit(0x66,0x0f,0x6e,0xd8,0x66,0x0f,0x70,0xdb,0);
      emit(0x0f,0x28,0xca,0x0f,0xc2,0xcb,1,0x0f,0x56,0xc1,0x0f,0x50,0xc0,0x83,0xf0,15);
      return;
    }
    if(x.name==='copy'&&ast.arrays.find(a=>a.name===x.array)?.ty==='f32') {
      for(const [i,arg] of x.a.entries()){expression(arg,ctx,t+i);store(t+i)}
      loadD(t+2);
      for(const slot of [t,t+1]){
        load(slot);emit(0xb9,...imm(x.size),0x29,0xc1);branch('bounds',0x82);
        emit(0x39,0xca);branch('bounds',0x87);
      }
      emit(0x41,0x29,0xd3);branch('fuel',0x88);
      const forward=Symbol(),fwdLoop=Symbol(),backLoop=Symbol(),done=Symbol();
      emit(0x85,0xd2);branch(done,0x84);load(t);loadC(t+1);
      emit(0x39,0xc8);branch(forward,0x86);
      const disp=imm(DATA*4+x.base);
      const transfer=()=>emit(0xf3,0x41,0x0f,0x10,0x84,0x8a,...disp,
                              0xf3,0x41,0x0f,0x11,0x84,0x82,...disp);
      // Move backward if destination is later; forward otherwise. Copy raw
      // words, so signed zeros and NaN payloads in linear memory are retained.
      emit(0x01,0xd0,0x01,0xd1,0xff,0xc8,0xff,0xc9);
      mark(backLoop);transfer();emit(0xff,0xc8,0xff,0xc9,0xff,0xca);branch(backLoop,0x85);branch(done);
      mark(forward);mark(fwdLoop);transfer();emit(0xff,0xc0,0xff,0xc1,0xff,0xca);branch(fwdLoop,0x85);
      mark(done);literal(1);return;
    }
    if (!['clear','zero','sum_i32','prefix_i32'].includes(x.name)) unsupported(x.name);
    const prefix=x.name==='prefix_i32',sum=x.name==='sum_i32'||prefix;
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
    emit(0x89,0xc1,0x31,0xc0); // ecx=start, eax=0
    if (optimize && !sum) { fill(x.base);literal(1);return; }
    emit(0x85,0xd2);
    const loop=Symbol(),done=Symbol();
    branch(done,0x84);
    mark(loop);
    // add eax,[r10+rcx*4+disp32] or mov [r10+rcx*4+disp32],eax
    emit(0x41,sum?0x03:0x89,0x84,0x8a,...imm(DATA*4+x.base));
    if(prefix)emit(0x41,0x89,0x84,0x8a,...imm(DATA*4+x.base));
    emit(0xff,0xc1,0xff,0xca);branch(loop,0x85);
    mark(done);
    if (!sum) literal(1);
  }
  function expression(x,ctx,t) {
    if (x.ty!=='i32'&&x.ty!=='f32') unsupported(x.ty);
    switch (x.k) {
      case 'n': literal(x.v); return;
      case 'float': if(x.ty!=='f32') unsupported(x.ty);literal(fbits(x.v));return;
      case 'v': load(ctx.base+x.idx); return;
      case 'arr':
        index(x,ctx,t);
        emit(0x41,0x8b,0x84,0x82,...imm(DATA*4+x.base));return;
      case 'memop': memory(x,ctx,t);return;
      case 'un':
        expression(x.x,ctx,t);
        if (x.op==='-') {if(x.ty==='f32')emit(0x35,...imm(0x80000000));else emit(0xf7,0xd8)}
        else if (x.op==='!') {test();bool(0x94)}
        else unsupported(x.op);
        return;
      case 'call':
        if (functions.has(x.name)) {
          for (const [i,arg] of x.a.entries()) {expression(arg,ctx,t+i);store(t+i)}
          inline(functions.get(x.name),t);
          return;
        }
        if (['sqrt_f32','abs_f32','floor_f32','i32_to_f32','trunc_i32_f32'].includes(x.name)) {
          expression(x.a[0],ctx,t);floatUnary(x.name);return;
        }
        if(x.name==='select_f32'||x.name==='select_i32'||x.name==='clamp_f32'||x.name==='norm3_f32') {
          for(const [i,arg] of x.a.entries()){expression(arg,ctx,t+i);store(t+i)}
          if(x.name.startsWith('select_')) {
            load(t+2);test();load(t+1);loadC(t);emit(0x0f,0x45,0xc1);return;
          }
          if(x.name==='clamp_f32') {
            load(t);loadC(t+1);floatBinary('<');test();const hi=Symbol(),done=Symbol();
            branch(hi,0x84);load(t+1);branch(done);
            mark(hi);load(t);loadC(t+2);floatBinary('>');test();const raw=Symbol();
            branch(raw,0x84);load(t+2);branch(done);
            mark(raw);load(t);mark(done);return;
          }
          // Each intermediate rounds to binary32; do not fuse.
          load(t);loadC(t);floatBinary('*');store(t+4);
          load(t+1);loadC(t+1);floatBinary('*');loadC(t+4);floatBinary('+');store(t+4);
          load(t+2);loadC(t+2);floatBinary('*');loadC(t+4);floatBinary('+');
          loadC(t+3);floatBinary('+');floatUnary('sqrt_f32');return;
        }
        if(x.name==='ctz_i32') {
          expression(x.a[0],ctx,t);test();const nonzero=Symbol(),done=Symbol();
          branch(nonzero,0x85);literal(32);branch(done);
          mark(nonzero);emit(0x0f,0xbc,0xc0);mark(done);return;
        }
        if (x.name==='abs_i32') {
          expression(x.a[0],ctx,t);
          emit(0x99,0x31,0xd0,0x29,0xd0);return;
        }
        if (['min_i32','max_i32','clamp_i32'].includes(x.name)) {
          for (const [j,arg] of x.a.entries()) {expression(arg,ctx,t+j);store(t+j)}
          load(t);
          const select=(slot,min)=>{
            loadC(slot);emit(0x39,0xc8,0x0f,min?0x4f:0x4c,0xc1);
          };
          if(x.name==='clamp_i32') select(t+2,true);
          select(t+1,x.name==='min_i32');return;
        }
        // Intrinsics and infix operators both take two i32 arguments.
        if (!opcodes.has(x.name)) unsupported(x.name);
        binary(x.name,x.a[0],x.a[1],ctx,t);return;
      case 'bin': binary(x.op,x.a,x.b,ctx,t);return;
      default: unsupported(x.k);
    }
  }
  const immediate=new Map(Object.entries({'+':0x05,'-':0x2d,band:0x25,bor:0x0d,bxor:0x35}));
  const shift=new Map(Object.entries({shl:0xe0,shr:0xf8,ushr:0xe8}));
  function constant(op,n) {
    if (immediate.has(op)) emit(immediate.get(op),...imm(n));
    else if (op==='*') emit(0x69,0xc0,...imm(n));
    else if (shift.has(op)) emit(0xc1,shift.get(op),n&31);
    else if (cmp.has(op)) {emit(0x3d,...imm(n));bool(cmp.get(op))}
    else if (op==='/' && n>0 && n<=0x40000000 && (n&(n-1))===0) {
      // Bias only negative dividends before SAR for truncation toward zero.
      if (n!==1) emit(0x99,0x81,0xe2,...imm(n-1),0x01,0xd0,0xc1,0xf8,Math.log2(n));
    } else return false;
    return true;
  }
  function binary(op,left,right,ctx,t) {
    if(left.ty==='f32'){
      expression(left,ctx,t);store(t);
      expression(right,ctx,t+1);emit(0x89,0xc1);load(t);floatBinary(op);return;
    }
    if (optimize && left.k==='n' && ['+','*','band','bor','bxor'].includes(op)) {
      expression(right,ctx,t);constant(op,left.v);return;
    }
    expression(left,ctx,t);
    if (op==='&&' || op==='||') {
      const done=Symbol();
      test();branch(done,op==='&&'?0x84:0x85);
      expression(right,ctx,t);
      mark(done);test();bool(0x95);return;
    }
    if (optimize && right.k==='n' && constant(op,right.v)) return;
    if (optimize && right.k==='v') loadC(ctx.base+right.idx);
    else {
      store(t);expression(right,ctx,t+1);
      emit(0x89,0xc1);load(t);
    }
    if (cmp.has(op)) { emit(0x39,0xc8);bool(cmp.get(op)); }
    else if (op==='/'||op==='%') divide(op==='%');
    else if (opcodes.has(op)) emit(...opcodes.get(op));
    else unsupported(op);
  }
  function jumpFalse(x,ctx,t,label) {
    if (optimize && x.k==='bin' && x.a.ty==='i32' && cmp.has(x.op) && (x.b.k==='n'||x.b.k==='v')) {
      expression(x.a,ctx,t);
      if (x.b.k==='n') emit(0x3d,...imm(x.b.v));
      else {loadC(ctx.base+x.b.idx);emit(0x39,0xc8)}
      // SETcc 0x9? and near Jcc 0x8? use the same condition nibble.
      branch(label,(cmp.get(x.op)-0x10)^1);return;
    }
    expression(x,ctx,t);test();branch(label,0x84);
  }
  function statements(body,ctx,t) {
    for (const s of body) {
      tick();
      switch (s.k) {
        case 'let': case 'set':
          expression(s.x,ctx,t);store(ctx.base+s.idx);break;
        case 'astore':
          index(s,ctx,t);
          if (s.op) {
            // Save both address and old value before evaluating a possibly
            // effectful RHS, even when it reads or writes the same element.
            store(t);
            emit(0x41,0x8b,0x84,0x82,...imm(DATA*4+s.base));store(t+1);
            expression(s.x,ctx,t+2);emit(0x89,0xc1);load(t+1);
            if(s.element==='f32')floatBinary(s.op);
            else if(s.op==='/'||s.op==='%') divide(s.op==='%');
            else if(['+','-','*'].includes(s.op)) emit(...opcodes.get(s.op));
            else unsupported(s.op);
            loadC(t);
          } else if (optimize && (s.x.k==='v'||s.x.k==='n')) {
            emit(0x89,0xc1);expression(s.x,ctx,t);
          } else {
            store(t);expression(s.x,ctx,t+1);loadC(t);
          }
          emit(0x41,0x89,0x84,0x8a,...imm(DATA*4+s.base));break;
        case 'drop': expression(s.x,ctx,t);break;
        case 'ret': expression(s.x,ctx,t);branch(ctx.done);break;
        case 'if': {
          const otherwise=Symbol(), done=Symbol();
          jumpFalse(s.x,ctx,t,otherwise);
          statements(s.b,ctx,t);if(!optimize||s.e.length) branch(done);
          mark(otherwise);statements(s.e,ctx,t);mark(done);break;
        }
        case 'break': branch(ctx.exit);break;
        case 'continue': branch(ctx.next);break;
        case 'loop': {
          const loop=Symbol(),done=Symbol();
          expression(s.x,ctx,t);test();branch(done,0x8e); // skip count <= 0
          store(t);
          if (optimize) fillLoop(s,ctx,done);
          const next=Symbol();mark(loop);tick();statements(s.b,{...ctx,exit:done,next},t+1);mark(next);
          emit(0x41,0xff,0x8a,...address(t));branch(loop,0x85);
          mark(done);break;
        }
        case 'while': {
          const loop=Symbol(),done=Symbol();
          mark(loop);tick();jumpFalse(s.x,ctx,t,done);
          statements(s.b,{...ctx,exit:done,next:loop},t);branch(loop);mark(done);break;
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
    if (f.retType==='f64'||f.localTypes.includes('f64')) unsupported('f64 in '+f.name);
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
  if(floats) {
    // WASM uses nearest-even and gradual underflow. Respect that regardless
    // of caller MXCSR rounding/FTZ/DAZ; restore it on every non-invalid exit.
    emit(0x41,0x0f,0xae,0x9a,...address(mxcsr));
    literal(0x1f80);store(mxcsr+1);
    emit(0x41,0x0f,0xae,0x92,...address(mxcsr+1));
  }
  for (let i=0;i<root.params.length;i++) {load(2+i);store(start+i)}
  inline(root,start);
  store(0);
  emit(0x31,0xc0);branch('finish');
  for (const key of ['bounds','divisionByZero','overflow','fuel',...(floats?['conversion']:[])]) {
    mark(key);
    if (key==='fuel') emit(0x45,0x31,0xdb); // normalize exhaustion to zero
    literal(status[key]);branch('finish');
  }
  mark('finish');if(floats)emit(0x41,0x0f,0xae,0x92,...address(mxcsr));emit(0x45,0x89,0x5a,0x04,0xc3);
  mark('invalid');literal(STATUS.invalid);emit(0xc3);
  patch(sizeOffset,words);
  for (const [off,label] of fixups) {
    if (!labels.has(label)) throw Error('Missing x64 label');
    patch(off,labels.get(label)-off-4);
  }
  return {text:Buffer.from(code),layout:{
    abi:floats?'trash-checked-f32-words-v1':'trash-checked-i32-v1',words,arity:root.params.length,
    ...(floats?{argumentTypes:root.localTypes.slice(0,root.params.length),resultType:root.retType}:{ }),
    result:0,remaining:1,args:2,data:DATA,cells:ast.cells,status,
    arrays:ast.arrays.map(a=>({name:a.name,offset:DATA+a.base/4,size:a.size,...(floats?{type:a.ty}:{}),...(a.initial!==undefined?{initial:floats&&a.ty==='f32'?fbits(a.initial):a.initial}:{})}))
  }};
}
module.exports = {emitChecked};
