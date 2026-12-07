import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildReport,
  formatDiagnosticsJson,
  formatDiagnosticsPretty,
} from "../dist/diagnostics/diagnostic.js";
import { lex } from "../dist/lexer/lexer.js";

const EXAMPLES_DIR = path.resolve(import.meta.dirname, "..", "examples");

function kinds(src) {
  const res = lex(src, "test.kd");
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics));
  return res.tokens.map((t) => t.kind);
}

// --- Positive tests (15) ---

test("01. recognizes keywords, lowercase IDENT, and UPPER_IDENT", () => {
  const res = lex("let mut fn struct enum type pub import as User ok _tmp", "a.kd");
  assert.equal(res.diagnostics.length, 0);
  assert.deepEqual(
    res.tokens.map((t) => t.kind),
    [
      "KW_LET",
      "KW_MUT",
      "KW_FN",
      "KW_STRUCT",
      "KW_ENUM",
      "KW_TYPE",
      "KW_PUB",
      "KW_IMPORT",
      "KW_AS",
      "UPPER_IDENT",
      "IDENT",
      "IDENT",
      "EOF",
    ],
  );
});

test("02. parses integer and float literals with underscores and 53-bit max", () => {
  const res = lex("1_000_000 9007199254740991 3.14_15", "num.kd");
  assert.equal(res.diagnostics.length, 0);
  assert.equal(res.tokens[0].kind, "INT_LIT");
  assert.equal(res.tokens[0].value, 1_000_000);
  assert.equal(res.tokens[1].value, 9007199254740991);
  assert.equal(res.tokens[2].kind, "FLOAT_LIT");
  assert.equal(res.tokens[2].value, 3.1415);
});

test("03. separates integer ranges 0..10 and 0..=10 cleanly from floats", () => {
  assert.deepEqual(kinds("0..10 0..=10"), [
    "INT_LIT",
    "DOT_DOT",
    "INT_LIT",
    "INT_LIT",
    "DOT_DOT_EQ",
    "INT_LIT",
    "EOF",
  ]);
});

test("04. scans all multi-character operators, div, and map delimiter without comment conflict", () => {
  assert.deepEqual(kinds("|> -> => div #{ += -= *= /= == != <= >= ? ! // comment\n"), [
    "PIPE",
    "ARROW",
    "FAT_ARROW",
    "KW_DIV",
    "HASH_LBRACE",
    "PLUS_EQ",
    "MINUS_EQ",
    "STAR_EQ",
    "SLASH_EQ",
    "EQ_EQ",
    "BANG_EQ",
    "LT_EQ",
    "GT_EQ",
    "QUESTION",
    "BANG",
    "EOF",
  ]);
});

test("05. decodes string escape sequences accurately", () => {
  const res = lex('"a\\nb\\tc\\"d\\\\e\\{f\\}\\r"', "esc.kd");
  assert.equal(res.diagnostics.length, 0);
  assert.equal(res.tokens[0].kind, "STR_LIT");
  assert.equal(res.tokens[0].value, 'a\nb\tc"d\\e{f}\r');
});

test("06. tokenizes single-part string interpolation", () => {
  const res = lex('"Hello {user.name}!"', "interp.kd");
  assert.equal(res.diagnostics.length, 0);
  assert.deepEqual(
    res.tokens.map((t) => t.kind),
    ["STR_START", "IDENT", "DOT", "IDENT", "STR_END", "EOF"],
  );
  assert.equal(res.tokens[0].value, "Hello ");
  assert.equal(res.tokens[4].value, "!");
});

test("07. tokenizes multi-part and nested-brace string interpolation", () => {
  const res = lex('"a={if ok { 1 } else { 2 }} b={y}"', "interp2.kd");
  assert.equal(res.diagnostics.length, 0);
  assert.deepEqual(
    res.tokens.map((t) => t.kind),
    [
      "STR_START",
      "KW_IF",
      "IDENT",
      "LBRACE",
      "INT_LIT",
      "RBRACE",
      "KW_ELSE",
      "LBRACE",
      "INT_LIT",
      "RBRACE",
      "STR_MID",
      "IDENT",
      "STR_END",
      "EOF",
    ],
  );
});

test("08. skips line comments and nested block comments", () => {
  const src = `
    let a = 1 // trailing comment
    /* outer /* inner */ still comment */
    let b = 2
  `;
  assert.deepEqual(kinds(src), [
    "KW_LET",
    "IDENT",
    "EQ",
    "INT_LIT",
    "NEWLINE",
    "KW_LET",
    "IDENT",
    "EQ",
    "INT_LIT",
    "EOF",
  ]);
});

