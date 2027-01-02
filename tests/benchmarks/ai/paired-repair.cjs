'use strict';
// Deterministic replay. Only messages in "wire" cross the simulated agent boundary.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {spawnSync} = require('node:child_process');

const sources = {
  trash: [
    '$pseudo(x){^x%8}',
    '$score(board,side){',
    '@x=pseudo(board)',
    '?board<64{^x*side}',
    '^0',
    '}',
    ''
  ].join('\n'),
  blood: [
    'namespace repair',
    'fn pseudo(x:i32)->i32{x%8}',
    '@export("score")',
    'pub fn score(board:i32,side:i32)->i32{',
    ' let x=pseudo(board)',
    ' if board<64 {x*side} else {0}',
    '}',
    ''
  ].join('\n')
};
const manifest = 'Package { name: "repair", version: "0.1.0", entry: "repair.score", ffi: Ffi { symbols: ["score"] } }\n';
// Same substitutions as the original chess control, one per clean copy.
const cases = [
  ['=pseudo', 'pseudo', 'psuedo', 'NAME'],
  ['(board)', 'board', 'boadr', 'NAME'],
  ['%8', '8', '8.0', 'TYPE'],
  ['<64', '64', '64.0', 'TYPE'],
  ['*side', 'side', 'sied', 'NAME']
];
const calls = [[0,1],[7,1],[8,-1],[9,-1],[63,1],[64,-1],[65,1]].map(args => ['score', ...args]);
const expected = [0,7,0,-1,7,0,0];

// Match the RC3 AI Shell's numeric content ID for both adapters.
function id(source) {
  return parseInt(createHash('sha256').update(source).digest('hex').slice(0,13),16)+1;
}
function apply(source, patch) {
  assert.equal(patch.i, id(source), 'stale draft');
  assert.equal(patch.e.length, 1);
  const [[line, col, old, replacement]] = patch.e;
  const lines = source.split('\n');
  assert(Number.isSafeInteger(line) && line >= 1 && line <= lines.length);
  assert(Number.isSafeInteger(col) && col >= 1 && old.length);
  const row = lines[line-1], index = col-1;
  assert(row.startsWith(old, index), 'diagnostic misses injected token');
  lines[line-1] = row.slice(0,index) + replacement + row.slice(index+old.length);
  return lines.join('\n');
}

function trashAdapter(app) {
  return {
    async diagnose(q) {
      try {
        await app.request(q);
      } catch (e) {
        if (!e.details?.draft) throw e;
        return {code:e.details.code, l:e.line, c:e.column, draft:e.details.draft,
          native:{e:e.message, l:e.line, c:e.column, ...e.details}};
      }
      assert.fail('Trash accepted broken source');
    },
    async fix(q) {
      const {i} = await app.request(q);
      // Local audit only. The agent does not retrieve the corrected file.
      return {i, source:(await app.request({i, m:'full'})).s};
    },
    async run(q) {
      const {i,r} = await app.request(q);
      return {i, r:r.map(([value]) => value)};
    }
  };
}

function bloodAdapter(binary, cwd) {
  const file = path.join(cwd,'main.blood');
  const db = path.join(cwd,'db');
  fs.writeFileSync(path.join(cwd,'package.blood'), manifest);
  function invoke(args, status=0) {
    const p = spawnSync(binary, args, {cwd, encoding:'utf8', timeout:120000});
    if (p.error) throw p.error;
    assert.equal(p.status, status, [args.join(' '),p.signal,p.stderr,p.stdout].join('\n'));
    return p.stdout.trim();
  }
  function check(ok) {
    const out = JSON.parse(invoke(['--db',db,'--json','check','--offline'], ok ? 0 : 1));
    assert.equal(out.ok, ok);
    assert.equal(out.diagnostics.length, ok ? 0 : 1);
    return out.diagnostics;
  }
  const read = () => fs.readFileSync(file, 'utf8');
  return {
    version:invoke(['--version']),
    diagnose(q) {
      fs.writeFileSync(file, q.s);
      const diagnostics = check(false);
      const match = /rejected (unbound_name|type_mismatch):.*? at main\.blood:(\d+):(\d+)/.exec(diagnostics[0]);
      assert(match, diagnostics[0]);
      const [,kind,line,col] = match, draft = id(read());
      return {code:kind==='unbound_name' ? 'NAME' : 'TYPE', l:+line, c:+col, draft,
        native:{diagnostics,draft}};
    },
    fix(q) {
      fs.writeFileSync(file, apply(read(),q));
      check(true);
      const source = read();
      return {i:id(source),source};
    },
    run(q) {
      assert.equal(id(read()),q.i);
      const out = path.join(cwd,'score.wasm');
      fs.rmSync(out,{force:true});
      invoke(['--db',db,'build','repair.score','--target','wasm32-unknown-unknown',
        '--emit','cdylib','--release','--opt','1','-o',out,'--offline']);
      const wasm = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(out))).exports;
      wasm.__wasm_call_ctors?.();
      return {i:q.i, r:q.c.map(([name,...args]) => wasm[name](...args))};
    }
  };
}

