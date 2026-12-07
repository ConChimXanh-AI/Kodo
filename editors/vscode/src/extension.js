"use strict";

const path = require("node:path");
const vscode = require("vscode");
const { runKodoCheck, runKodoFormat } = require("./diagnostics_bridge.js");
const { KodoLspClient } = require("./lsp_client.js");

let activeLspClient = null;

function getKodoConfig(documentUri) {
  const config = vscode.workspace.getConfiguration("kodo", documentUri);
  const folder = documentUri ? vscode.workspace.getWorkspaceFolder(documentUri) : undefined;
  const firstFolder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  const workspaceRoot = folder ? folder.uri.fsPath : firstFolder ? firstFolder.uri.fsPath : "";

  return {
    workspaceRoot,
    extensionRoot: path.resolve(__dirname, ".."),
    configuredLspPath: config.get("lspPath", ""),
    configuredCliPath: config.get("cliPath", ""),
    configuredNodePath: config.get("nodePath", "node"),
    useLsp: config.get("useLsp", true),
    checkOnSave: config.get("checkOnSave", true),
    checkOnOpen: config.get("checkOnOpen", true),
    timeoutMs: config.get("timeoutMs", 8000),
  };
}

function toVsRange(lspRange) {
  return new vscode.Range(
    new vscode.Position(lspRange.start.line, lspRange.start.character),
    new vscode.Position(lspRange.end.line, lspRange.end.character),
  );
}

function toVsCodeDiagnosticFromBridge(mapped) {
  const range = new vscode.Range(
    new vscode.Position(mapped.startLine, mapped.startCol),
    new vscode.Position(mapped.endLine, mapped.endCol),
  );
  const severity =
    mapped.severity === "warning"
      ? vscode.DiagnosticSeverity.Warning
      : vscode.DiagnosticSeverity.Error;

  const diagnostic = new vscode.Diagnostic(range, mapped.displayMessage, severity);
  diagnostic.source = "kodo";
  diagnostic.code = mapped.code;
  return diagnostic;
}

function toVsCodeDiagnosticFromLsp(item) {
  const severity =
    item.severity === 2
      ? vscode.DiagnosticSeverity.Warning
      : vscode.DiagnosticSeverity.Error;
  const diagnostic = new vscode.Diagnostic(toVsRange(item.range), item.message, severity);
  diagnostic.source = item.source || "kodo";
  if (item.code) diagnostic.code = item.code;
  return diagnostic;
}

