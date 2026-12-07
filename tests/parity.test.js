import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { emitPy } from "../dist/emit_py/emitter.js";
import { emitTs } from "../dist/emit_ts/emitter.js";
import { checkSource } from "../dist/typecheck/checker.js";

const EXAMPLES_DIR = path.resolve(import.meta.dirname, "..", "examples");
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-parity-"));

after(() => {
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
});

function assertParity(name, source, expectedStdout = null) {
  const checked = checkSource(source, `${name}.kd`);
  assert.equal(
    checked.diagnostics.length,
    0,
    `${name} check failed:\n${JSON.stringify(checked.diagnostics, null, 2)}`,
  );

  const tsCode = emitTs(checked.program, checked.info);
  const pyCode = emitPy(checked.program, checked.info);

  const tsFile = path.join(TEMP_DIR, `${name}.ts`);
  const pyFile = path.join(TEMP_DIR, `${name}.py`);
  fs.writeFileSync(tsFile, tsCode, "utf8");
  fs.writeFileSync(pyFile, pyCode, "utf8");

  const nodeRes = spawnSync("node", [tsFile], { encoding: null });
  const pyRes = spawnSync("python", [pyFile], {
    encoding: null,
    env: { ...process.env, PYTHONUTF8: "1" },
  });

  const nodeOut = nodeRes.stdout ?? Buffer.alloc(0);
  const pyOut = pyRes.stdout ?? Buffer.alloc(0);
  const nodeErr = (nodeRes.stderr ?? Buffer.alloc(0)).toString("utf8");
  const pyErr = (pyRes.stderr ?? Buffer.alloc(0)).toString("utf8");

  assert.equal(nodeRes.status, 0, `${name} Node exited ${nodeRes.status}:\n${nodeErr}`);
  assert.equal(pyRes.status, 0, `${name} Python exited ${pyRes.status}:\n${pyErr}`);

  assert.equal(
    Buffer.compare(nodeOut, pyOut),
    0,
    `${name} byte mismatch!\n--- NODE ---\n${nodeOut.toString("utf8")}\n--- PYTHON ---\n${pyOut.toString("utf8")}`,
  );

  if (expectedStdout !== null) {
    assert.equal(nodeOut.toString("utf8"), expectedStdout);
  }
}

test("01. parity: examples/01_fibonacci/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "01_fibonacci", "main.kd"), "utf8");
  assertParity("ex01", src);
});

test("02. parity: examples/02_json_validate/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "02_json_validate", "main.kd"), "utf8");
  assertParity("ex02", src);
});

test("03. parity: examples/03_sales_report/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "03_sales_report", "main.kd"), "utf8");
  assertParity("ex03", src);
});

test("04. parity: examples/04_order_state_machine/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "04_order_state_machine", "main.kd"), "utf8");
  assertParity("ex04", src);
});

test("05. parity: examples/05_api_retry/main.kd", () => {
  const src = fs.readFileSync(path.join(EXAMPLES_DIR, "05_api_retry", "main.kd"), "utf8");
  assertParity("ex05", src);
});

test("06. parity: floor division div and modulo % with negative numbers", () => {
  assertParity(
    "p06_floor_div",
    `
    fn show(a: Int, b: Int) -> Str {
      let q = a div b
      let r = a % b
      let check = q * b + r == a
      "{a} div {b} = {q}, mod = {r}, eq = {check}"
    }
    fn main() !io {
      Io.println(show(7, 3))
      Io.println(show(-7, 3))
      Io.println(show(7, -3))
      Io.println(show(-7, -3))
    }
    `,
    "7 div 3 = 2, mod = 1, eq = true\n-7 div 3 = -3, mod = 2, eq = true\n7 div -3 = -3, mod = -2, eq = true\n-7 div -3 = 2, mod = -1, eq = true\n",
  );
});

