import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { formatSource } from "../dist/cli/fmt.js";
import { checkSource } from "../dist/typecheck/checker.js";

const EXAMPLES_DIR = path.resolve(import.meta.dirname, "..", "examples");

function assertIdempotent(src, label) {
  const first = formatSource(src, `${label}.kd`);
  assert.equal(first.diagnostics.length, 0, JSON.stringify(first.diagnostics));
  const second = formatSource(first.formatted, `${label}.kd`);
  assert.equal(second.diagnostics.length, 0);
  assert.equal(second.formatted, first.formatted, `fmt not idempotent for ${label}`);
  return first.formatted;
}

test("01. fmt is idempotent on examples/01_fibonacci/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "01_fibonacci", "main.kd"), "utf8");
  const out = assertIdempotent(src, "ex01");
  assert.equal(checkSource(out).diagnostics.length, 0);
});

test("02. fmt is idempotent on examples/02_json_validate/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "02_json_validate", "main.kd"), "utf8");
  const out = assertIdempotent(src, "ex02");
  assert.equal(checkSource(out).diagnostics.length, 0);
});

test("03. fmt is idempotent on examples/03_sales_report/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "03_sales_report", "main.kd"), "utf8");
  const out = assertIdempotent(src, "ex03");
  assert.equal(checkSource(out).diagnostics.length, 0);
});

test("04. fmt is idempotent on examples/04_order_state_machine/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "04_order_state_machine", "main.kd"), "utf8");
  const out = assertIdempotent(src, "ex04");
  assert.equal(checkSource(out).diagnostics.length, 0);
});

test("05. fmt is idempotent on examples/05_api_retry/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "05_api_retry", "main.kd"), "utf8");
  const out = assertIdempotent(src, "ex05");
  assert.equal(checkSource(out).diagnostics.length, 0);
});

test("06. normalizes messy spacing, semicolons, and single-line blocks", () => {
  const messy = `fn   add( a : Int ,  b:Int )->Int{let   x=a+b;   ret  x}\n`;
  const formatted = assertIdempotent(messy, "messy");
  assert.equal(
    formatted,
    "fn add(a: Int, b: Int) -> Int {\n  let x = a + b\n  ret x\n}\n",
  );
});

test("07. preserves required operator precedence parentheses and strips redundant ones", () => {
  const src = "fn f(a: Int, b: Int, c: Int) -> Int = (a + b) * c - (a div (b + 1)) - (b - c)\n";
  const out = assertIdempotent(src, "prec");
  assert.equal(out, "fn f(a: Int, b: Int, c: Int) -> Int = (a + b) * c - a div (b + 1) - (b - c)\n");
});

test("08. preserves string escapes and brace interpolations cleanly", () => {
  const src = 'fn msg(name: Str) -> Str = "Hi \\"{name}\\" \\{raw\\}\\n"\n';
  const out = assertIdempotent(src, "str");
  assert.equal(out, src);
});

test("09. formats imports, structs, enums, maps, pipes, and with-updates", () => {
  const src = `
    import "./models" { Order, OrderState }
    import "./u" as u
    pub struct Box { v: Int }
    pub enum E { A, B(x: Int) }
    fn run(b: Box) -> Int {
      let m = #{"k": 1}
      let b2 = b with (v: 2)
      [1, 2, 3] |> List.filter(fn(x) => x > 1) |> List.sum()
    }
  `;
  const out = assertIdempotent(src, "complex");
  assert.match(out, /#\{\"k\": 1\}/);
  assert.match(out, /b with \(v: 2\)/);
});

test("10. returns parse diagnostics without mangling invalid source", () => {
  const bad = "fn broken( { 1";
  const res = formatSource(bad, "bad.kd");
  assert.ok(res.diagnostics.length > 0);
  assert.equal(res.formatted, bad);
});