test("09. suppresses newlines inside () and []", () => {
  const src = "let xs = [\n  1,\n  2,\n]\nlet y = add(\n  1,\n  2\n)";
  assert.deepEqual(kinds(src), [
    "KW_LET",
    "IDENT",
    "EQ",
    "LBRACKET",
    "INT_LIT",
    "COMMA",
    "INT_LIT",
    "COMMA",
    "RBRACKET",
    "NEWLINE",
    "KW_LET",
    "IDENT",
    "EQ",
    "IDENT",
    "LPAREN",
    "INT_LIT",
    "COMMA",
    "INT_LIT",
    "RPAREN",
    "EOF",
  ]);
});

test("10. suppresses newlines around trailing and leading continuations", () => {
  const src = "let r = items\n  |> filter(f)\n  .len()\nif ok {\n  1\n}\nelse {\n  2\n}";
  assert.deepEqual(kinds(src), [
    "KW_LET",
    "IDENT",
    "EQ",
    "IDENT",
    "PIPE",
    "IDENT",
    "LPAREN",
    "IDENT",
    "RPAREN",
    "DOT",
    "IDENT",
    "LPAREN",
    "RPAREN",
    "NEWLINE",
    "KW_IF",
    "IDENT",
    "LBRACE",
    "INT_LIT",
    "NEWLINE",
    "RBRACE",
    "KW_ELSE",
    "LBRACE",
    "INT_LIT",
    "NEWLINE",
    "RBRACE",
    "EOF",
  ]);
});

test("11. preserves NEWLINE after ret and tracks hadNewlineBefore on (", () => {
  const res = lex("ret\nf\n(1)", "nl.kd");
  assert.equal(res.diagnostics.length, 0);
  assert.deepEqual(
    res.tokens.map((t) => t.kind),
    ["KW_RET", "NEWLINE", "IDENT", "NEWLINE", "LPAREN", "INT_LIT", "RPAREN", "EOF"],
  );
  const lparen = res.tokens.find((t) => t.kind === "LPAREN");
  assert.equal(lparen.hadNewlineBefore, true);
});

test("12. tracks accurate 1-based Span with UTF-8 Vietnamese characters", () => {
  const res = lex('let s = "Chào Phước"\nlet x = 42', "vn.kd");
  assert.equal(res.diagnostics.length, 0);
  const xTok = res.tokens.find((t) => t.lexeme === "x");
  assert.deepEqual(xTok.span, {
    file: "vn.kd",
    line: 2,
    col: 5,
    endLine: 2,
    endCol: 6,
  });
});

test("13. handles CRLF Windows line endings identically to LF", () => {
  assert.deepEqual(kinds("let a = 1\r\nlet b = 2\r\n"), kinds("let a = 1\nlet b = 2\n"));
});

test("14. lexes examples/01 and examples/02 cleanly", () => {
  for (const dir of ["01_fibonacci", "02_json_validate"]) {
    const file = path.join(EXAMPLES_DIR, dir, "main.kd");
    const src = fs.readFileSync(file, "utf8");
    const res = lex(src, file);
    assert.equal(res.diagnostics.length, 0, `${dir}: ${JSON.stringify(res.diagnostics)}`);
  }
});

test("15. lexes examples/03, 04, and 05 cleanly", () => {
  for (const dir of ["03_sales_report", "04_order_state_machine", "05_api_retry"]) {
    const file = path.join(EXAMPLES_DIR, dir, "main.kd");
    const src = fs.readFileSync(file, "utf8");
    const res = lex(src, file);
    assert.equal(res.diagnostics.length, 0, `${dir}: ${JSON.stringify(res.diagnostics)}`);
  }
});

// --- Negative & Diagnostic tests (15) ---

test("16. reports E1001 for unexpected ASCII symbols @ and $", () => {
  const res = lex("let x = @\nlet y = $", "bad.kd");
  assert.equal(res.diagnostics.length, 2);
  assert.equal(res.diagnostics[0].code, "E1001");
  assert.equal(res.diagnostics[0].span.line, 1);
  assert.equal(res.diagnostics[0].span.col, 9);
  assert.equal(res.diagnostics[1].code, "E1001");
  assert.equal(res.diagnostics[1].span.line, 2);
});