test("07. parity: Float formatting (1.0), Int(f) truncation, Bool formatting", () => {
  assertParity(
    "p07_float_fmt",
    `
    fn main() !io {
      mut x = 2.0
      x /= 2.0
      let a = Int(3.9)
      let b = Int(-3.9)
      let c = Float(5) / 2.0
      Io.println("{x}|{Str(x)}|{a}|{b}|{c}|{true}|{false}")
    }
    `,
    "1.0|1.0|3|-3|2.5|true|false\n",
  );
});

test("08. parity: mutual recursion", () => {
  assertParity(
    "p08_mutual_rec",
    `
    fn is_even(n: Int) -> Bool {
      if n == 0 { ret true }
      is_odd(n - 1)
    }
    fn is_odd(n: Int) -> Bool {
      if n == 0 { ret false }
      is_even(n - 1)
    }
    fn main() !io {
      Io.println("{is_even(10)}|{is_odd(10)}|{is_even(7)}|{is_odd(7)}")
    }
    `,
    "true|false|false|true\n",
  );
});

test("09. parity: Vietnamese UTF-8 and Str stdlib", () => {
  assertParity(
    "p09_utf8_str",
    `
    fn main() !io {
      let raw = "  Xin Chào Kodo Việt Nam  "
      let clean = raw.trim().to_lower()
      let parts = Str.split(clean, " ")
      let joined = Str.join(parts, "-")
      Io.println("{Str.len(clean)}|{joined}|{Str.contains(clean, "việt")}|{Str.starts_with(clean, "xin")}")
    }
    `,
    "22|xin-chào-kodo-việt-nam|true|true\n",
  );
});

test("10. parity: Int.parse, Float.parse, and Result ? propagation", () => {
  assertParity(
    "p10_parse_result",
    `
    fn sum_strs(a: Str, b: Str) -> Result[Float, Str] {
      let ia = Int.parse(a)?
      let fb = Float.parse(b)?
      Ok(Float(ia) + fb)
    }
    fn show(r: Result[Float, Str]) -> Str = match r {
      Ok(v) => "OK:{v}",
      Err(e) => "ERR:{e}",
    }
    fn main() !io {
      Io.println(show(sum_strs(" 42 ", "3.5")))
      Io.println(show(sum_strs("12x", "1.0")))
      Io.println(show(sum_strs("10", "abc")))
    }
    `,
  );
});

test("11. parity: Option ?, List.get bounds safety, and Map.get", () => {
  assertParity(
    "p11_option",
    `
    fn lookup(xs: List[Str], idx: Int, scores: Map[Str, Int]) -> Option[Int] {
      let key = xs.get(idx)?
      let sc = scores.get(key)?
      Some(sc * 10)
    }
    fn fmt_opt(o: Option[Int]) -> Str = match o {
      Some(v) => "Some({v})",
      None => "None",
    }
    fn main() !io {
      let names = ["An", "Binh"]
      let scores = #{"An": 9}
      Io.println(fmt_opt(lookup(names, 0, scores)))
      Io.println(fmt_opt(lookup(names, 1, scores)))
      Io.println(fmt_opt(lookup(names, -1, scores)))
      Io.println(fmt_opt(lookup(names, 5, scores)))
    }
    `,
    "Some(90)\nNone\nNone\nNone\n",
  );
});

test("12. parity: match guard fallthrough and struct pattern destructuring", () => {
  assertParity(
    "p12_match_guard",
    `
    struct User { id: Int, name: Str }
    fn tag(u: User) -> Str = match u {
      User(id: i, name: n) if i > 100 => "VIP:{n}",
      User(id: i, name: n) if i > 0 => "REG:{n}",
      _ => "GUEST",
    }
    fn main() !io {
      Io.println(tag(User(id: 200, name: "An")))
      Io.println(tag(User(id: 5, name: "Binh")))
      Io.println(tag(User(id: 0, name: "Khach")))
    }
    `,
    "VIP:An\nREG:Binh\nGUEST\n",
  );
});

