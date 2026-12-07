import { createDiagnostic, makeSpan, } from "../diagnostics/diagnostic.js";
import { KEYWORDS, makeToken, } from "./tokens.js";
const TRAILING_CONTINUATIONS = new Set([
    "EQ",
    "PLUS_EQ",
    "MINUS_EQ",
    "STAR_EQ",
    "SLASH_EQ",
    "FAT_ARROW",
    "ARROW",
    "COMMA",
    "DOT",
    "PIPE",
    "COLON",
    "PLUS",
    "MINUS",
    "STAR",
    "SLASH",
    "KW_DIV",
    "PERCENT",
    "EQ_EQ",
    "BANG_EQ",
    "LT",
    "LT_EQ",
    "GT",
    "GT_EQ",
    "DOT_DOT",
    "DOT_DOT_EQ",
    "KW_AND",
    "KW_OR",
    "KW_NOT",
    "STR_START",
    "STR_MID",
]);
const LEADING_CONTINUATIONS = new Set([
    "PIPE",
    "DOT",
    "KW_ELSE",
    "STR_MID",
    "STR_END",
]);
function isDigit(ch) {
    return ch >= "0" && ch <= "9";
}
function isIdentStart(ch) {
    return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";
}
function isIdentPart(ch) {
    return isIdentStart(ch) || isDigit(ch);
}
function isUpperStart(ch) {
    return ch >= "A" && ch <= "Z";
}
class Lexer {
    src;
    file;
    pos = 0;
    line = 1;
    col = 1;
    pendingNewline = false;
    rawTokens = [];
    diagnostics = [];
    delimStack = [];
    constructor(source, file) {
        this.src = source;
        this.file = file;
    }
    atEnd() {
        return this.pos >= this.src.length;
    }
    peek(offset = 0) {
        const idx = this.pos + offset;
        return idx < this.src.length ? (this.src[idx] ?? "") : "";
    }
    advanceUnit() {
        const ch = this.src[this.pos] ?? "";
        this.pos += 1;
        if (ch === "\n") {
            this.line += 1;
            this.col = 1;
        }
        else if (ch !== "\r") {
            this.col += 1;
        }
        return ch;
    }
    advanceCodePoint() {
        const cp = this.src.codePointAt(this.pos);
        if (cp === undefined) {
            return "";
        }
        const ch = String.fromCodePoint(cp);
        this.pos += ch.length;
        if (ch === "\n") {
            this.line += 1;
            this.col = 1;
        }
        else if (ch !== "\r") {
            this.col += 1;
        }
        return ch;
    }
    emit(kind, lexeme, startLine, startCol, value) {
        const span = makeSpan(this.file, startLine, startCol, this.line, this.col);
        this.rawTokens.push(makeToken(kind, lexeme, span, this.pendingNewline, value));
        this.pendingNewline = false;
    }
    addError(code, span, message, hint, expected = null, found = null) {
        this.diagnostics.push(createDiagnostic({
            code,
            severity: "error",
            span,
            message,
            hint,
            expected,
            found,
        }));
    }
    shouldEmitNewline() {
        const top = this.delimStack[this.delimStack.length - 1];
        if (top === undefined) {
            return true;
        }
        if (top.kind === "(" || top.kind === "[") {
            return false;
        }
        if (top.kind === "interp") {
            return top.braceDepth > 0;
        }
        return true;
    }
    skipLineComment() {
        while (!this.atEnd() && this.peek() !== "\n") {
            this.advanceCodePoint();
        }
    }
    skipBlockComment(startLine, startCol) {
        let depth = 1;
        while (!this.atEnd() && depth > 0) {
            if (this.peek() === "/" && this.peek(1) === "*") {
                this.advanceUnit();
                this.advanceUnit();
                depth += 1;
            }
            else if (this.peek() === "*" && this.peek(1) === "/") {
                this.advanceUnit();
                this.advanceUnit();
                depth -= 1;
            }
            else {
                this.advanceCodePoint();
            }
        }
        if (depth > 0) {
            this.addError("E1002", makeSpan(this.file, startLine, startCol, this.line, this.col), "Unterminated block comment", "Add closing `*/` for every opened `/*` comment.", "'*/'", "end of file");
        }
    }
    scanNumber() {
        const startPos = this.pos;
        const startLine = this.line;
        const startCol = this.col;
        let badFormat = false;
        let prevUnderscore = false;
        while (!this.atEnd()) {
            const ch = this.peek();
            if (isDigit(ch)) {
                prevUnderscore = false;
                this.advanceUnit();
            }
            else if (ch === "_") {
                if (prevUnderscore) {
                    badFormat = true;
                }
                prevUnderscore = true;
                this.advanceUnit();
            }
            else {
                break;
            }
        }
        if (prevUnderscore) {
            badFormat = true;
        }
        let isFloat = false;
        if (this.peek() === "." && isDigit(this.peek(1))) {
            isFloat = true;
            this.advanceUnit(); // consume '.'
            prevUnderscore = false;
            while (!this.atEnd()) {
                const ch = this.peek();
                if (isDigit(ch)) {
                    prevUnderscore = false;
                    this.advanceUnit();
                }
                else if (ch === "_") {
                    if (prevUnderscore) {
                        badFormat = true;
                    }
                    prevUnderscore = true;
                    this.advanceUnit();
                }
                else {
                    break;
                }
            }
            if (prevUnderscore) {
                badFormat = true;
            }
        }
        // Consume trailing invalid numeric suffix such as `123abc` or `1.2.3`
        while (!this.atEnd() &&
            (isIdentPart(this.peek()) || (this.peek() === "." && isDigit(this.peek(1))))) {
            badFormat = true;
            if (this.peek() === ".") {
                this.advanceUnit();
            }
            else {
                this.advanceUnit();
            }
        }
        const lexeme = this.src.slice(startPos, this.pos);
        const span = makeSpan(this.file, startLine, startCol, this.line, this.col);
        if (badFormat) {
            this.addError("E1004", span, `Invalid number literal '${lexeme}'`, "Use digits separated by single underscores (e.g. `1_000` or `3.14`).", "valid number literal", `'${lexeme}'`);
            this.emit(isFloat ? "FLOAT_LIT" : "INT_LIT", lexeme, startLine, startCol, 0);
            return;
        }
        const cleaned = lexeme.replace(/_/g, "");
        const numValue = Number(cleaned);
        if (!isFloat && !Number.isSafeInteger(numValue)) {
            this.addError("E1005", span, `Integer literal '${lexeme}' exceeds 53-bit parity range`, "Keep integers within [-9007199254740991, 9007199254740991] or use Float/Str.", "53-bit safe integer", `'${lexeme}'`);
        }
        this.emit(isFloat ? "FLOAT_LIT" : "INT_LIT", lexeme, startLine, startCol, numValue);
    }
    scanIdentifier() {
        const startPos = this.pos;
        const startLine = this.line;
        const startCol = this.col;
        while (!this.atEnd() && isIdentPart(this.peek())) {
            this.advanceUnit();
        }
        const lexeme = this.src.slice(startPos, this.pos);
        const kw = KEYWORDS[lexeme];
        if (kw !== undefined) {
            if (kw === "KW_TRUE") {
                this.emit(kw, lexeme, startLine, startCol, true);
            }
            else if (kw === "KW_FALSE") {
                this.emit(kw, lexeme, startLine, startCol, false);
            }
            else {
                this.emit(kw, lexeme, startLine, startCol);
            }
            return;
        }
        const kind = isUpperStart(lexeme[0] ?? "") ? "UPPER_IDENT" : "IDENT";
        this.emit(kind, lexeme, startLine, startCol, lexeme);
    }
    scanStringSegment(isStart, segLine, segCol) {
        const rawStartPos = this.pos;
        let value = "";
        while (!this.atEnd()) {
            const ch = this.peek();
            if (ch === '"') {
                this.advanceUnit();
                const rawLexeme = (isStart ? '"' : "}") + this.src.slice(rawStartPos, this.pos);
                this.emit(isStart ? "STR_LIT" : "STR_END", rawLexeme, segLine, segCol, value);
                return;
            }
            if (ch === "{") {
                this.advanceUnit();
                const rawLexeme = (isStart ? '"' : "}") + this.src.slice(rawStartPos, this.pos);
                this.emit(isStart ? "STR_START" : "STR_MID", rawLexeme, segLine, segCol, value);
                this.delimStack.push({ kind: "interp", braceDepth: 0 });
                return;
            }
            if (ch === "\n") {
                const span = makeSpan(this.file, segLine, segCol, this.line, this.col);
                this.addError("E1002", span, isStart ? "Unterminated string literal" : "Unterminated interpolated string literal", 'Close the string with `"` before the end of the line (use `\\n` for newlines).', '"', "newline");
                const rawLexeme = (isStart ? '"' : "}") + this.src.slice(rawStartPos, this.pos);
                this.emit(isStart ? "STR_LIT" : "STR_END", rawLexeme, segLine, segCol, value);
                return;
            }
            if (ch === "\\") {
                const escLine = this.line;
                const escCol = this.col;
                this.advanceUnit(); // consume '\'
                if (this.atEnd() || this.peek() === "\n") {
                    this.addError("E1002", makeSpan(this.file, segLine, segCol, this.line, this.col), "Unterminated string escape at end of line", 'Complete the escape sequence and close the string with `"`.', '"', this.atEnd() ? "end of file" : "newline");
                    const rawLexeme = (isStart ? '"' : "}") + this.src.slice(rawStartPos, this.pos);
                    this.emit(isStart ? "STR_LIT" : "STR_END", rawLexeme, segLine, segCol, value);
                    return;
                }
                const esc = this.advanceCodePoint();
                switch (esc) {
                    case '"':
                        value += '"';
                        break;
                    case "\\":
                        value += "\\";
                        break;
                    case "n":
                        value += "\n";
                        break;
                    case "r":
                        value += "\r";
                        break;
                    case "t":
                        value += "\t";
                        break;
                    case "{":
                        value += "{";
                        break;
                    case "}":
                        value += "}";
                        break;
                    default:
                        this.addError("E1003", makeSpan(this.file, escLine, escCol, this.line, this.col), `Invalid escape sequence '\\${esc}'`, 'Supported escapes are \\", \\\\, \\n, \\r, \\t, \\{, and \\}.', "valid escape", `'\\${esc}'`);
                        value += esc;
                        break;
                }
                continue;
            }
            if (ch === "\r") {
                this.advanceUnit();
                continue;
            }
            value += this.advanceCodePoint();
        }
        this.addError("E1002", makeSpan(this.file, segLine, segCol, this.line, this.col), isStart ? "Unterminated string literal" : "Unterminated interpolated string literal", 'Add closing `"` before end of file.', '"', "end of file");
        const rawLexeme = (isStart ? '"' : "}") + this.src.slice(rawStartPos, this.pos);
        this.emit(isStart ? "STR_LIT" : "STR_END", rawLexeme, segLine, segCol, value);
    }
    run() {
        while (!this.atEnd()) {
            const ch = this.peek();
            if (ch === " " || ch === "\t" || ch === "\r") {
                this.advanceUnit();
                continue;
            }
            if (ch === "\n") {
                const startLine = this.line;
                const startCol = this.col;
                this.advanceUnit();
                const emitNl = this.shouldEmitNewline();
                if (emitNl) {
                    this.emit("NEWLINE", "\n", startLine, startCol);
                }
                this.pendingNewline = true;
                continue;
            }
            if (ch === "/" && this.peek(1) === "/") {
                this.advanceUnit();
                this.advanceUnit();
                this.skipLineComment();
                continue;
            }
            if (ch === "/" && this.peek(1) === "*") {
                const startLine = this.line;
                const startCol = this.col;
                this.advanceUnit();
                this.advanceUnit();
                this.skipBlockComment(startLine, startCol);
                continue;
            }
            if (isDigit(ch)) {
                this.scanNumber();
                continue;
            }
            if (isIdentStart(ch)) {
                this.scanIdentifier();
                continue;
            }
            if (ch === '"') {
                const startLine = this.line;
                const startCol = this.col;
                this.advanceUnit();
                this.scanStringSegment(true, startLine, startCol);
                continue;
            }
            const startLine = this.line;
            const startCol = this.col;
            if (ch === "#" && this.peek(1) === "{") {
                this.advanceUnit();
                this.advanceUnit();
                this.delimStack.push({ kind: "#{" });
                this.emit("HASH_LBRACE", "#{", startLine, startCol);
                continue;
            }
            if (ch === "(") {
                this.advanceUnit();
                this.delimStack.push({ kind: "(" });
                this.emit("LPAREN", "(", startLine, startCol);
                continue;
            }
            if (ch === ")") {
                this.advanceUnit();
                if (this.delimStack[this.delimStack.length - 1]?.kind === "(") {
                    this.delimStack.pop();
                }
                this.emit("RPAREN", ")", startLine, startCol);
                continue;
            }
            if (ch === "[") {
                this.advanceUnit();
                this.delimStack.push({ kind: "[" });
                this.emit("LBRACKET", "[", startLine, startCol);
                continue;
            }
            if (ch === "]") {
                this.advanceUnit();
                if (this.delimStack[this.delimStack.length - 1]?.kind === "[") {
                    this.delimStack.pop();
                }
                this.emit("RBRACKET", "]", startLine, startCol);
                continue;
            }
            if (ch === "{") {
                this.advanceUnit();
                const top = this.delimStack[this.delimStack.length - 1];
                if (top?.kind === "interp") {
                    top.braceDepth += 1;
                }
                else {
                    this.delimStack.push({ kind: "{" });
                }
                this.emit("LBRACE", "{", startLine, startCol);
                continue;
            }
            if (ch === "}") {
                this.advanceUnit();
                const top = this.delimStack[this.delimStack.length - 1];
                if (top?.kind === "interp") {
                    if (top.braceDepth > 0) {
                        top.braceDepth -= 1;
                        this.emit("RBRACE", "}", startLine, startCol);
                    }
                    else {
                        this.delimStack.pop();
                        this.scanStringSegment(false, startLine, startCol);
                    }
                }
                else {
                    if (top?.kind === "{" || top?.kind === "#{") {
                        this.delimStack.pop();
                    }
                    this.emit("RBRACE", "}", startLine, startCol);
                }
                continue;
            }
            // Multi-character operators (longest match first)
            if (ch === "." && this.peek(1) === "." && this.peek(2) === "=") {
                this.advanceUnit();
                this.advanceUnit();
                this.advanceUnit();
                this.emit("DOT_DOT_EQ", "..=", startLine, startCol);
                continue;
            }
            if (ch === "." && this.peek(1) === ".") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("DOT_DOT", "..", startLine, startCol);
                continue;
            }
            if (ch === "|" && this.peek(1) === ">") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("PIPE", "|>", startLine, startCol);
                continue;
            }
            if (ch === "-" && this.peek(1) === ">") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("ARROW", "->", startLine, startCol);
                continue;
            }
            if (ch === "=" && this.peek(1) === ">") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("FAT_ARROW", "=>", startLine, startCol);
                continue;
            }
            if (ch === "=" && this.peek(1) === "=") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("EQ_EQ", "==", startLine, startCol);
                continue;
            }
            if (ch === "!" && this.peek(1) === "=") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("BANG_EQ", "!=", startLine, startCol);
                continue;
            }
            if (ch === "<" && this.peek(1) === "=") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("LT_EQ", "<=", startLine, startCol);
                continue;
            }
            if (ch === ">" && this.peek(1) === "=") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("GT_EQ", ">=", startLine, startCol);
                continue;
            }
            if (ch === "+" && this.peek(1) === "=") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("PLUS_EQ", "+=", startLine, startCol);
                continue;
            }
            if (ch === "-" && this.peek(1) === "=") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("MINUS_EQ", "-=", startLine, startCol);
                continue;
            }
            if (ch === "*" && this.peek(1) === "=") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("STAR_EQ", "*=", startLine, startCol);
                continue;
            }
            if (ch === "/" && this.peek(1) === "=") {
                this.advanceUnit();
                this.advanceUnit();
                this.emit("SLASH_EQ", "/=", startLine, startCol);
                continue;
            }
            // Single-character punctuation & operators
            const single = this.advanceCodePoint();
            switch (single) {
                case ",":
                    this.emit("COMMA", ",", startLine, startCol);
                    break;
                case ":":
                    this.emit("COLON", ":", startLine, startCol);
                    break;
                case ";":
                    this.emit("SEMI", ";", startLine, startCol);
                    break;
                case ".":
                    this.emit("DOT", ".", startLine, startCol);
                    break;
                case "!":
                    this.emit("BANG", "!", startLine, startCol);
                    break;
                case "?":
                    this.emit("QUESTION", "?", startLine, startCol);
                    break;
                case "=":
                    this.emit("EQ", "=", startLine, startCol);
                    break;
                case "<":
                    this.emit("LT", "<", startLine, startCol);
                    break;
                case ">":
                    this.emit("GT", ">", startLine, startCol);
                    break;
                case "+":
                    this.emit("PLUS", "+", startLine, startCol);
                    break;
                case "-":
                    this.emit("MINUS", "-", startLine, startCol);
                    break;
                case "*":
                    this.emit("STAR", "*", startLine, startCol);
                    break;
                case "/":
                    this.emit("SLASH", "/", startLine, startCol);
                    break;
                case "%":
                    this.emit("PERCENT", "%", startLine, startCol);
                    break;
                default: {
                    const hint = single === "#"
                        ? "Use `#{...}` for map literals; `#` is not a comment token in Kodo (use `//`)."
                        : "Remove or move unexpected characters inside a string literal or comment.";
                    this.addError("E1001", makeSpan(this.file, startLine, startCol, this.line, this.col), `Unexpected character '${single}'`, hint, "valid Kodo token", `'${single}'`);
                    break;
                }
            }
        }
        // Warn/error if an interpolation frame remained open at EOF
        for (let i = this.delimStack.length - 1; i >= 0; i -= 1) {
            const frame = this.delimStack[i];
            if (frame?.kind === "interp") {
                this.addError("E1002", makeSpan(this.file, this.line, this.col, this.line, this.col), "Unterminated string interpolation", 'Close `{...}` interpolation and terminate the enclosing string with `"`.', '}..."', "end of file");
                break;
            }
        }
        const tokens = this.suppressNewlines();
        tokens.push(makeToken("EOF", "", makeSpan(this.file, this.line, this.col, this.line, this.col), this.pendingNewline));
        return { tokens, diagnostics: this.diagnostics };
    }
    suppressNewlines() {
        const out = [];
        const n = this.rawTokens.length;
        for (let i = 0; i < n; i += 1) {
            const tok = this.rawTokens[i];
            if (tok === undefined) {
                continue;
            }
            if (tok.kind !== "NEWLINE") {
                out.push(tok);
                continue;
            }
            const prev = out[out.length - 1];
            if (prev === undefined ||
                prev.kind === "NEWLINE" ||
                prev.kind === "SEMI" ||
                prev.kind === "LBRACE" ||
                prev.kind === "HASH_LBRACE" ||
                TRAILING_CONTINUATIONS.has(prev.kind)) {
                continue;
            }
            let nextIdx = i + 1;
            while (nextIdx < n && this.rawTokens[nextIdx]?.kind === "NEWLINE") {
                nextIdx += 1;
            }
            const next = nextIdx < n ? this.rawTokens[nextIdx] : undefined;
            if (next === undefined || LEADING_CONTINUATIONS.has(next.kind)) {
                continue;
            }
            out.push(tok);
        }
        return out;
    }
}
export function lex(source, file = "<input>") {
    return new Lexer(source, file).run();
}
//# sourceMappingURL=lexer.js.map