test("17. reports E1001 with map/comment hint on stray #", () => {
  const res = lex("# python comment", "hash.kd");
  assert.equal(res.diagnostics[0].code, "E1001");
  assert.match(res.diagnostics[0].hint, /#\{\.\.\.\}/);
});

test("18. reports E1001 cleanly on stray Unicode characters without hanging", () => {
  const res = lex("let x = π + 🔥", "uni.kd");
  assert.equal(res.diagnostics.length, 2);
  assert.equal(res.diagnostics[0].code, "E1001");
  assert.equal(res.diagnostics[1].code, "E1001");
});

test("19. reports E1002 on unterminated string at EOF", () => {
  const res = lex('let s = "hello', "eof_str.kd");
  assert.equal(res.diagnostics.length, 1);
  assert.equal(res.diagnostics[0].code, "E1002");
});

test("20. reports E1002 on unterminated string at newline", () => {
  const res = lex('let s = "hello\nlet x = 1', "nl_str.kd");
  assert.equal(res.diagnostics.length, 1);
  assert.equal(res.diagnostics[0].code, "E1002");
  assert.equal(res.diagnostics[0].span.line, 1);
  assert.ok(res.tokens.some((t) => t.lexeme === "x"));
});

test("21. reports E1002 on unterminated string interpolation", () => {
  const res = lex('let s = "hi {name', "interp_eof.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E1002"));
});

test("22. reports E1002 on unterminated nested block comment", () => {
  const res = lex("/* outer /* inner */", "cmt.kd");
  assert.equal(res.diagnostics.length, 1);
  assert.equal(res.diagnostics[0].code, "E1002");
});

test("23. reports E1003 on invalid string escape and continues scanning", () => {
  const res = lex('let s = "a\\qb"', "bad_esc.kd");
  assert.equal(res.diagnostics.length, 1);
  assert.equal(res.diagnostics[0].code, "E1003");
  assert.equal(res.tokens[3].kind, "STR_LIT");
  assert.equal(res.tokens[3].value, "aqb");
});

test("24. reports E1004 on malformed underscore placement in numbers", () => {
  const res = lex("let a = 1_\nlet b = 1__2", "num_bad.kd");
  assert.equal(res.diagnostics.length, 2);
  assert.equal(res.diagnostics[0].code, "E1004");
  assert.equal(res.diagnostics[1].code, "E1004");
});

test("25. reports E1004 on numeric suffix letters or double dot", () => {
  const res = lex("let a = 123abc\nlet b = 1.2.3", "num_sfx.kd");
  assert.equal(res.diagnostics.length, 2);
  assert.equal(res.diagnostics[0].code, "E1004");
  assert.equal(res.diagnostics[1].code, "E1004");
});

test("26. reports E1005 on integer exceeding 53-bit parity range", () => {
  const res = lex("let big = 9007199254740992", "big.kd");
  assert.equal(res.diagnostics.length, 1);
  assert.equal(res.diagnostics[0].code, "E1005");
});

test("27. accumulates multiple distinct lexer errors in one pass", () => {
  const res = lex('let a = @\nlet b = "x\\q"\nlet c = 9007199254740999', "multi.kd");
  assert.deepEqual(
    res.diagnostics.map((d) => d.code),
    ["E1001", "E1003", "E1005"],
  );
});

test("28. formatDiagnosticsJson adheres to fixed AI-readable schema", () => {
  const res = lex("let x = @", "schema.kd");
  const json = JSON.parse(formatDiagnosticsJson(res.diagnostics));
  assert.equal(json.ok, false);
  assert.equal(json.version, "0.1");
  assert.equal(json.diagnostics.length, 1);
  const d = json.diagnostics[0];
  assert.equal(d.code, "E1001");
  assert.equal(d.severity, "error");
  assert.equal(typeof d.message, "string");
  assert.equal(typeof d.hint, "string");
  assert.equal(d.span.file, "schema.kd");
  assert.equal("expected" in d, true);
  assert.equal("found" in d, true);
});

test("29. formatDiagnosticsPretty renders file:line:col, source caret, and hint", () => {
  const src = "let x = @";
  const res = lex(src, "pretty.kd");
  const out = formatDiagnosticsPretty(res.diagnostics, { "pretty.kd": src });
  assert.match(out, /error\[E1001\] pretty\.kd:1:9/);
  assert.match(out, /1 \| let x = @/);
  assert.match(out, /\^/);
  assert.match(out, /hint:/);
});

test("30. empty diagnostics report returns ok:true and clean pretty output", () => {
  const report = buildReport([]);
  assert.equal(report.ok, true);
  assert.equal(report.version, "0.1");
  assert.equal(formatDiagnosticsPretty([]), "OK: 0 diagnostics.");
});