async function activate(context) {
  const collection = vscode.languages.createDiagnosticCollection("kodo");
  const output = vscode.window.createOutputChannel("Kodo");
  const baseCfg = getKodoConfig(undefined);

  if (baseCfg.useLsp) {
    const client = new KodoLspClient({
      ...baseCfg,
      onLog: (line) => output.appendLine(`[lsp] ${line}`),
      onNotification: (method, params) => {
        if (method === "textDocument/publishDiagnostics" && params && typeof params.uri === "string") {
          const uri = vscode.Uri.parse(params.uri);
          const diags = Array.isArray(params.diagnostics)
            ? params.diagnostics.map(toVsCodeDiagnosticFromLsp)
            : [];
          collection.set(uri, diags);
        }
      },
    });

    const firstFolder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
    const rootUri = firstFolder ? firstFolder.uri.toString() : null;
    const ok = await client.start(rootUri);
    if (ok) {
      activeLspClient = client;
      output.appendLine("[lsp] Connected to Kodo Language Server.");
    } else {
      output.appendLine("[lsp] Falling back to CLI diagnostics bridge.");
    }
  }

  async function checkDocumentFallback(document) {
    if (!document || document.languageId !== "kodo" || document.uri.scheme !== "file") {
      return;
    }
    const opts = getKodoConfig(document.uri);
    const result = await runKodoCheck(document.uri.fsPath, opts);
    if (result.error !== null) {
      output.appendLine(`[check] ${document.uri.fsPath}: ${result.error}`);
      collection.delete(document.uri);
      return;
    }
    collection.set(document.uri, result.diagnostics.map(toVsCodeDiagnosticFromBridge));
  }

  function syncOpenToLsp(doc) {
    if (!activeLspClient || !activeLspClient.isRunning() || doc.languageId !== "kodo") return;
    activeLspClient.notify("textDocument/didOpen", {
      textDocument: {
        uri: doc.uri.toString(),
        languageId: "kodo",
        version: doc.version,
        text: doc.getText(),
      },
    });
  }

  context.subscriptions.push(
    collection,
    output,
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (doc.languageId !== "kodo") return;
      if (activeLspClient && activeLspClient.isRunning()) {
        syncOpenToLsp(doc);
      } else if (getKodoConfig(doc.uri).checkOnOpen) {
        void checkDocumentFallback(doc);
      }
    }),
    vscode.workspace.onDidChangeTextDocument((ev) => {
      if (ev.document.languageId !== "kodo") return;
      if (activeLspClient && activeLspClient.isRunning()) {
        activeLspClient.notify("textDocument/didChange", {
          textDocument: {
            uri: ev.document.uri.toString(),
            version: ev.document.version,
          },
          contentChanges: [{ text: ev.document.getText() }],
        });
      }
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc.languageId !== "kodo") return;
      if (activeLspClient && activeLspClient.isRunning()) {
        activeLspClient.notify("textDocument/didSave", {
          textDocument: { uri: doc.uri.toString() },
          text: doc.getText(),
        });
      } else if (getKodoConfig(doc.uri).checkOnSave) {
        void checkDocumentFallback(doc);
      }
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      collection.delete(doc.uri);
      if (activeLspClient && activeLspClient.isRunning() && doc.languageId === "kodo") {
        activeLspClient.notify("textDocument/didClose", {
          textDocument: { uri: doc.uri.toString() },
        });
      }
    }),
    vscode.languages.registerHoverProvider("kodo", {
      async provideHover(doc, pos) {
        if (!activeLspClient || !activeLspClient.isRunning()) return null;
        const res = await activeLspClient.request("textDocument/hover", {
          textDocument: { uri: doc.uri.toString() },
          position: { line: pos.line, character: pos.character },
        });
        if (!res || !res.contents) return null;
        const md = new vscode.MarkdownString(res.contents.value || "");
        return res.range ? new vscode.Hover(md, toVsRange(res.range)) : new vscode.Hover(md);
      },
    }),
    vscode.languages.registerCompletionItemProvider(
      "kodo",
      {
        async provideCompletionItems(doc, pos) {
          if (!activeLspClient || !activeLspClient.isRunning()) return [];
          const items = await activeLspClient.request("textDocument/completion", {
            textDocument: { uri: doc.uri.toString() },
            position: { line: pos.line, character: pos.character },
          });
          if (!Array.isArray(items)) return [];
          return items.map((it) => {
            const ci = new vscode.CompletionItem(it.label, it.kind);
            if (it.detail) ci.detail = it.detail;
            if (it.insertText) ci.insertText = it.insertText;
            if (it.sortText) ci.sortText = it.sortText;
            return ci;
          });
        },
      },
      ".",
    ),
    vscode.languages.registerDefinitionProvider("kodo", {
      async provideDefinition(doc, pos) {
        if (!activeLspClient || !activeLspClient.isRunning()) return null;
        const loc = await activeLspClient.request("textDocument/definition", {
          textDocument: { uri: doc.uri.toString() },
          position: { line: pos.line, character: pos.character },
        });
        if (!loc || !loc.uri || !loc.range) return null;
        return new vscode.Location(vscode.Uri.parse(loc.uri), toVsRange(loc.range));
      },
    }),
    vscode.languages.registerRenameProvider("kodo", {
      async prepareRename(doc, pos) {
        if (!activeLspClient || !activeLspClient.isRunning()) {
          throw new Error("Kodo Language Server is not active.");
        }
        const prep = await activeLspClient.request("textDocument/prepareRename", {
          textDocument: { uri: doc.uri.toString() },
          position: { line: pos.line, character: pos.character },
        });
        if (!prep || !prep.range) {
          throw new Error("Cannot rename this element.");
        }
        return { range: toVsRange(prep.range), placeholder: prep.placeholder || "" };
      },
      async provideRenameEdits(doc, pos, newName) {
        if (!activeLspClient || !activeLspClient.isRunning()) return null;
        const wsEdit = await activeLspClient.request("textDocument/rename", {
          textDocument: { uri: doc.uri.toString() },
          position: { line: pos.line, character: pos.character },
          newName,
        });
        if (!wsEdit || !wsEdit.changes) return null;
        const out = new vscode.WorkspaceEdit();
        for (const [uriStr, edits] of Object.entries(wsEdit.changes)) {
          const targetUri = vscode.Uri.parse(uriStr);
          for (const e of edits) {
            out.replace(targetUri, toVsRange(e.range), e.newText);
          }
        }
        return out;
      },
    }),
    vscode.languages.registerDocumentFormattingEditProvider("kodo", {
      async provideDocumentFormattingEdits(doc) {
        if (!activeLspClient || !activeLspClient.isRunning()) return [];
        const edits = await activeLspClient.request("textDocument/formatting", {
          textDocument: { uri: doc.uri.toString() },
          options: { tabSize: 2, insertSpaces: true },
        });
        if (!Array.isArray(edits)) return [];
        return edits.map((e) => vscode.TextEdit.replace(toVsRange(e.range), e.newText));
      },
    }),
    vscode.commands.registerCommand("kodo.checkFile", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.document.languageId !== "kodo") {
        vscode.window.showInformationMessage("Open a .kd file to check with Kodo.");
        return;
      }
      if (activeLspClient && activeLspClient.isRunning()) {
        syncOpenToLsp(editor.document);
        return;
      }
      if (editor.document.isDirty) await editor.document.save();
      await checkDocumentFallback(editor.document);
    }),
    vscode.commands.registerCommand("kodo.formatFile", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.document.languageId !== "kodo") {
        vscode.window.showInformationMessage("Open a .kd file to format with Kodo.");
        return;
      }
      if (activeLspClient && activeLspClient.isRunning()) {
        await vscode.commands.executeCommand("editor.action.formatDocument");
        return;
      }
      if (editor.document.isDirty) await editor.document.save();
      const opts = getKodoConfig(editor.document.uri);
      const res = await runKodoFormat(editor.document.uri.fsPath, opts);
      if (!res.ok) {
        vscode.window.showErrorMessage(`Kodo format failed: ${res.error || "unknown error"}`);
        return;
      }
      await checkDocumentFallback(editor.document);
    }),
  );

  for (const doc of vscode.workspace.textDocuments) {
    if (doc.languageId !== "kodo") continue;
    if (activeLspClient && activeLspClient.isRunning()) {
      syncOpenToLsp(doc);
    } else if (getKodoConfig(doc.uri).checkOnOpen) {
      void checkDocumentFallback(doc);
    }
  }
}

async function deactivate() {
  if (activeLspClient) {
    await activeLspClient.stop();
    activeLspClient = null;
  }
}

module.exports = {
  activate,
  deactivate,
};
