#!/usr/bin/env node
import path from "node:path";
import {
  type AnalyzedDocument,
  analyzeDocument,
  getCompletionsAtPosition,
  getDefinitionAtPosition,
  getFormattingEdits,
  getHoverAtPosition,
  getRenameEdits,
  validateRenameTarget,
} from "./analyzer.js";
import {
  encodeLspMessage,
  type JsonRpcMessage,
  LspFrameParser,
  type LspPosition,
  type LspRange,
  uriToFilePath,
} from "./protocol.js";

interface ManagedDoc {
  current: AnalyzedDocument;
  lastGood: AnalyzedDocument | null;
}

interface ContentChangeEvent {
  readonly range?: LspRange;
  readonly text: string;
}

const MAX_OPEN_DOCUMENTS = 256;

function offsetAtPosition(text: string, pos: LspPosition): number {
  if (pos.line <= 0) {
    return Math.max(0, Math.min(text.length, pos.character));
  }
  let line = 0;
  let idx = 0;
  while (idx < text.length && line < pos.line) {
    if (text.charCodeAt(idx) === 10) {
      line += 1;
    }
    idx += 1;
  }
  if (line < pos.line) return text.length;

  let lineEnd = text.indexOf("\n", idx);
  if (lineEnd < 0) lineEnd = text.length;
  if (lineEnd > idx && text.charCodeAt(lineEnd - 1) === 13) {
    lineEnd -= 1;
  }
  return Math.min(lineEnd, idx + Math.max(0, pos.character));
}

export function applyContentChanges(
  initialText: string,
  changes: readonly ContentChangeEvent[],
): string {
  let text = initialText;
  for (const change of changes) {
    if (change.range === undefined) {
      text = change.text;
    } else {
      const startOff = offsetAtPosition(text, change.range.start);
      const endOff = Math.max(startOff, offsetAtPosition(text, change.range.end));
      text = text.slice(0, startOff) + change.text + text.slice(endOff);
    }
  }
  return text;
}

