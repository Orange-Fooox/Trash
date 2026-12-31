'use strict';
// A small VS Code API double for deterministic extension lifecycle checks.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const root = process.env.TRASH_EXTENSION_DIR || path.resolve(__dirname, '..');
const entry = path.join(root, require(path.join(root, 'package.json')).main);

function document(uri, text, languageId = 'trash') {
  return {
    uri, text, languageId, isClosed: false,
    getText(range) { return range ? this.text.slice(0, this.offsetAt(range.end)) : this.text; },
    lineAt(line) { return { text: this.text.split('\n')[line] }; },
    offsetAt({ line, character }) {
      return this.text.split('\n').slice(0, line).reduce((s, v) => s + v.length + 1, character);
    }
  };
}

function setup(t, ...docs) {
  const events = {};
  const context = { subscriptions: [] };
  const errors = new Map();
  const state = { events, errors, enabled: true };
  const workspace = {
    textDocuments: docs,
    getConfiguration: () => ({ get: () => state.enabled })
  };
  for (const name of ['OpenTextDocument', 'CloseTextDocument', 'SaveTextDocument',
    'ChangeConfiguration', 'ChangeTextDocument']) {
    workspace['onDid' + name] = fn => {
      events[name] = fn;
      return { dispose() { delete events[name]; } };
    };
  }
  const api = {
    workspace,
    languages: {
      createDiagnosticCollection: () => ({
        set: (uri, values) => errors.set(uri, values),
        delete: uri => errors.delete(uri),
        dispose: () => errors.clear()
      }),
      registerCompletionItemProvider(id, provider) {
        assert.equal(id, 'trash');
        state.provider = provider;
        return { dispose() {} };
      }
    },
    Range: class {
      constructor(a, b, c, d) {
        this.start = { line: a, character: b };
        this.end = { line: c, character: d };
      }
    },
    Diagnostic: class {
      constructor(range, message, severity) { Object.assign(this, { range, message, severity }); }
    },
    DiagnosticSeverity: { Error: 0 },
    CompletionItem: class {
      constructor(label, kind) { Object.assign(this, { label, kind }); }
    },
    CompletionItemKind: { Keyword: 13, Function: 2, Variable: 5 },
    SnippetString: class { constructor(value) { this.value = value; } }
  };
  const load = createRequire(entry);
  const mod = { exports: {} };
  const run = require('node:vm').compileFunction(fs.readFileSync(entry, 'utf8'), ['require', 'module']);
  run(id => id === 'vscode' ? api : load(id), mod);
  mod.exports.activate(context);
  t.after(() => context.subscriptions.forEach(x => x.dispose()));
  return state;
}

test('API double | activation, open, save, settings and file isolation', t => {
  const first = document('a.trash', 'print missing');
  const second = document('b.trash', '输出 未知');
  const state = setup(t, first, document('x.txt', 'print missing', 'plaintext'));
  const { errors, events } = state;
  assert.equal(errors.size, 1);
  assert.equal(errors.get(first.uri)[0].source, 'Trash');
  events.OpenTextDocument(second);
  assert.equal(errors.get(second.uri)[0].range.start.character, 3);
  second.text = '输出 3';
  events.SaveTextDocument(second);
  assert.equal(errors.get(second.uri).length, 0);
  assert.equal(errors.get(first.uri).length, 1);
  state.enabled = false;
  events.ChangeConfiguration({ affectsConfiguration: key => key === 'trash.diagnostics.enabled' });
  assert.equal(errors.has(first.uri), false);
  state.enabled = true;
  events.ChangeConfiguration({ affectsConfiguration: () => true });
  assert.equal(errors.get(first.uri).length, 1);
});

test('API double | debounce, repair in memory, no stale error on close', async t => {
  const a = document('a.trash', 'печать неизвестно');
  const b = document('b.trash', '');
  const { errors, events } = setup(t, a, b);
  a.text = 'печать ';
  events.ChangeTextDocument({ document: a });
  a.text = 'печать 1';
  events.ChangeTextDocument({ document: a });
  b.text = 'print missing';
  events.ChangeTextDocument({ document: b });
  events.CloseTextDocument(b);
  assert.equal(errors.get(a.uri).length, 1);
  await wait(350);
  assert.equal(errors.get(a.uri).length, 0);
  assert.equal(errors.has(b.uri), false);
});

test('API double | completion item, replacement range and snippet for each language', t => {
  const { provider } = setup(t);
  for (const [prefix, keyword] of [['пу','пусть'], ['le','let'], ['变','变量']]) {
    const doc = document('test.trash', '# test\n  ' + prefix);
    const items = provider.provideCompletionItems(doc, { line: 1, character: 2 + prefix.length });
    const item = items.find(x => x.label === keyword);
    assert.equal(item.kind, 13);
    assert.equal(item.range.start.character, 2);
    assert.equal(item.range.end.character, 2 + prefix.length);
    assert.ok(item.insertText.value.startsWith(keyword));
  }
});

test('API double | replace whole identifier when completing in the middle', t => {
  const { provider } = setup(t);
  const items = provider.provideCompletionItems(document('a.trash', 'печть'), { line: 0, character: 3 });
  const item = items.find(x => x.label === 'печать');
  assert.equal(item.range.start.character, 0);
  assert.equal(item.range.end.character, 5);
});
