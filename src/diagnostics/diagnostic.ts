export type Severity = "error" | "warning";

export interface Span {
  readonly file: string;
  readonly line: number;
  readonly col: number;
  readonly endLine: number;
  readonly endCol: number;
}

export interface DiagnosticFix {
  readonly span: Span;
  readonly replacement: string;
}

export interface Diagnostic {
  readonly code: string;
  readonly severity: Severity;
  readonly span: Span;
  readonly message: string;
  readonly hint: string;
  readonly expected: string | null;
  readonly found: string | null;
  readonly fix: DiagnosticFix | null;
}

export interface DiagnosticReport {
  readonly ok: boolean;
  readonly version: "0.1";
  readonly diagnostics: readonly Diagnostic[];
}

export interface CreateDiagnosticInput {
  readonly code: string;
  readonly severity?: Severity;
  readonly span: Span;
  readonly message: string;
  readonly hint: string;
  readonly expected?: string | null;
  readonly found?: string | null;
  readonly fix?: DiagnosticFix | null;
}

export function makeSpan(
  file: string,
  line: number,
  col: number,
  endLine = line,
  endCol = col,
): Span {
  return { file, line, col, endLine, endCol };
}

export function mergeSpan(start: Span, end: Span): Span {
  return {
    file: start.file,
    line: start.line,
    col: start.col,
    endLine: end.endLine,
    endCol: end.endCol,
  };
}

export function createDiagnostic(input: CreateDiagnosticInput): Diagnostic {
  return {
    code: input.code,
    severity: input.severity ?? "error",
    span: input.span,
    message: input.message,
    hint: input.hint,
    expected: input.expected ?? null,
    found: input.found ?? null,
    fix: input.fix ?? null,
  };
}

export function buildReport(diagnostics: readonly Diagnostic[]): DiagnosticReport {
  const hasError = diagnostics.some((d) => d.severity === "error");
  return {
    ok: !hasError,
    version: "0.1",
    diagnostics,
  };
}

export function formatDiagnosticsJson(
  diagnostics: readonly Diagnostic[],
  pretty = false,
): string {
  const report = buildReport(diagnostics);
  return pretty ? JSON.stringify(report, null, 2) : JSON.stringify(report);
}

export function formatDiagnosticsPretty(
  diagnostics: readonly Diagnostic[],
  sources?: Readonly<Record<string, string>>,
): string {
  if (diagnostics.length === 0) {
    return "OK: 0 diagnostics.";
  }

  const lines: string[] = [];
  for (const diag of diagnostics) {
    const { span } = diag;
    lines.push(
      `${diag.severity}[${diag.code}] ${span.file}:${span.line}:${span.col}: ${diag.message}`,
    );

    const src = sources?.[span.file];
    if (src !== undefined) {
      const srcLines = src.split(/\r?\n/);
      const rawLine = srcLines[span.line - 1];
      if (rawLine !== undefined) {
        const lineNum = String(span.line);
        const pad = " ".repeat(lineNum.length);
        lines.push(`${pad} |`);
        lines.push(`${lineNum} | ${rawLine}`);
        const caretStart = Math.max(1, span.col);
        const rawEnd =
          span.endLine === span.line ? Math.max(caretStart + 1, span.endCol) : rawLine.length + 1;
        const caretLen = Math.max(1, Math.min(rawEnd - caretStart, rawLine.length + 2 - caretStart));
        lines.push(`${pad} | ${" ".repeat(caretStart - 1)}${"^".repeat(caretLen)}`);
      }
    }

    if (diag.expected !== null || diag.found !== null) {
      const exp = diag.expected ?? "<any>";
      const fnd = diag.found ?? "<none>";
      lines.push(`  expected: ${exp} | found: ${fnd}`);
    }
    if (diag.hint.length > 0) {
      lines.push(`  hint: ${diag.hint}`);
    }
  }
  return lines.join("\n");
}
