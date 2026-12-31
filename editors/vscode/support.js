'use strict';

const compiler = require('./compiler.js');
const identifier = /^[\p{L}_][\p{L}\p{N}_]*/u;
const keywords = {
  RU: 'пусть переменная печать вывод выведи повтори если иначе установи создай переменную со значением увеличь на раз равно функция массив верни пока',
  EN: 'let print show display repeat if else set create variable with value increase by times equals fn array return while',
  ZH: '变量 令 输出 打印 显示 重复 如果 否则 设置 创建变量 值为 增加 次 等于 函数 数组 返回 当'
};
const templates = {
  пусть: 'пусть ${1:x} = ${2:0}', let: 'let ${1:x} = ${2:0}', 变量: '变量 ${1:x} = ${2:0}',
  функция: 'функция $1(x) { верни x }', fn: 'fn $1(x) { return x }', 函数: '函数 $1(x) { 返回 x }',
  если: 'если $1 {\n\t$0\n}', if: 'if $1 {\n\t$0\n}', 如果: '如果 $1 {\n\t$0\n}',
  пока: 'пока $1 {\n\t$0\n}', while: 'while $1 {\n\t$0\n}', 当: '当 $1 {\n\t$0\n}',
  повтори: 'повтори $1 раз {\n\t$0\n}', repeat: 'repeat $1 times {\n\t$0\n}', 重复: '重复 $1 次 {\n\t$0\n}',
  массив: 'массив $1[$2]', array: 'array $1[$2]', 数组: '数组 $1[$2]'
};

const builtins = [];
for (const [lang, list] of Object.entries(keywords)) {
  for (const label of list.split(' ')) {
    builtins.push({ label, kind: 'Keyword', detail: 'Trash · ' + lang, snippet: templates[label] });
  }
}
for (const label of ['i32', 'f64']) builtins.push({ label, kind: 'TypeParameter', detail: 'Trash · тип' });
for (const [arity, list] of [
  [1, 'f64 trunc_i32 floor_f64 abs_f64 round_f32'],
  [2, 'band bor bxor shl shr ushr zero'], [3, 'clear'], [4, 'wread copy'], [5, 'wwrite']
]) {
  for (const name of list.split(' ')) {
    const args = Array.from({ length: arity }, (_, i) => '$' + (i + 1)).join(', ');
    builtins.push({ label: name === 'f64' ? 'f64()' : name, kind: 'Function',
      detail: 'Trash · ' + name + ' (' + arity + ')', snippet: name + '(' + args + ')$0' });
  }
}

// Keep UTF-16 offsets even for escapes and unfinished strings.
function inCode(before) {
  let quoted = false;
  for (let i = 0; i < before.length; i++) {
    if (quoted && before[i] === '\\') i++;
    else if (before[i] === '"') quoted = !quoted;
    else if (!quoted && (before[i] === '#' || before.startsWith('//', i))) return false;
  }
  return !quoted;
}

// The lexer still works on partial declarations where parse() would fail.
function symbols(prefix) {
  const names = new Map();
  if (prefix.length > 40000) return names;
  let tokens;
  try { tokens = compiler.lex(prefix); } catch { return names; }
  const main = new Map();
  let locals = main;
  let depth = 0;
  let params = false;
  for (let i = 0; i < tokens.length; i++) {
    const { k, v } = tokens[i];
    const prev = tokens[i - 1]?.k;
    if (k === '{') depth++;
    if (k === '}') {
      depth = Math.max(0, depth - 1);
      if (!depth) locals = main;
    }
    if (k === ')') params = false;
    if (k !== 'id') continue;
    if (prev === 'fn' || prev === '$') {
      names.set(v, 'Function');
      locals = new Map();
      params = true;
    } else if (['@', 'let', 'array', 'variable', 'createzh'].includes(prev)) {
      if (tokens[i + 1]?.k === '[') names.set(v, 'Field');
      else locals.set(v, 'Variable');
    } else if (params && (prev === '(' || prev === ',')) locals.set(v, 'Variable');
  }
  return new Map([...names, ...locals]);
}

function complete(prefix) {
  const line = prefix.slice(prefix.lastIndexOf('\n') + 1);
  if (!inCode(line)) return [];
  const partial = /[\p{L}\p{N}_]*$/u.exec(line)[0];
  const items = builtins.slice();
  for (const [label, kind] of symbols(prefix.slice(0, prefix.length - partial.length))) {
    items.push({ label, kind, detail: 'Trash · ' + kind });
  }
  return items.filter(item => item.label.startsWith(partial));
}

function check(source) {
  try {
    compiler.verifyPack(source);
    return [];
  } catch (err) {
    const lines = source.slice(0, 40000).split(/\r\n?|\n/);
    const line = Math.min(lines.length - 1, Math.max(0, (err.line || 1) - 1));
    const text = lines[line];
    const start = Math.min(text.length, Math.max(0, (err.column || 1) - 1));
    const tail = text.slice(start);
    const token = identifier.exec(tail);
    const width = token?.index === 0 ? token[0].length : (/^./u.exec(tail)?.[0].length || 0);
    return [{ line, start, end: start + width, message: err.message }];
  }
}

module.exports = { complete, check };