function asObject(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function extractDocAndPos(params: unknown): { readonly uri: string; readonly position: LspPosition } | null {
  const obj = asObject(params);
  if (obj === null) return null;
  const td = asObject(obj["textDocument"]);
  const pos = asObject(obj["position"]);
  if (td === null || pos === null) return null;
  const uri = td["uri"];
  const line = pos["line"];
  const character = pos["character"];
  if (typeof uri !== "string" || typeof line !== "number" || typeof character !== "number") {
    return null;
  }
  return {
    uri,
    position: {
      line: Math.max(0, Math.trunc(line)),
      character: Math.max(0, Math.trunc(character)),
    },
  };
}

export class KodoLanguageServer {
  private readonly documents = new Map<string, ManagedDoc>();
  private readonly sendFn: (msg: JsonRpcMessage) => void;
  private readonly exitFn: (code: number) => void;
  private shutdownReceived = false;

  constructor(
    sendFn: (msg: JsonRpcMessage) => void,
    exitFn: (code: number) => void = (code) => process.exit(code),
  ) {
    this.sendFn = sendFn;
    this.exitFn = exitFn;
  }

  public getOpenDocumentCount(): number {
    return this.documents.size;
  }

  public handleProtocolError(code: number, message: string): void {
    this.sendFn({
      jsonrpc: "2.0",
      id: null,
      error: { code, message },
    });
  }

  public handleMessage(msg: JsonRpcMessage): void {
    const method = msg.method;
    const hasId = msg.id !== undefined;

    if (typeof method !== "string") {
      if (hasId) {
        this.replyError(msg.id ?? null, -32600, "Invalid Request: missing method");
      }
      return;
    }

    if (method === "exit") {
      this.documents.clear();
      this.exitFn(this.shutdownReceived ? 0 : 1);
      return;
    }

    if (this.shutdownReceived && hasId) {
      this.replyError(msg.id ?? null, -32600, "Server is shutting down");
      return;
    }

    try {
      switch (method) {
        case "initialize": {
          this.replyResult(msg.id ?? null, {
            capabilities: {
              textDocumentSync: {
                openClose: true,
                change: 1,
                save: { includeText: true },
              },
              hoverProvider: true,
              completionProvider: {
                triggerCharacters: ["."],
                resolveProvider: false,
              },
              definitionProvider: true,
              renameProvider: {
                prepareProvider: true,
              },
              documentFormattingProvider: true,
            },
            serverInfo: {
              name: "kodo-lsp",
              version: "0.1.0",
            },
          });
          return;
        }

        case "initialized":
        case "$/setTrace":
        case "$/cancelRequest":
          return;

        case "shutdown": {
          this.shutdownReceived = true;
          this.documents.clear();
          this.replyResult(msg.id ?? null, null);
          return;
        }

        case "textDocument/didOpen": {
          const obj = asObject(msg.params);
          const td = obj !== null ? asObject(obj["textDocument"]) : null;
          if (td !== null && typeof td["uri"] === "string" && typeof td["text"] === "string") {
            const version = typeof td["version"] === "number" ? td["version"] : 1;
            this.upsertDocument(td["uri"], td["text"], version);
          }
          return;
        }

        case "textDocument/didChange": {
          const obj = asObject(msg.params);
          const td = obj !== null ? asObject(obj["textDocument"]) : null;
          const changesRaw = obj !== null ? obj["contentChanges"] : null;
          if (td !== null && typeof td["uri"] === "string" && Array.isArray(changesRaw)) {
            const uri = td["uri"];
            const version = typeof td["version"] === "number" ? td["version"] : 1;
            const existing = this.documents.get(uri)?.current.text ?? "";
            const validChanges: ContentChangeEvent[] = [];
            for (const item of changesRaw) {
              const cObj = asObject(item);
              if (cObj !== null && typeof cObj["text"] === "string") {
                const rObj = asObject(cObj["range"]);
                if (rObj !== null) {
                  const s = asObject(rObj["start"]);
                  const e = asObject(rObj["end"]);
                  if (
                    s !== null &&
                    e !== null &&
                    typeof s["line"] === "number" &&
                    typeof s["character"] === "number" &&
                    typeof e["line"] === "number" &&
                    typeof e["character"] === "number"
                  ) {
                    validChanges.push({
                      range: {
                        start: { line: s["line"], character: s["character"] },
                        end: { line: e["line"], character: e["character"] },
                      },
                      text: cObj["text"],
                    });
                    continue;
                  }
                }
                validChanges.push({ text: cObj["text"] });
              }
            }
            const nextText = applyContentChanges(existing, validChanges);
            this.upsertDocument(uri, nextText, version);
          }
          return;
        }

        case "textDocument/didSave": {
          const obj = asObject(msg.params);
          const td = obj !== null ? asObject(obj["textDocument"]) : null;
          if (td !== null && typeof td["uri"] === "string") {
            const uri = td["uri"];
            if (typeof obj?.["text"] === "string") {
              const prevVer = this.documents.get(uri)?.current.version ?? 1;
              this.upsertDocument(uri, obj["text"], prevVer + 1);
            } else {
              const managed = this.documents.get(uri);
              if (managed !== undefined) {
                this.publishDiagnostics(uri, managed.current);
              }
            }
          }
          return;
        }

        case "textDocument/didClose": {
          const obj = asObject(msg.params);
          const td = obj !== null ? asObject(obj["textDocument"]) : null;
          if (td !== null && typeof td["uri"] === "string") {
            const uri = td["uri"];
            this.documents.delete(uri);
            this.sendFn({
              jsonrpc: "2.0",
              method: "textDocument/publishDiagnostics",
              params: { uri, diagnostics: [] },
            });
          }
          return;
        }

        case "textDocument/hover": {
          const req = extractDocAndPos(msg.params);
          if (req === null) {
            this.replyResult(msg.id ?? null, null);
            return;
          }
          const managed = this.documents.get(req.uri);
          if (managed === undefined) {
            this.replyResult(msg.id ?? null, null);
            return;
          }
          const hover =
            getHoverAtPosition(managed.current, req.position) ??
            (managed.lastGood !== null ? getHoverAtPosition(managed.lastGood, req.position) : null);
          this.replyResult(msg.id ?? null, hover);
          return;
        }

        case "textDocument/completion": {
          const req = extractDocAndPos(msg.params);
          if (req === null) {
            this.replyResult(msg.id ?? null, []);
            return;
          }
          const managed = this.documents.get(req.uri);
          if (managed === undefined) {
            this.replyResult(msg.id ?? null, []);
            return;
          }
          const items = getCompletionsAtPosition(
            managed.current,
            managed.lastGood,
            req.position,
          );
          this.replyResult(msg.id ?? null, items);
          return;
        }

        case "textDocument/definition": {
          const req = extractDocAndPos(msg.params);
          if (req === null) {
            this.replyResult(msg.id ?? null, null);
            return;
          }
          const managed = this.documents.get(req.uri);
          if (managed === undefined) {
            this.replyResult(msg.id ?? null, null);
            return;
          }
          const loc =
            getDefinitionAtPosition(managed.current, req.position) ??
            (managed.lastGood !== null
              ? getDefinitionAtPosition(managed.lastGood, req.position)
              : null);
          this.replyResult(msg.id ?? null, loc);
          return;
        }

        case "textDocument/prepareRename": {
          const req = extractDocAndPos(msg.params);
          if (req === null) {
            this.replyResult(msg.id ?? null, null);
            return;
          }
          const managed = this.documents.get(req.uri);
          if (managed === undefined) {
            this.replyResult(msg.id ?? null, null);
            return;
          }
          const valid = validateRenameTarget(managed.current, req.position);
          if (valid === null) {
            this.replyError(msg.id ?? null, -32602, "Cannot rename this element.");
            return;
          }
          this.replyResult(msg.id ?? null, {
            range: valid.hit.range,
            placeholder: valid.hit.symbol.name,
          });
          return;
        }

        case "textDocument/rename": {
          const req = extractDocAndPos(msg.params);
          const obj = asObject(msg.params);
          const newName = obj !== null && typeof obj["newName"] === "string" ? obj["newName"] : "";
          if (req === null) {
            this.replyError(msg.id ?? null, -32602, "Invalid rename parameters.");
            return;
          }
          const managed = this.documents.get(req.uri);
          if (managed === undefined) {
            this.replyResult(msg.id ?? null, null);
            return;
          }
          const res = getRenameEdits(managed.current, req.position, newName);
          if (res.error !== null) {
            this.replyError(msg.id ?? null, -32602, res.error);
            return;
          }
          this.replyResult(msg.id ?? null, res.edit);
          return;
        }

        case "textDocument/formatting": {
          const obj = asObject(msg.params);
          const td = obj !== null ? asObject(obj["textDocument"]) : null;
          const uri = td !== null && typeof td["uri"] === "string" ? td["uri"] : null;
          if (uri === null) {
            this.replyResult(msg.id ?? null, []);
            return;
          }
          const managed = this.documents.get(uri);
          if (managed === undefined) {
            this.replyResult(msg.id ?? null, []);
            return;
          }
          const edits = getFormattingEdits(managed.current);
          this.replyResult(msg.id ?? null, edits);
          return;
        }

        default: {
          if (hasId) {
            this.replyError(msg.id ?? null, -32601, `Method not found: ${method}`);
          }
          return;
        }
      }
    } catch (err) {
      if (hasId) {
        const message = err instanceof Error ? err.message : "Internal LSP error";
        this.replyError(msg.id ?? null, -32603, message);
      }
    }
  }

  private upsertDocument(uri: string, text: string, version: number): void {
    if (!this.documents.has(uri) && this.documents.size >= MAX_OPEN_DOCUMENTS) {
      const oldestKey = this.documents.keys().next().value;
      if (oldestKey !== undefined) {
        this.documents.delete(oldestKey);
      }
    }

    const fileLabel = uriToFilePath(uri);
    const analyzed = analyzeDocument(uri, fileLabel, text, version);
    const prev = this.documents.get(uri);
    const nextLastGood =
      analyzed.rawDiagnostics.length === 0
        ? analyzed
        : prev?.lastGood ?? (analyzed.symbols.length > 0 ? analyzed : null);

    this.documents.set(uri, {
      current: analyzed,
      lastGood: nextLastGood,
    });

    this.publishDiagnostics(uri, analyzed);
  }

  private publishDiagnostics(uri: string, doc: AnalyzedDocument): void {
    this.sendFn({
      jsonrpc: "2.0",
      method: "textDocument/publishDiagnostics",
      params: {
        uri,
        version: doc.version,
        diagnostics: doc.lspDiagnostics,
      },
    });
  }

  private replyResult(id: number | string | null, result: unknown): void {
    this.sendFn({
      jsonrpc: "2.0",
      id,
      result,
    });
  }

  private replyError(id: number | string | null, code: number, message: string): void {
    this.sendFn({
      jsonrpc: "2.0",
      id,
      error: { code, message },
    });
  }
}

export function startStdioLspServer(): KodoLanguageServer {
  const server = new KodoLanguageServer(
    (msg) => {
      process.stdout.write(encodeLspMessage(msg));
    },
    (code) => {
      process.exit(code);
    },
  );

  const parser = new LspFrameParser(
    (msg) => server.handleMessage(msg),
    (code, message) => server.handleProtocolError(code, message),
  );

  process.stdin.on("data", (chunk: Buffer) => {
    parser.feed(chunk);
  });

  process.stdin.on("end", () => {
    process.exit(0);
  });

  process.stdin.resume();
  return server;
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isMain) {
  startStdioLspServer();
}
