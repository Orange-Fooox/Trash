'use strict';

const vscode = require('vscode');
const { complete, check } = require('./support.js');

function activate(context) {
  const diagnostics = vscode.languages.createDiagnosticCollection('trash');
  const pending = new Map();
  const active = doc => doc.languageId === 'trash' && !doc.isClosed;

  function cancel(doc) {
    const key = doc.uri.toString();
    clearTimeout(pending.get(key));
    pending.delete(key);
  }

  function validate(doc) {
    cancel(doc);
    if (!active(doc)) return;
    if (!vscode.workspace.getConfiguration('trash', doc.uri).get('diagnostics.enabled', true)) {
      diagnostics.delete(doc.uri);
      return;
    }
    const result = check(doc.getText()).map(({ line, start, end, message }) => {
      const range = new vscode.Range(line, start, line, end);
      const d = new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Error);
      d.source = 'Trash';
      return d;
    });
    diagnostics.set(doc.uri, result);
  }

  const provider = {
    provideCompletionItems(doc, pos) {
      const lineText = doc.lineAt(pos.line).text;
      const head = lineText.slice(0, pos.character);
      const word = /[\p{L}\p{N}_]*$/u.exec(head)[0];
      const suffix = /^[\p{L}\p{N}_]*/u.exec(lineText.slice(pos.character))[0];
      const range = new vscode.Range(pos.line, pos.character - word.length,
        pos.line, pos.character + suffix.length);
      const prefix = doc.offsetAt(pos) <= 40000
        ? doc.getText(new vscode.Range(0, 0, pos.line, pos.character)) : head;
      return complete(prefix).map(({ label, kind, detail, snippet }) => {
        const item = new vscode.CompletionItem(label, vscode.CompletionItemKind[kind]);
        item.range = range;
        item.detail = detail;
        if (snippet) item.insertText = new vscode.SnippetString(snippet);
        return item;
      });
    }
  };

  const ws = vscode.workspace;
  context.subscriptions.push(
    diagnostics,
    vscode.languages.registerCompletionItemProvider('trash', provider),
    ws.onDidOpenTextDocument(validate),
    ws.onDidSaveTextDocument(validate),
    ws.onDidChangeTextDocument(({ document }) => {
      if (!active(document)) return;
      cancel(document);
      pending.set(document.uri.toString(), setTimeout(() => validate(document), 250));
    }),
    ws.onDidCloseTextDocument(doc => {
      cancel(doc);
      diagnostics.delete(doc.uri);
    }),
    ws.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('trash.diagnostics.enabled')) ws.textDocuments.forEach(validate);
    }),
    { dispose() { pending.forEach(clearTimeout); pending.clear(); } }
  );
  ws.textDocuments.forEach(validate);
}

module.exports = { activate };
