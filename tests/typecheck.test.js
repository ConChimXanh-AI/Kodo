import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { checkSource } from "../dist/typecheck/checker.js";

const EXAMPLES_DIR = path.resolve(import.meta.dirname, "..", "examples");

function checkOk(src, file = "ok.kd") {
  const res = checkSource(src, file);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics, null, 2));
  return res;
}

function checkHasCode(src, code, file = "err.kd") {
  const res = checkSource(src, file);
  const found = res.diagnostics.find((d) => d.code === code);
  assert.ok(
    found,
    `Expected ${code}, got: ${JSON.stringify(res.diagnostics.map((d) => [d.code, d.message]))}`,
  );
  return found;
}

// --- Positive tests (17) ---

test("01. typechecks examples/01_fibonacci/main.kd cleanly", () => {
  const f = path.join(EXAMPLES_DIR, "01_fibonacci", "main.kd");
  checkOk(fs.readFileSync(f, "utf8"), f);
});

test("02. typechecks examples/02_json_validate/main.kd cleanly", () => {
  const f = path.join(EXAMPLES_DIR, "02_json_validate", "main.kd");
  checkOk(fs.readFileSync(f, "utf8"), f);
});

test("03. typechecks examples/03_sales_report/main.kd cleanly", () => {
  const f = path.join(EXAMPLES_DIR, "03_sales_report", "main.kd");
  checkOk(fs.readFileSync(f, "utf8"), f);
});

test("04. typechecks examples/04_order_state_machine/main.kd cleanly", () => {
  const f = path.join(EXAMPLES_DIR, "04_order_state_machine", "main.kd");
  checkOk(fs.readFileSync(f, "utf8"), f);
});

test("05. typechecks examples/05_api_retry/main.kd cleanly", () => {
  const f = path.join(EXAMPLES_DIR, "05_api_retry", "main.kd");
  checkOk(fs.readFileSync(f, "utf8"), f);
});

test("06. infers empty List and Map literals from type annotations", () => {
  checkOk(`
    fn f() -> Int {
      let xs: List[Int] = []
      let m: Map[Str, Int] = #{}
      List.len(xs) + Map.entries(m).len()
    }
  `);
});

test("07. resolves type aliases transparently", () => {
  checkOk(`
    type UserId = Int
    fn inc(id: UserId) -> Int = id + 1
  `);
});

test("08. supports explicit Int/Float/Str conversions and float division", () => {
  checkOk(`
    fn calc(a: Int, b: Int) -> Str {
      mut r = Float(a) / Float(b)
      r /= 2.0
      let truncated = Int(r)
      "{Str(r)}:{truncated}"
    }
  `);
});

test("09. supports pipe chains with inferred lambda parameter types", () => {
  checkOk(`
    fn pipe_sum(xs: List[Int]) -> Int {
      xs
        |> List.filter(fn(x) => x > 0)
        |> List.map(fn(x) => x * 2)
        |> List.fold(0, fn(acc, x) => acc + x)
    }
  `);
});

test("10. supports Option propagation with ? and exhaustive Option/Bool match", () => {
  checkOk(`
    fn first_double(xs: List[Int], flag: Bool) -> Option[Int] {
      let v = xs.get(0)?
      let factor = match flag { true => 2, false => 1 }
      Some(v * factor)
    }
  `);
});

test("11. supports Result propagation with ? across Int.parse and Float.parse", () => {
  checkOk(`
    fn parse_pair(a: Str, b: Str) -> Result[Float, Str] {
      let ia = Int.parse(a)?
      let fb = Float.parse(b)?
      Ok(Float(ia) + fb)
    }
  `);
});

test("12. accepts exhaustive enum match without wildcard when all variants are unguarded", () => {
  checkOk(`
    enum Color { Red, Green, Blue(alpha: Int) }
    fn code(c: Color) -> Int = match c {
      Red => 1,
      Blue(a) if a > 0 => 2,
      Green => 3,
      Blue(_) => 4,
    }
  `);
});

test("13. supports struct pattern matching and immutable with updates", () => {
  checkOk(`
    struct Item { id: Int, qty: Int }
    fn bump(it: Item) -> Item {
      let next = it with (qty: it.qty + 1)
      match next {
        Item(id: i, qty: q) if q > 0 => Item(id: i, qty: q),
        _ => next,
      }
    }
  `);
});

test("14. supports mutually recursive functions", () => {
  checkOk(`
    fn is_even(n: Int) -> Bool {
      if n == 0 { ret true }
      is_odd(n - 1)
    }
    fn is_odd(n: Int) -> Bool {
      if n == 0 { ret false }
      is_even(n - 1)
    }
  `);
});

