'use strict';
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tm = require('vscode-textmate');
const onig = require('vscode-oniguruma');

const root = process.env.TRASH_EXTENSION_DIR || path.resolve(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const compiler = require(path.join(root, 'compiler.js'));
const { check, complete } = require(path.join(root, 'support.js'));
const example = lang => fs.readFileSync(path.join(__dirname, 'examples', lang + '.trash'), 'utf8');
let grammar;
before(async () => {
  await onig.loadWASM(fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')));
  const def = pkg.contributes.grammars[0];
  const registry = new tm.Registry({
    onigLib: Promise.resolve({
      createOnigScanner: p => new onig.OnigScanner(p),
      createOnigString: s => new onig.OnigString(s)
    }),
    loadGrammar: async name => name === def.scopeName ? require(path.join(root, def.path)) : null
  });
  grammar = await registry.loadGrammar('source.trash');
});

function scopes(line) {
  return grammar.tokenizeLine(line, tm.INITIAL).tokens.map(t => [
    line.slice(t.startIndex, t.endIndex).trim(), t.scopes.at(-1)
  ]);
}
function expectToken(tokens, text, scope) {
  assert.ok(tokens.some(([word, actual]) => word === text && actual === scope + '.trash'),
    JSON.stringify({ text, scope, tokens }));
}

test('manifest and verbatim local compiler', () => {
  const lang = pkg.contributes.languages[0];
  assert.equal(lang.id, 'trash');
  assert.ok(lang.extensions.includes('.trash'));
  assert.equal(pkg.contributes.grammars[0].language, lang.id);
  assert.ok(fs.existsSync(path.join(root, pkg.main)));
  assert.deepEqual(fs.readFileSync(path.join(root, 'compiler.js')),
    fs.readFileSync(path.join(__dirname, '../../../compiler.js')));
  const { pattern, flags } = require(path.join(root, lang.configuration)).wordPattern;
  const word = new RegExp(pattern, flags);
  for (const name of ['счёт2', 'sum_2', '合计2']) assert.equal(word.exec(name)[0], name);
});

for (const [lang, decl, fn, ret, out, name, unknown, create] of [
  ['ru', 'пусть', 'функция', 'верни', 'печать', 'счёт', 'ошибка', 'создай переменную x со значением 1'],
  ['en', 'let', 'fn', 'return', 'print', 'count', 'missing', 'create variable x with value 1'],
  ['zh', '变量', '函数', '返回', '输出', '数量', '未知', '创建变量 x 值为 1']
]) {
  test(lang + ' | compile, validate WASM, execute fixture', async () => {
    const result = compiler.verifyPack(example(lang));
    assert.deepEqual(check(example(lang)), []);
    assert.equal(WebAssembly.validate(result.bytes), true);
    assert.deepEqual((await compiler.run(result.bytes)).output, ['8']);
    assert.deepEqual(check(create + '\n' + out + ' x'), []);
    assert.deepEqual(check(decl + ' ' + name + ' = 1\n' + out + ' ' + name), []);
  });
  test(lang + ' | TextMate declaration, function, control, output and boundaries', () => {
    const tokens = scopes(fn + ' ' + name + '(x) { ' + ret + ' x }');
    expectToken(tokens, name, 'entity.name.function');
    expectToken(tokens, ret, 'keyword.control');
    expectToken(scopes(decl + ' x = 1'), decl, 'storage.type');
    expectToken(scopes(out + ' "x"'), out, 'keyword.other');
    assert.equal(scopes(decl + '_abc').length, 1);
    assert.equal(scopes(decl + '_abc')[0][1], 'source.trash');
  });
  test(lang + ' | completion keywords, snippets, symbols and scope', () => {
    assert.ok(complete(out.slice(0, 1)).some(x => x.label === out));
    assert.ok(complete(fn.slice(0, 1)).some(x => x.label === fn && x.snippet.includes(ret)));
    const source = decl + ' ' + name + ' = 1\n' + out + ' ' + name[0];
    assert.ok(complete(source).some(x => x.label === name && x.kind === 'Variable'));
    const inner = fn + ' f(' + name + '){ ' + ret + ' ';
    assert.ok(complete(inner).some(x => x.label === name));
    const outer = complete(inner + '1 }\n');
    assert.ok(!outer.some(x => x.label === name));
    assert.ok(outer.some(x => x.label === 'f' && x.kind === 'Function'));
  });
  test(lang + ' | error location, Unicode, CRLF, repair', () => {
    const source = decl + ' ' + name + ' = 2\r\n' + out + ' ';
    const [d] = check(source + unknown);
    assert.ok(d.message.includes(unknown));
    assert.deepEqual([d.line, d.start, d.end], [1, out.length + 1, out.length + 1 + unknown.length]);
    assert.deepEqual(check(source + name), []);
    assert.match(check(decl + ' x = ')[0].message, /выражение/);
  });
}

test('RU, EN, ZH produce identical WASM bytes', () => {
  const bytes = ['ru','en','zh'].map(lang => compiler.verifyPack(example(lang)).bytes);
  assert.deepEqual(bytes[0], bytes[1]);
  assert.deepEqual(bytes[1], bytes[2]);
});
test('all keyword completions agree with compiler lexer and TextMate', () => {
  const words = complete('').filter(x => x.kind === 'Keyword');
  assert.equal(new Set(words.map(x => x.label)).size, 59);
  for (const { label } of words) {
    assert.notEqual(compiler.lex(label)[0].k, 'id', label);
    assert.match(scopes(label)[0][1], /^(?:storage\.type|keyword\.(?:control|other))\.trash$/, label);
  }
});
test('strings, escapes, comments, numeric types, intrinsics and compact syntax', () => {
  const tokens = scopes('@x:f64=1.5; >trunc_i32(x) // comment');
  expectToken(tokens, '1.5', 'constant.numeric.float');
  expectToken(tokens, 'f64', 'storage.type.numeric');
  expectToken(tokens, 'trunc_i32', 'support.function.intrinsic');
  expectToken(tokens, '// comment', 'comment.line.double-slash');
  expectToken(scopes('>"x\\n" # note'), '\\n', 'constant.character.escape');
  expectToken(scopes('>"x\\n" # note'), '# note', 'comment.line.number-sign');
  expectToken(scopes('$f(n){^n+1}'), 'f', 'entity.name.function');
  assert.deepEqual(check('@x:f64=1.5; >trunc_i32(x)'), []);
  assert.deepEqual(check('пусть x=1; if x { 输出 x }'), []);
});
test('ignore strings and comments, retain code after string', () => {
  for (const s of ['print "le', '>"a\\" le', '// le', '# le']) assert.deepEqual(complete(s), []);
  assert.ok(complete('>"#"; le').some(item => item.label === 'let'));
  assert.ok(complete('@buffer[3]; bu').some(item => item.label === 'buffer'));
  assert.ok(complete('trun').some(item => item.label === 'trunc_i32'));
});
test('diagnostics use compiler limits and never run user code', () => {
  assert.match(check('print 1.5')[0].message, /Type mismatch/);
  assert.match(check(' '.repeat(40001))[0].message, /40 000/);
  assert.deepEqual(check('while 1 { print 1 }'), []);
  assert.deepEqual(check('print 1/0'), []);
  assert.equal(check('>"😀"; >bad')[0].start, 8);
});
