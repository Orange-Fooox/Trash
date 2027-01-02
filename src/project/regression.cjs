'use strict';
const fs = require('node:fs');
const {randomUUID, createHash} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');

function ensure(ok, msg) {
  if (!ok) throw Error(msg);
}
function fields(obj, keys) {
  ensure(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).every(k => keys.includes(k)), 'Invalid test fields');
}
// JSON normally loses -0. Keep the sign on disk and use named values for
// nonfinite results. Arguments must still be finite (the project runtime ABI).
const json = obj => JSON.stringify(obj, (_, v) => Object.is(v, -0) ? JSON.rawJSON('-0') : v);
const isBigDecimal=x=>typeof x==='string'&&x.length<=1235&&/^-?\d+$/.test(x)&&x.replace(/^-/,"").length<=1234;
const number = n => Number.isFinite(n) ? n : String(n);
const id = test => createHash('sha256').update(json(test)).digest('hex');
function normalize(raw) {
  fields(raw, ['calls','maxSteps']);
  const {calls, maxSteps = 50000} = raw;
  ensure(Number.isInteger(maxSteps) && maxSteps >= 1 && maxSteps <= 50000, 'Invalid step limit');
  ensure(Array.isArray(calls) && calls.length > 0 && calls.length <= 4096, 'Expected 1..4096 calls');
  return {maxSteps, calls:calls.map(call => {
    fields(call, ['fn','args','expect','output']);
    const {fn,args = [],expect,output} = call;
    ensure(typeof fn === 'string' && /^[^.]+\.[^.]+$/u.test(fn), 'Expected module.function');
    ensure(Array.isArray(args) && args.every(x=>Number.isFinite(x)||isBigDecimal(x)), 'Invalid arguments');
    const item = {fn, args:[...args]};
    if (Object.hasOwn(call,'expect')) {
      ensure(Number.isFinite(expect) || isBigDecimal(expect) || ['NaN','Infinity','-Infinity'].includes(expect), 'Invalid expectation');
      item.expect = expect;
    }
    if (Object.hasOwn(call,'output')) {
      ensure(Array.isArray(output) && output.every(s=>typeof s === 'string'), 'Expected string output array');
      item.output = [...output];
    }
    return item;
  })};
}

// Use one fresh runtime for a whole trace. Tests never share mutable arrays.
function run(project, test, observe) {
  const rt = project.runtime(test.maxSteps);
  let steps = 0;
  for (const [index, call] of test.calls.entries()) {
    let result;
    try {
      result = rt.call(call.fn,...call.args);
    } catch (e) {
      return {ok:false,index,fn:call.fn,error:e.message,
        trap:e instanceof WebAssembly.RuntimeError || /^(Step limit:|Output limit$)/.test(e.message)};
    }
    const actual = {value:number(result.value), output:result.output};
    steps += result.steps;
    if ((Object.hasOwn(call,'expect') && !Object.is(call.expect,actual.value)) ||
        (call.output && !isDeepStrictEqual(call.output,actual.output))) {
      return {ok:false,index,fn:call.fn,expected:{value:call.expect,output:call.output},actual};
    }
    if (observe) observe(actual);
  }
  return {ok:true,calls:test.calls.length,steps};
}

function load(file) {
  try {
    ensure(fs.statSync(file).size <= 8388608,'Test file too large');
    return fs.readFileSync(file,'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

class Suite {
  #file;
  #version = null;
  #tests = new Map();
  constructor(file) {
    if (file === undefined) return;
    ensure(typeof file === 'string' && file.endsWith('.json'),'Expected a .json test file');
    this.#file = file;
    this.#version = load(file);
    if (this.#version === null) return;
    const data = JSON.parse(this.#version);
    fields(data,['format','tests']);
    ensure(data.format === 1 && Array.isArray(data.tests) && data.tests.length <= 256,'Invalid test file');
    for (const raw of data.tests) {
      const test = normalize(raw);
      this.#tests.set(id(test),test);
    }
  }
  get size() { return this.#tests.size; }
  list() { return structuredClone([...this.#tests.values()]); }
  #save(test) {
    const key = id(test);
    if (this.#tests.has(key)) return key;
    ensure(this.size < 256,'Test suite full');
    const text = json({format:1,tests:[...this.#tests.values(),test]})+'\n';
    ensure(Buffer.byteLength(text) <= 8388608,'Test suite too large');
    if (this.#file) {
      const tmp = this.#file+'.'+randomUUID()+'.tmp', lock = this.#file+'.lock';
      const fd = fs.openSync(lock,'wx');
      try {
        ensure(load(this.#file) === this.#version,'Test file changed, reload before saving');
        fs.writeFileSync(tmp,text,{flag:'wx'});
        fs.renameSync(tmp,this.#file);
        this.#version = text;
      } finally {
        fs.closeSync(fd);
        fs.rmSync(lock,{force:true});
        fs.rmSync(tmp,{force:true});
      }
    }
    this.#tests.set(key,test);
    return key;
  }
  check(project, raw, remember = false) {
    this.assertCurrent();
    const test = normalize(raw), result = run(project,test);
    // Do not turn typos in the request into regression tests.
    if (!result.ok && !result.trap && !result.actual) throw Error(result.error);
    if (result.ok && !remember) return result;
    if (!result.ok) test.calls.length = result.index + 1;
    return {...result,testId:this.#save(test),tests:this.size};
  }
  assertCurrent() {
    if (this.#file && load(this.#file) !== this.#version) throw Error('Test file changed, reload before replay');
  }
  replay(project) {
    this.assertCurrent();
    let passed = 0;
    for (const [testId,test] of this.#tests) {
      const result = run(project,test);
      if (!result.ok) return {ok:false,passed,total:this.size,testId,failure:result};
      passed++;
    }
    return {ok:true,passed,total:this.size};
  }
}
module.exports = {Suite,normalize,run,json};