test("15. allows !io functions to call both pure and !io functions", () => {
  checkOk(`
    fn pure_fmt(x: Int) -> Str = "v={x}"
    fn run(url: Str) -> Result[Str, Str] !io {
      Io.println(pure_fmt(1))
      Time.sleep_ms(0)
      Http.get(url)
    }
  `);
});

test("16. allows lambdas to capture immutable let bindings", () => {
  checkOk(`
    fn make_mul(k: Int) -> List[Int] {
      [1, 2, 3] |> List.map(fn(x) => x * k)
    }
  `);
});

test("17. allows early ret (Never) inside if and match branches", () => {
  checkOk(`
    fn guard_val(x: Int) -> Result[Int, Str] {
      let y = if x < 0 { ret Err("neg") } else { x }
      match y {
        0 => { ret Err("zero") },
        v => Ok(v),
      }
    }
  `);
});

// --- Negative tests (17) ---

test("18. E3001 undefined variable includes 'did you mean' hint", () => {
  const d = checkHasCode("fn f() -> Int {\n  let count = 1\n  cuont\n}", "E3001");
  assert.match(d.hint, /Did you mean `count`/);
});

test("19. E3001 undefined struct field includes closest field hint", () => {
  const d = checkHasCode(
    "struct User { name: Str }\nfn f(u: User) -> Str = u.nmae",
    "E3001",
  );
  assert.match(d.hint, /Did you mean `name`/);
});

test("20. E3010 rejects implicit Int + Float coercion", () => {
  checkHasCode("fn f() -> Float = 1 + 2.5", "E3010");
});

test("21. E3010 rejects heterogeneous List elements", () => {
  checkHasCode('fn f() -> List[Int] = [1, "two"]', "E3010");
});

test("22. E3010 rejects mismatched if/else branch types", () => {
  checkHasCode('fn f(b: Bool) -> Int { if b { 1 } else { "no" } }', "E3010");
});

test("23. E3010 rejects untyped empty list literal", () => {
  checkHasCode("fn f() -> Unit {\n  let xs = []\n  ()\n}", "E3010");
});

test("24. E3010 rejects non-primitive Map keys and mismatched Map.get key type", () => {
  checkHasCode('fn f(m: Map[Str, Int]) -> Option[Int] = Map.get(m, 123)', "E3010");
});

test("25. E3010 rejects mismatched match arm return types", () => {
  checkHasCode('fn f(b: Bool) -> Int = match b { true => 1, false => "x" }', "E3010");
});

test("26. E3012 forbids Int / Int division with div/Float hint", () => {
  const d = checkHasCode("fn f(a: Int, b: Int) -> Float = a / b", "E3012");
  assert.match(d.hint, /div/);
});

test("27. E3012 forbids /= on Int variable", () => {
  checkHasCode("fn f() -> Int {\n  mut x = 10\n  x /= 2\n  x\n}", "E3012");
});

test("28. E3021 forbids reassigning immutable let binding", () => {
  checkHasCode("fn f() -> Int {\n  let x = 1\n  x = 2\n  x\n}", "E3021");
});

test("29. E3025 forbids capturing mut variable inside lambda", () => {
  checkHasCode(
    "fn f() -> List[Int] {\n  mut k = 2\n  [1, 2] |> List.map(fn(x) => x + k)\n}",
    "E3025",
  );
});

test("30. E3030 catches non-exhaustive enum match and names missing variant", () => {
  const d = checkHasCode(
    "enum State { Draft, Paid, Done }\nfn f(s: State) -> Int = match s { Draft => 1, Paid => 2 }",
    "E3030",
  );
  assert.match(d.message, /Done/);
});

test("31. E3030 catches guarded-only coverage as non-exhaustive", () => {
  checkHasCode(
    "fn f(r: Result[Int, Str]) -> Int = match r { Ok(v) if v > 0 => v, Err(_) => 0 }",
    "E3030",
  );
});

test("32. E3035 forbids silently dropping a Result value", () => {
  checkHasCode(
    'fn risky() -> Result[Int, Str] = Ok(1)\nfn f() -> Unit {\n  risky()\n  ()\n}',
    "E3035",
  );
});

test("33. E3036 rejects ? in incompatible return type or mismatched Err type", () => {
  checkHasCode('fn f() -> Int { let x = Int.parse("1")?\n x }', "E3036");
  checkHasCode('fn g() -> Result[Int, Int] { let x = Int.parse("1")?\n Ok(x) }', "E3036");
});

test("34. E3040 forbids calling !io function inside a pure function", () => {
  checkHasCode('fn pure_fn() -> Unit { Io.println("hi") }', "E3040");
});
