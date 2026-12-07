import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { formatDiagnosticsJson } from "../dist/diagnostics/diagnostic.js";
import { parse } from "../dist/parser/parser.js";

const EXAMPLES_DIR = path.resolve(import.meta.dirname, "..", "examples");

function parseOk(src, file = "test.kd") {
  const res = parse(src, file);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics, null, 2));
  return res.program;
}

// --- Positive tests (18) ---

test("01. parses examples/01_fibonacci/main.kd with 0 errors", () => {
  const file = path.join(EXAMPLES_DIR, "01_fibonacci", "main.kd");
  const prog = parseOk(fs.readFileSync(file, "utf8"), file);
  assert.equal(prog.decls.length, 3);
});

test("02. parses examples/02_json_validate/main.kd with 0 errors", () => {
  const file = path.join(EXAMPLES_DIR, "02_json_validate", "main.kd");
  const prog = parseOk(fs.readFileSync(file, "utf8"), file);
  assert.equal(prog.decls.length, 4);
});

test("03. parses examples/03_sales_report/main.kd with 0 errors", () => {
  const file = path.join(EXAMPLES_DIR, "03_sales_report", "main.kd");
  const prog = parseOk(fs.readFileSync(file, "utf8"), file);
  assert.equal(prog.decls.length, 4);
});

test("04. parses examples/04_order_state_machine/main.kd with 0 errors", () => {
  const file = path.join(EXAMPLES_DIR, "04_order_state_machine", "main.kd");
  const prog = parseOk(fs.readFileSync(file, "utf8"), file);
  assert.equal(prog.decls.length, 6);
});

test("05. parses examples/05_api_retry/main.kd with 0 errors", () => {
  const file = path.join(EXAMPLES_DIR, "05_api_retry", "main.kd");
  const prog = parseOk(fs.readFileSync(file, "utf8"), file);
  assert.equal(prog.decls.length, 3);
});

test("06. parses imports (named & alias) and pub declarations", () => {
  const src = `
    import "./models" { Order, OrderState }
    import "./utils" as u

    pub type UserId = Int
    pub let version: Str = "0.1"
    pub struct Point { x: Int, y: Int }
    pub enum Flag { On, Off(reason: Str) }
    pub fn id(x: Int) -> Int = x
  `;
  const prog = parseOk(src);
  assert.equal(prog.imports.length, 2);
  assert.equal(prog.imports[0].spec.kind, "Named");
  assert.equal(prog.imports[1].spec.kind, "Alias");
  assert.equal(prog.decls.length, 5);
  assert.ok(prog.decls.every((d) => d.isPub));
});

test("07. parses function types, generic types, and Unit type ()", () => {
  const src = `
    type Handler = fn(Int, Str) -> Result[(), Str] !io
    fn noop() -> () { () }
  `;
  const prog = parseOk(src);
  assert.equal(prog.decls[0].kind, "TypeAliasDecl");
  assert.equal(prog.decls[0].target.kind, "FnType");
  assert.equal(prog.decls[0].target.isIo, true);
  assert.equal(prog.decls[0].target.returnType.typeArgs[0].kind, "UnitType");
});

test("08. parses single-line fn = expr and !io fn omitting -> Unit", () => {
  const src = `
    fn sq(x: Int) -> Int = x * x
    fn log_msg(s: Str) !io { Io.println(s) }
  `;
  const prog = parseOk(src);
  assert.equal(prog.decls[0].body.kind, "BinaryExpr");
  assert.equal(prog.decls[1].returnType, null);
  assert.equal(prog.decls[1].isIo, true);
});

test("09. parses let, mut, and all assignment operators", () => {
  const src = `
    fn test_mut() -> Int {
      let step: Int = 2
      mut x = 10
      x = 20
      x += step
      x -= 1
      x *= 3
      x /= 2
      x
    }
  `;
  const prog = parseOk(src);
  const stmts = prog.decls[0].body.stmts;
  assert.equal(stmts[0].kind, "LetStmt");
  assert.equal(stmts[1].kind, "MutStmt");
  assert.deepEqual(
    stmts.slice(2, 7).map((s) => s.op),
    ["=", "+=", "-=", "*=", "/="],
  );
});