test("13. parity: struct with(...) immutability and deep structural ==/!=", () => {
  assertParity(
    "p13_with_eq",
    `
    struct Point { x: Int, y: Int }
    fn main() !io {
      let p1 = Point(x: 1, y: 2)
      let p2 = p1 with (y: 9)
      let p3 = Point(x: 1, y: 9)
      let same_list = [1, 2] == [1, 2]
      let diff_map = #{"a": 1} != #{"a": 2}
      Io.println("{p1.y}|{p2.y}|{p2 == p3}|{p1 == p2}|{same_list}|{diff_map}")
    }
    `,
    "2|9|true|false|true|true\n",
  );
});

test("14. parity: Pipe |> and List immutability", () => {
  assertParity(
    "p14_pipe_list",
    `
    fn main() !io {
      let base = [5, -2, 3, 1]
      let extended = List.push(base, 4)
      let total = extended
        |> List.filter(fn(x) => x > 0)
        |> List.sort_by(fn(x) => x)
        |> List.sum()
      Io.println("{base.len()}|{extended.len()}|{total}")
    }
    `,
    "4|5|13\n",
  );
});

test("15. parity: Map insertion order and immutability", () => {
  assertParity(
    "p15_map_order",
    `
    fn main() !io {
      let m1 = #{"z": 1, "a": 2}
      let m2 = Map.set(m1, "m", 3)
      let out = Map.entries(m2)
        |> List.map(fn(e) => "{e.key}={e.val}")
        |> Str.join(",")
      Io.println("{Map.has(m1, "m")}|{Map.has(m2, "m")}|{out}")
    }
    `,
    "false|true|z=1,a=2,m=3\n",
  );
});

test("16. parity: ranges, while, break, continue, and early ret", () => {
  assertParity(
    "p16_loops",
    `
    fn scan(limit: Int) -> Int {
      mut acc = 0
      for i in 0..5 {
        if i == 2 { continue }
        acc += i
      }
      mut w = 0
      while w < 10 {
        w += 1
        if w == limit { ret acc + w }
        if w == 4 { break }
      }
      acc + w
    }
    fn main() !io {
      Io.println("{scan(3)}|{scan(99)}")
    }
    `,
    "11|12\n",
  );
});

test("17. parity: higher-order functions and complex block lambdas", () => {
  assertParity(
    "p17_hof_lambda",
    `
    fn apply_all(xs: List[Int], f: fn(Int) -> Int) -> List[Int] = List.map(xs, f)
    fn main() !io {
      let k = 10
      let out = apply_all([1, 2, 3], fn(x) => {
        let doubled = x * 2
        if doubled > 2 {
          doubled + k
        } else {
          doubled
        }
      })
      Io.println("{List.sum(out)}")
    }
    `,
    "32\n",
  );
});

test("18. parity: Math helpers, recursive Enum AST, and JS strict-mode identifier escaping", () => {
  const fnName = "ev" + "al";
  assertParity(
    "p18_ast_eval",
    `
    enum Node {
      Num(v: Int)
      Add(l: Node, r: Node)
      Div(l: Node, r: Node)
    }
    fn ${fnName}(n: Node) -> Result[Int, Str] {
      match n {
        Num(v) => Ok(v),
        Add(l, r) => Ok(${fnName}(l)? + ${fnName}(r)?),
        Div(l, r) => {
          let lv = ${fnName}(l)?
          let rv = ${fnName}(r)?
          if rv == 0 { ret Err("div0") }
          Ok(lv div rv)
        },
      }
    }
    fn show(r: Result[Int, Str]) -> Str = match r {
      Ok(v) => "={v}",
      Err(e) => "!{e}",
    }
    fn main() !io {
      let ok_ast = Div(l: Add(l: Num(v: 10), r: Num(v: Math.abs_int(-5))), r: Num(v: Math.max_int(2, 3)))
      let bad_ast = Div(l: Num(v: 10), r: Num(v: Math.min_int(0, 5)))
      Io.println("{show(${fnName}(ok_ast))}|{show(${fnName}(bad_ast))}")
    }
    `,
    "=5|!div0\n",
  );
});
