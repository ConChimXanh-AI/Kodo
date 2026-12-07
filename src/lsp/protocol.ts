import { fileURLToPath, pathToFileURL } from "node:url";
import type { Span } from "../diagnostics/diagnostic.js";

export interface LspPosition {
  readonly line: number;
  readonly character: number;
}

export interface LspRange {
  readonly start: LspPosition;
  readonly end: LspPosition;
}

export interface LspLocation {
  readonly uri: string;
  readonly range: LspRange;
}

export interface LspTextEdit {
  readonly range: LspRange;
  readonly newText: string;
}

export interface LspWorkspaceEdit {
  readonly changes: Readonly<Record<string, readonly LspTextEdit[]>>;
}

export interface LspDiagnostic {
  readonly range: LspRange;
  readonly severity: 1 | 2 | 3 | 4;
  readonly code: string;
  readonly source: "kodo";
  readonly message: string;
}

export interface LspHover {
  readonly contents: {
    readonly kind: "markdown";
    readonly value: string;
  };
  readonly range?: LspRange;
}

export const CompletionItemKind = {
  Text: 1,
  Method: 2,
  Function: 3,
  Constructor: 4,
  Field: 5,
  Variable: 6,
  Class: 7,
  Module: 9,
  Property: 10,
  Enum: 13,
  Keyword: 14,
  Snippet: 15,
  EnumMember: 20,
  Constant: 21,
  Struct: 22,
  TypeParameter: 25,
} as const;

export type CompletionKindValue = (typeof CompletionItemKind)[keyof typeof CompletionItemKind];

export interface LspCompletionItem {
  readonly label: string;
  readonly kind: CompletionKindValue;
  readonly detail?: string;
  readonly documentation?: string;
  readonly insertText?: string;
  readonly sortText?: string;
}

export interface JsonRpcMessage {
  readonly jsonrpc: "2.0";
  readonly id?: number | string | null;
  readonly method?: string;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: {
    readonly code: number;
    readonly message: string;
    readonly data?: unknown;
  };
}

export const MAX_LSP_MESSAGE_BYTES = 16 * 1024 * 1024;
const HEADER_DELIM = Buffer.from("\r\n\r\n", "ascii");

export function spanToLspRange(span: Span): LspRange {
  const startLine = Math.max(0, span.line - 1);
  const startChar = Math.max(0, span.col - 1);
  const endLine = Math.max(startLine, span.endLine - 1);
  const rawEndChar = Math.max(0, span.endCol - 1);
  const endChar = endLine === startLine ? Math.max(startChar, rawEndChar) : rawEndChar;

  return {
    start: { line: startLine, character: startChar },
    end: { line: endLine, character: endChar },
  };
}

export function rangeContainsPosition(range: LspRange, pos: LspPosition): boolean {
  if (pos.line < range.start.line || pos.line > range.end.line) return false;
  if (pos.line === range.start.line && pos.character < range.start.character) return false;
  if (pos.line === range.end.line && pos.character > range.end.character) return false;
  return true;
}

export function uriToFilePath(uri: string): string {
  if (uri.startsWith("file://")) {
    try {
      return fileURLToPath(uri);
    } catch {
      return uri;
    }
  }
  return uri;
}

export function filePathToUri(filePath: string): string {
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(filePath)) {
    return filePath;
  }
  return pathToFileURL(filePath).href;
}

export function encodeLspMessage(payload: JsonRpcMessage): Buffer {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii");
  return Buffer.concat([header, body]);
}

export type MessageCallback = (msg: JsonRpcMessage) => void;
export type ErrorCallback = (code: number, message: string) => void;

/**
 * Byte-accurate LSP framing parser over raw Buffer chunks.
 * Safely handles multi-byte UTF-8 payloads, split chunks, and pipelined frames.
 */
export class LspFrameParser {
  private buffer: Buffer = Buffer.alloc(0);
  private readonly onMessage: MessageCallback;
  private readonly onError: ErrorCallback;

  constructor(onMessage: MessageCallback, onError: ErrorCallback) {
    this.onMessage = onMessage;
    this.onError = onError;
  }

  public feed(chunk: Buffer | string): void {
    const incoming = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
    if (incoming.length === 0) return;

    this.buffer = this.buffer.length === 0 ? incoming : Buffer.concat([this.buffer, incoming]);

    while (true) {
      const delimIdx = this.buffer.indexOf(HEADER_DELIM);
      if (delimIdx < 0) {
        if (this.buffer.length > 65536) {
          this.buffer = Buffer.alloc(0);
          this.onError(-32700, "LSP header exceeded maximum size without CRLFCRLF");
        }
        return;
      }

      const headerStr = this.buffer.subarray(0, delimIdx).toString("ascii");
      const match = /Content-Length:\s*(\d+)/i.exec(headerStr);
      if (match === null || match[1] === undefined) {
        this.buffer = this.buffer.subarray(delimIdx + 4);
        this.onError(-32700, "Missing Content-Length header");
        continue;
      }

      const contentLength = Number(match[1]);
      if (!Number.isFinite(contentLength) || contentLength < 0 || contentLength > MAX_LSP_MESSAGE_BYTES) {
        this.buffer = Buffer.alloc(0);
        this.onError(-32600, `Invalid or oversized Content-Length: ${match[1]}`);
        return;
      }

      const bodyStart = delimIdx + 4;
      const frameEnd = bodyStart + contentLength;
      if (this.buffer.length < frameEnd) {
        return;
      }

      const bodyText = this.buffer.subarray(bodyStart, frameEnd).toString("utf8");
      this.buffer = this.buffer.subarray(frameEnd);

      let parsed: unknown;
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        this.onError(-32700, "Invalid JSON payload");
        continue;
      }

      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        this.onError(-32600, "JSON-RPC payload must be an object");
        continue;
      }

      this.onMessage(parsed as JsonRpcMessage);
    }
  }

  public reset(): void {
    this.buffer = Buffer.alloc(0);
  }
}