test("10. respects exact operator precedence (* div before + before == before and before or)", () => {
  const prog = parseOk("fn f() -> Bool = 1 + 2 * 3 div 2 == 4 and not false or false");
  const expr = prog.decls[0].body;
  assert.equal(expr.kind, "BinaryExpr");
  assert.equal(expr.op, "or");
  assert.equal(expr.left.op, "and");
  assert.equal(expr.left.left.op, "==");
  assert.equal(expr.left.left.left.op, "+");
  assert.equal(expr.left.left.left.right.op, "div");
  assert.equal(expr.left.left.left.right.left.op, "*");
  assert.equal(expr.left.right.kind, "UnaryExpr");
  assert.equal(expr.left.right.op, "not");
});

test("11. parses multi-line pipe, member calls, with-updates, and ?", () => {
  const src = `
    fn process(u: User) -> Result[User, Str] {
      let next = u with (name: "Binh", age: 25)
      let res = parse(next.name)?
      res
        |> Str.trim()
        |> wrap
      Ok(next)
    }
  `;
  const prog = parseOk(src);
  const stmts = prog.decls[0].body.stmts;
  assert.equal(stmts[0].value.kind, "WithExpr");
  assert.equal(stmts[1].value.kind, "TryExpr");
  assert.equal(stmts[2].expr.kind, "PipeExpr");
});

test("12. parses if / else if / else expression chains", () => {
  const src = `
    fn classify(n: Int) -> Str {
      if n > 0 { "pos" } else if n < 0 { "neg" } else { "zero" }
    }
  `;
  const prog = parseOk(src);
  const ifExpr = prog.decls[0].body.stmts[0].expr;
  assert.equal(ifExpr.kind, "IfExpr");
  assert.equal(ifExpr.elseBranch.kind, "IfExpr");
  assert.equal(ifExpr.elseBranch.elseBranch.kind, "BlockExpr");
});

test("13. parses for ranges, while, break, continue, and ret", () => {
  const src = `
    fn loops(xs: List[Int]) -> Int {
      mut total = 0
      for i in 0..5 {
        if i == 1 { continue }
        total += i
      }
      for j in 0..=3 { total += j }
      while total < 100 {
        break
      }
      ret total
    }
  `;
  const prog = parseOk(src);
  const stmts = prog.decls[0].body.stmts;
  assert.equal(stmts[1].kind, "ForStmt");
  assert.equal(stmts[1].iterable.inclusive, false);
  assert.equal(stmts[2].iterable.inclusive, true);
  assert.equal(stmts[3].kind, "WhileStmt");
  assert.equal(stmts[4].kind, "RetStmt");
});

test("14. parses match patterns (wildcard, negative literal, struct, variant, guard)", () => {
  const src = `
    fn inspect(x: Box) -> Int {
      match x {
        -1 => 0,
        User(id: i, name: "An") if i > 0 => i,
        Ok(v) => v,
        _ => 99,
      }
    }
  `;
  const prog = parseOk(src);
  const arms = prog.decls[0].body.stmts[0].expr.arms;
  assert.equal(arms.length, 4);
  assert.equal(arms[0].pattern.litKind, "Int");
  assert.equal(arms[0].pattern.value, -1);
  assert.equal(arms[1].pattern.kind, "ConstructorPattern");
  assert.equal(arms[1].pattern.args[0].name, "id");
  assert.notEqual(arms[1].guard, null);
  assert.equal(arms[3].pattern.kind, "WildcardPattern");
});

