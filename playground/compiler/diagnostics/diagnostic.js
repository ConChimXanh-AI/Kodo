export function makeSpan(file, line, col, endLine = line, endCol = col) {
    return { file, line, col, endLine, endCol };
}
export function mergeSpan(start, end) {
    return {
        file: start.file,
        line: start.line,
        col: start.col,
        endLine: end.endLine,
        endCol: end.endCol,
    };
}
export function createDiagnostic(input) {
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
export function buildReport(diagnostics) {
    const hasError = diagnostics.some((d) => d.severity === "error");
    return {
        ok: !hasError,
        version: "0.1",
        diagnostics,
    };
}
export function formatDiagnosticsJson(diagnostics, pretty = false) {
    const report = buildReport(diagnostics);
    return pretty ? JSON.stringify(report, null, 2) : JSON.stringify(report);
}
export function formatDiagnosticsPretty(diagnostics, sources) {
    if (diagnostics.length === 0) {
        return "OK: 0 diagnostics.";
    }
    const lines = [];
    for (const diag of diagnostics) {
        const { span } = diag;
        lines.push(`${diag.severity}[${diag.code}] ${span.file}:${span.line}:${span.col}: ${diag.message}`);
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
                const rawEnd = span.endLine === span.line ? Math.max(caretStart + 1, span.endCol) : rawLine.length + 1;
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
//# sourceMappingURL=diagnostic.js.map