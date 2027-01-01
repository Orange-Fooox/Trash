#!/usr/bin/env node
'use strict';
// Direct, opt-in object emitter for bounded i32 leaf functions.
// No executable memory, external assembler, generated C or WASM intermediary.
const fs = require('node:fs');
const {parse} = require('./compiler.js');
const opcodes = new Map(Object.entries({
  '+':[0x01,0xc8], '-':[0x29,0xc8], '*':[0x0f,0xaf,0xc1],
  band:[0x21,0xc8], bor:[0x09,0xc8], bxor:[0x31,0xc8],
  shl:[0xd3,0xe0], shr:[0xd3,0xf8], ushr:[0xd3,0xe8]
}));
const cmp = new Map(Object.entries({'==':0x94,'!=':0x95,'<':0x9c,'<=':0x9e,'>':0x9f,'>=':0x9d}));
const unsupported = what => {throw Error('Unsupported x64: '+what)};
function machine(f,win) {
  if (f.hasFloat || f.retType!=='i32' || f.params.length>4 || f.localTypes.some(t=>t!=='i32'))
    unsupported('expected i32 with up to four i32 arguments');
  const code = [], args = win?[1,2,8,9]:[7,6,2,1];
  const emit = (...bytes)=>code.push(...bytes);
  const int32 = n=>[n&255,(n>>>8)&255,(n>>>16)&255,n>>>24];
  // Keep RSP fixed: 32 bytes of Win64 caller-provided home space, or the
  // first 32 bytes of the SysV red zone. No calls or nonvolatile registers.
  function slot(i) {
    if (!Number.isInteger(i) || i<0 || i>=8) unsupported('exceeded eight local/temporary slots');
    return (win ? 8+4*i : -4-4*i)&255;
  }
  function store(i,reg=0) {
    if (reg>7) emit(0x44);
    emit(0x89,0x44+8*(reg&7),0x24,slot(i));
  }
  const load = i=>emit(0x8b,0x44,0x24,slot(i));
  function jump(...bytes) {
    emit(...bytes,0,0,0,0);
    const end = code.length;
    return ()=>code.splice(end-4,4,...int32(code.length-end));
  }
  const bool = condition=>emit(0x0f,condition,0xc0,0x0f,0xb6,0xc0);
  function expression(x,temp=f.localTypes.length) {
    if (x.ty!=='i32') unsupported(x.ty);
    switch (x.k) {
      case 'n': emit(0xb8,...int32(x.v)); return;
      case 'v': load(x.idx); return;
      case 'un':
        expression(x.x,temp);
        if (x.op==='-') emit(0xf7,0xd8);
        else if (x.op==='!') {emit(0x85,0xc0);bool(0x94)}
        else unsupported(x.op);
        return;
      case 'call':
      case 'bin': {
        const op = x.k==='call'?x.name:x.op;
        if (!opcodes.has(op) && !cmp.has(op)) unsupported(op);
        const [left,right] = x.k==='call'?x.a:[x.a,x.b];
        expression(left,temp); store(temp);
        expression(right,temp+1);
        emit(0x89,0xc1); load(temp);
        if (cmp.has(op)) {emit(0x39,0xc8);bool(cmp.get(op))}
        else emit(...opcodes.get(op));
        return;
      }
      default: unsupported(x.k);
    }
  }
  function statements(body) {
    for (const s of body) {
      switch (s.k) {
        case 'let': case 'set': expression(s.x); store(s.idx); break;
        case 'ret': expression(s.x); emit(0xc3); break;
        case 'if': {
          expression(s.x);emit(0x85,0xc0);
          const otherwise = jump(0x0f,0x84);
          statements(s.b);
          const done = jump(0xe9);
          otherwise(); statements(s.e); done();
          break;
        }
        default: unsupported(s.k);
      }
    }
  }
  f.params.forEach((_,i)=>store(i,args[i]));
  statements(f.body);
  // The parser proves a return on every path. Retain a hard stop for fallthrough.
  emit(0x0f,0x0b);
  return Buffer.from(code);
}
function coff(text,name) {
  const strings = Buffer.from(name+'\0','ascii');
  const header = Buffer.alloc(60), symbols = Buffer.alloc(22);
  header.writeUInt16LE(0x8664,0);header.writeUInt16LE(1,2);
  header.writeUInt32LE(60+text.length,8);header.writeUInt32LE(1,12);
  header.write('.text',20);header.writeUInt32LE(text.length,36);header.writeUInt32LE(60,40);
  header.writeUInt32LE(0x60500020,56);
  symbols.writeUInt32LE(4,4);symbols.writeUInt16LE(1,12);
  symbols.writeUInt16LE(0x20,14);symbols[16]=2;
  symbols.writeUInt32LE(4+strings.length,18);
  return Buffer.concat([header,text,symbols,strings]);
}
function elf(text,name) {
  const align = n=>Math.ceil(n/8)*8;
  const strings = Buffer.from('\0'+name+'\0','ascii');
  const sections = Buffer.from('\0.text\0.symtab\0.strtab\0.shstrtab\0.note.GNU-stack\0','ascii');
  const sym=align(64+text.length),str=sym+48,shstr=str+strings.length,sh=align(shstr+sections.length);
  const buf=Buffer.alloc(sh+6*64);
  const u16=(at,n)=>buf.writeUInt16LE(n,at), u32=(at,n)=>buf.writeUInt32LE(n,at);
  const u64=(at,n)=>buf.writeBigUInt64LE(BigInt(n),at);
  buf.set([127,69,76,70,2,1,1]);u16(16,1);u16(18,62);u32(20,1);
  u64(40,sh);u16(52,64);u16(58,64);u16(60,6);u16(62,4);
  text.copy(buf,64);strings.copy(buf,str);sections.copy(buf,shstr);
  u32(sym+24,1);buf[sym+28]=0x12;u16(sym+30,1);u64(sym+40,text.length);
  function section(i,label,type,flags,at,size,alignment) {
    const off=sh+i*64;
    u32(off,sections.indexOf(label));u32(off+4,type);u64(off+8,flags);
    u64(off+24,at);u64(off+32,size);u64(off+48,alignment);
  }
  section(1,'.text',1,6,64,text.length,16);
  section(2,'.symtab',2,0,sym,48,8);
  u32(sh+128+40,3);u32(sh+128+44,1);u64(sh+128+56,24);
  section(3,'.strtab',3,0,str,strings.length,1);
  section(4,'.shstrtab',3,0,shstr,sections.length,1);
  section(5,'.note.GNU-stack',1,0,sh,0,1);
  return buf;
}
function compileObject(source,fn,format,symbol=fn) {
  if (!['elf','coff'].includes(format)) throw Error('Expected elf or coff');
  if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(symbol)) throw Error('Supply an ASCII C symbol');
  const ast=parse(source);if(ast.hasBig)unsupported("BigInt host ABI");
  const f=ast.functions.find(f=>f.name===fn);
  if (!f) throw Error('Unknown function: '+fn);
  const text = machine(f,format==='coff');
  return format==='coff'?coff(text,symbol):elf(text,symbol);
}
function compileCheckedObject(source,fn,format,symbol=fn,options={}) {
  if (!['elf','coff'].includes(format)) throw Error('Expected elf or coff');
  if (typeof symbol!=='string' || !/^[A-Za-z_][A-Za-z_0-9]*$/.test(symbol))
    throw Error('Supply an ASCII C symbol');
  const {text,layout} = require('./src/native/x64-checked.cjs').emitChecked(source,fn,format==='coff',options);
  const bytes = format==='coff'?coff(text,symbol):elf(text,symbol);
  return {bytes,layout};
}
module.exports = {compileObject,compileCheckedObject};
if (require.main===module) {
  try {
    const checked = process.argv[2]==='--checked';
    const [file,fn,format,out,symbol] = process.argv.slice(checked?3:2);
    if (!out) throw Error('Usage: node x64.cjs [--checked] file.trash function elf|coff output [symbol]');
    const source = fs.readFileSync(file,'utf8');
    const {bytes,layout} = checked ? compileCheckedObject(source,fn,format,symbol)
      : {bytes:compileObject(source,fn,format,symbol)};
    fs.writeFileSync(out,bytes,{flag:'wx'});
    console.log(JSON.stringify({fn,format,out,bytes:bytes.length,layout}));
  } catch (e) {console.error(e.message);process.exitCode=1}
}