test("15. distinguishes MapLit #{} from BlockExpr {} including in headers", () => {
  const src = `
    fn maps() -> Int {
      let empty = #{}
      let m = #{"a": 1, "b": 2}
      if Map.has(#{"k": 1}, "k") {
        let block_val = {
          let x = 1
          x + 2
        }
        ret block_val
      }
      0
    }
  `;
  const prog = parseOk(src);
  const stmts = prog.decls[0].body.stmts;
  assert.equal(stmts[0].value.kind, "MapLit");
  assert.equal(stmts[1].value.entries.length, 2);
});

test("16. parses expression and block lambdas with optional annotations", () => {
  const src = `
    fn lambdas() -> Unit {
      let f = fn(x) => x * 2
      let g = fn(a: Int, b: Int) -> Int !io => {
        Io.println("{a}")
        a + b
      }
      ()
    }
  `;
  const prog = parseOk(src);
  const stmts = prog.decls[0].body.stmts;
  assert.equal(stmts[0].value.kind, "LambdaExpr");
  assert.equal(stmts[1].value.isIo, true);
  assert.equal(stmts[1].value.body.kind, "BlockExpr");
});

test("17. enforces no-newline rule for ret\\nx and f\\n(x)", () => {
  const src = `
    fn f(x: Int) -> Int = x
    fn check_nl() -> Unit {
      f
      (1)
      ret
      f(2)
    }
  `;
  const prog = parseOk(src);
  const stmts = prog.decls[1].body.stmts;
  assert.equal(stmts.length, 4);
  assert.equal(stmts[0].expr.kind, "IdentExpr");
  assert.equal(stmts[1].expr.kind, "IntLit");
  assert.equal(stmts[2].kind, "RetStmt");
  assert.equal(stmts[2].value, null);
  assert.equal(stmts[3].expr.kind, "CallExpr");
});

test("18. header restriction prevents if/while/for/match conditions from eating body {", () => {
  const src = `
    fn headers(xs: List[Int]) -> Int {
      if true { 1 } else { 2 }
      while false { break }
      for x in xs { continue }
      match 1 { 1 => 10, _ => 0 }
    }
  `;
  const prog = parseOk(src);
  assert.equal(prog.decls[0].body.stmts.length, 4);
});

// --- Negative & Fuzz tests (17) ---

test("19. reports E2002 on unclosed block {", () => {
  const res = parse("fn a() -> Int {\n  let x = 1\n", "unclosed_block.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E2002"));
});

test("20. reports E2002 on unclosed call (", () => {
  const res = parse("fn a() -> Int {\n  foo(1, 2\n}", "unclosed_paren.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E2002"));
});

test("21. reports E2002 on unclosed list [ and generic [", () => {
  const res = parse("fn a(xs: List[Int) -> Int { [1, 2 }", "unclosed_br.kd");
  const e2002 = res.diagnostics.filter((d) => d.code === "E2002");
  assert.ok(e2002.length >= 2);
});

test("22. reports E2004 when import appears after top-level declaration", () => {
  const res = parse('fn a() -> Int = 1\nimport "./b" { B }', "late_import.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E2004"));
});

test("23. reports E2004 on lowercase struct, enum, or type alias name", () => {
  const res = parse("struct user { id: Int }\nenum state { ok }\ntype num = Int", "case.kd");
  const codes = res.diagnostics.filter((d) => d.code === "E2004");
  assert.ok(codes.length >= 3);
});

test("24. reports E2001 expecting 'io' when ! is followed by unknown effect", () => {
  const res = parse("fn f() -> Int !async { 1 }", "bad_eff.kd");
  const d = res.diagnostics.find((x) => x.code === "E2001");
  assert.ok(d);
  assert.equal(d.expected, "'io'");
});

test("25. reports E2001 / E2003 on malformed match arm and invalid negative pattern", () => {
  const res = parse('fn f(x: Str) -> Int { match x { -"bad" => 1, _ 2 } }', "bad_match.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E2003"));
  assert.ok(res.diagnostics.some((d) => d.code === "E2001"));
});

test("26. reports E2001 when two statements share a line without ;", () => {
  const res = parse("fn f() -> Int { let a = 1 let b = 2\n b }", "two_stmts.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E2001"));
});