const sum = numbers => numbers.reduce((a,b) => a+b,0);
async function replay(adapter, clean, [anchor,good,bad,kind], tok) {
  assert.equal(clean.split(anchor).length,2);
  const s = clean.replace(anchor,anchor.replace(good,bad));
  assert.notEqual(s,clean);
  const check = {s,m:'check'};
  const {code,l,c,draft,native} = await adapter.diagnose(check);
  assert.equal(code,kind);
  assert.equal(draft,id(s));
  const patch = {m:'check',i:draft,e:[[l,c,bad,good]]};
  assert.equal(apply(s,patch),clean);
  const {i,source} = await adapter.fix(patch);
  assert.equal(source,clean);
  assert.equal(i,id(clean));
  const run = {i,c:calls};
  const result = await adapter.run(run);
  assert.deepEqual(result,{i,r:expected});

  const wire = {check, diagnostic:{code,l,c,draft}, patch, checked:{i}, run, result};
  // Separate JSON frames. The native diagnostic REPLACES the common one in the sensitivity run.
  const frames = Object.values(wire).map(value => JSON.stringify(value));
  const {counts,backend} = await tok.count([...frames,JSON.stringify(native)]);
  assert.equal(backend,'tiktoken');
  assert.equal(counts.length,frames.length+1);
  const nativeDiagnostic = counts.pop();
  const tokens = Object.fromEntries(Object.keys(wire).map((key,j) => [key,counts[j]]));
  const requests = tokens.check + tokens.patch + tokens.run;
  const responses = tokens.diagnostic + tokens.checked + tokens.result;
  const total = sum(counts);
  assert.equal(total,requests+responses);
  return {tokens,requests,responses,total,nativeDiagnostic,
    totalNative:total-tokens.diagnostic+nativeDiagnostic,
    verified:true,wire,native};
}

module.exports = async function paired(app, tok, binary) {
  if (/[\\/]/.test(binary)) binary = path.resolve(binary);
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'trash-repair-'));
  try {
    const blood = bloodAdapter(binary,cwd);
    const rows = [];
    const trash = trashAdapter(app);
    for (const test of cases) {
      const trashRow = await replay(trash,sources.trash,test,tok);
      const bloodRow = await replay(blood,sources.blood,test,tok);
      const [,good,bad,error] = test;
      rows.push({change:[bad,good],error,trash:trashRow,blood:bloodRow});
    }
    function summary(lang) {
      const data = rows.map(row => row[lang]);
      return {verified:data.filter(x => x.verified).length,
        initial:sum(data.map(x => x.tokens.check)),patch:sum(data.map(x => x.tokens.patch)),
        requests:sum(data.map(x => x.requests)),responses:sum(data.map(x => x.responses)),
        total:sum(data.map(x => x.total)),totalNative:sum(data.map(x => x.totalNative))};
    }
    return {protocol:'paired-repair-v1',tokenizer:'o200k_base',backend:'tiktoken',
      node:process.version,platform:process.platform,arch:process.arch,
      trash:require('../../../package.json').version,blood:blood.version,
      summary:{trash:summary('trash'),blood:summary('blood')},rows};
  } finally {
    fs.rmSync(cwd,{recursive:true,force:true});
  }
};