test("27. reports E2001 on malformed with (...) update", () => {
  const res = parse("fn f(u: User) -> User = u with (name 1)", "bad_with.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E2001"));
});

test("28. reports E2001 on missing if condition without consuming {", () => {
  const res = parse("fn f() -> Int { if { 1 } else { 2 } }", "no_cond.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E2001"));
});

test("29. forwards lexer errors cleanly through parse()", () => {
  const res = parse('fn f() -> Str = "unterminated', "lex_err.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E1002"));
});

test("30. error recovery captures multiple independent syntax errors in one file", () => {
  const src = `
    fn bad1(x Int) -> Int { x }
    fn bad2() -> Int {
      let a =
      ret 1
    }
    struct bad_name { id: Int }
  `;
  const res = parse(src, "multi_err.kd");
  assert.ok(res.diagnostics.length >= 3, `got only ${res.diagnostics.length}`);
  assert.ok(res.program.decls.length >= 2);
});

test("31. deep nesting fuzz (500 parens & 500 braces) never throws stack overflow", () => {
  const parens = `${"(".repeat(500)}1${")".repeat(500)}`;
  const braces = `${"{ ".repeat(300)}1${" }".repeat(300)}`;
  const r1 = parse(`fn deep1() -> Int = ${parens}`, "deep1.kd");
  const r2 = parse(`fn deep2() -> Int ${braces}`, "deep2.kd");
  assert.ok(r1.diagnostics.some((d) => d.code === "E2001"));
  assert.ok(r2.diagnostics.some((d) => d.code === "E2001"));
});

test("32. fuzzes malformed token soups without hanging or crashing", () => {
  const soups = [
    "}}}}))))]]]][[[[",
    "fn ( ) -> => |> |> ?",
    "match { => => if else for in while",
    "import import pub pub struct enum type let mut",
    "let = + - * / // % == != <= >=",
    "#{ : , : , }",
    '"a{b{c" @ $ # \\',
    "fn f(a: , b: ) -> [Int] { ret with }",
  ];
  const t0 = Date.now();
  for (let i = 0; i < soups.length; i += 1) {
    const res = parse(soups[i], `fuzz_${i}.kd`);
    assert.ok(res.diagnostics.length >= 1, `expected error for soup ${i}`);
  }
  assert.ok(Date.now() - t0 < 2000);
});

test("33. AI JSON diagnostic output from parse() includes all required fields", () => {
  const res = parse("fn bad() -> Int !oops { 1 }", "ai_json.kd");
  const payload = JSON.parse(formatDiagnosticsJson(res.diagnostics));
  assert.equal(payload.ok, false);
  assert.equal(payload.version, "0.1");
  const d = payload.diagnostics[0];
  for (const key of ["code", "severity", "span", "message", "hint", "expected", "found"]) {
    assert.equal(key in d, true, `missing field ${key}`);
  }
  assert.equal(d.span.file, "ai_json.kd");
  assert.equal(typeof d.span.line, "number");
  assert.equal(typeof d.span.col, "number");
});

test("34. handles empty file and comment-only file cleanly", () => {
  assert.equal(parseOk("", "empty.kd").decls.length, 0);
  assert.equal(parseOk("// only comments\n/* block */\n", "cmt.kd").decls.length, 0);
});

test("35. reports E2001 on missing ':' inside map literal and recovers", () => {
  const res = parse('fn m() -> Int {\n  let x = #{"a" 1}\n  0\n}', "bad_map.kd");
  assert.ok(res.diagnostics.some((d) => d.code === "E2001"));
});

test("36. regression: integer division `div` coexists cleanly with `//` line comments", () => {
  const prog = parseOk("fn q(a: Int, b: Int) -> Int = a div b // integer floor division\n");
  const expr = prog.decls[0].body;
  assert.equal(expr.kind, "BinaryExpr");
  assert.equal(expr.op, "div");
});
