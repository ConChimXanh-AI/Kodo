import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { emitPy } from "../dist/emit_py/emitter.js";
import { emitJs, emitTs } from "../dist/emit_ts/emitter.js";
import { checkSource } from "../dist/typecheck/checker.js";

const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-stdlib-parity-"));

after(() => {
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
});

function assertStdlibParity(name, source, expectedStdout = null) {
  const checked = checkSource(source, `${name}.kd`);
  assert.equal(
    checked.diagnostics.length,
    0,
    `${name} check failed:\n${JSON.stringify(checked.diagnostics, null, 2)}`,
  );

  const tsCode = emitTs(checked.program, checked.info);
  const jsCode = emitJs(checked.program, checked.info);
  const pyCode = emitPy(checked.program, checked.info);

  const tsFile = path.join(TEMP_DIR, `${name}.ts`);
  const jsFile = path.join(TEMP_DIR, `${name}.mjs`);
  const pyFile = path.join(TEMP_DIR, `${name}.py`);
  fs.writeFileSync(tsFile, tsCode, "utf8");
  fs.writeFileSync(jsFile, jsCode, "utf8");
  fs.writeFileSync(pyFile, pyCode, "utf8");

  const tsRes = spawnSync("node", [tsFile], { encoding: null, shell: false });
  const jsRes = spawnSync("node", [jsFile], { encoding: null, shell: false });
  const pyRes = spawnSync("python", [pyFile], {
    encoding: null,
    shell: false,
    env: { ...process.env, PYTHONUTF8: "1" },
  });

  const tsOut = tsRes.stdout ?? Buffer.alloc(0);
  const jsOut = jsRes.stdout ?? Buffer.alloc(0);
  const pyOut = pyRes.stdout ?? Buffer.alloc(0);

  assert.equal(tsRes.status, 0, `${name} TS exited ${tsRes.status}:\n${(tsRes.stderr ?? Buffer.alloc(0)).toString("utf8")}`);
  assert.equal(jsRes.status, 0, `${name} JS exited ${jsRes.status}:\n${(jsRes.stderr ?? Buffer.alloc(0)).toString("utf8")}`);
  assert.equal(pyRes.status, 0, `${name} PY exited ${pyRes.status}:\n${(pyRes.stderr ?? Buffer.alloc(0)).toString("utf8")}`);

  assert.equal(
    Buffer.compare(tsOut, pyOut),
    0,
    `${name} TS vs Python byte mismatch!\n--- TS ---\n${tsOut.toString("utf8")}\n--- PYTHON ---\n${pyOut.toString("utf8")}`,
  );
  assert.equal(
    Buffer.compare(jsOut, pyOut),
    0,
    `${name} Playground JS vs Python byte mismatch!\n--- JS ---\n${jsOut.toString("utf8")}\n--- PYTHON ---\n${pyOut.toString("utf8")}`,
  );

  if (expectedStdout !== null) {
    assert.equal(tsOut.toString("utf8"), expectedStdout);
  }
}

test("01. Str: case, predicates, trim, and is_empty parity", () => {
  assertStdlibParity(
    "str_basic",
    `
    fn main() !io {
      let raw = "  Xin chào Kodo  "
      let clean = raw.trim()
      Io.println("{Str.is_empty(\"\")}|{clean.is_empty()}|{clean.len()}")
      Io.println("{clean.to_lower()}|{clean.to_upper()}")
      Io.println("{clean.starts_with(\"Xin\")}|{clean.ends_with(\"Kodo\")}|{clean.contains(\"chào\")}")
    }
    `,
    "true|false|13\nxin chào kodo|XIN CHÀO KODO\ntrue|true|true\n",
  );
});

test("02. Str: Unicode/emoji codepoint slice, index_of, split, replace, repeat, pad_start, lines", () => {
  assertStdlibParity(
    "str_unicode",
    `
    fn main() !io {
      let msg = "🚀A-🚀B"
      let chars = msg.split("")
      Io.println("len={msg.len()} parts={Str.join(chars, \"|\")}")
      Io.println("slice={msg.slice(0, 3)} idxB={msg.index_of(\"B\").unwrap_or(-1)} idxZ={msg.index_of(\"Z\").unwrap_or(-1)}")
      Io.println("rep={msg.replace(\"🚀\", \"*\")} r0={\"x\".repeat(0)} r3={\"ab\".repeat(3)}")
      Io.println("pad1={\"42\".pad_start(5, \"0\")} pad2={\"7\".pad_start(6, \"ab\")}")
      let ls = "d1\\r\\nd2\\nd3\\n".lines()
      let empty_ls = "".lines()
      Io.println("lines={Str.join(ls, \",\")} empty={empty_ls.len()}")
    }
    `,
    "len=5 parts=🚀|A|-|🚀|B\nslice=🚀A- idxB=4 idxZ=-1\nrep=*A-*B r0= r3=ababab\npad1=00042 pad2=ababa7\nlines=d1,d2,d3 empty=0\n",
  );
});

test("03. List: immutability, first/last/get, take/drop, reverse, concat, contains, unique", () => {
  assertStdlibParity(
    "list_core",
    `
    struct Tag { id: Int, name: Str }

    fn main() !io {
      let base = [10, 20, 30, 20, 10]
      let pushed = base.push(40)
      let rev = base.reverse()
      let uniq = base.unique()
      let empty_xs: List[Int] = []
      Io.println("orig={base.len()} pushed={pushed.len()} empty={empty_xs.is_empty()}")
      Io.println("first={base.first().unwrap_or(-1)} last={base.last().unwrap_or(-1)} efirst={empty_xs.first().unwrap_or(-1)}")
      Io.println("take={base.take(2).sum()} drop={base.drop(3).sum()} takeNeg={base.take(-2).len()}")
      Io.println("rev={rev.first().unwrap_or(0)} uniq={uniq.len()} concat={base.concat([5, 5]).len()}")

      let tags = [Tag(id: 1, name: "ai"), Tag(id: 2, name: "kd"), Tag(id: 1, name: "ai")]
      Io.println("hasTag={tags.contains(Tag(id: 2, name: \"kd\"))} uniqTags={tags.unique().len()}")
    }
    `,
    "orig=5 pushed=6 empty=true\nfirst=10 last=10 efirst=-1\ntake=30 drop=30 takeNeg=0\nrev=10 uniq=3 concat=7\nhasTag=true uniqTags=2\n",
  );
});

test("04. List: higher-order filter, map, flat_map, fold, find, any, all, sort_by, sum_float", () => {
  assertStdlibParity(
    "list_hof",
    `
    fn main() !io {
      let nums = [3, 1, 4, 2]
      let expanded = nums
        |> List.sort_by(fn(x) => x)
        |> List.flat_map(fn(x) => [x, x * 10])
      let found = expanded.find(fn(x) => x > 15).unwrap_or(-1)
      let has_big = expanded.any(fn(x) => x == 40)
      let all_pos = expanded.all(fn(x) => x > 0)
      let total = expanded |> List.fold(0, fn(acc, x) => acc + x)
      let floats = [1.5, 2.25, 0.25]
      Io.println("len={expanded.len()} found={found} any={has_big} all={all_pos} total={total} fsum={floats.sum_float()}")
    }
    `,
    "len=8 found=20 any=true all=true total=110 fsum=4.0\n",
  );
});

test("05. Map: immutability, len, is_empty, set, remove, keys, values, entries, merge order", () => {
  assertStdlibParity(
    "map_core",
    `
    fn main() !io {
      let m0: Map[Str, Int] = #{}
      let m1 = #{"2": 20, "1": 10, "a": 1}
      let m2 = m1.set("b", 2)
      let m3 = m2.remove("1")
      let merged = m3.merge(#{"2": 99, "c": 3})
      Io.println("e0={m0.is_empty()} m1={m1.len()} m2={m2.len()} m3={m3.len()} has1={m3.has(\"1\")}")
      Io.println("keys={Str.join(merged.keys(), \",\")} vals={merged.values().sum()}")
      let pairs = merged.entries() |> List.map(fn(e) => "{e.key}:{e.val}")
      Io.println("entries={Str.join(pairs, \"|\")}")
    }
    `,
    "e0=true m1=3 m2=4 m3=3 has1=false\nkeys=2,a,b,c vals=105\nentries=2:99|a:1|b:2|c:3\n",
  );
});

test("06. Math: exact integer and float operations including half-away-from-zero round and safe sqrt", () => {
  assertStdlibParity(
    "math_core",
    `
    fn main() !io {
      Io.println("int={Math.abs_int(-42)}|{Math.min_int(9, 4)}|{Math.max_int(9, 4)}|{Math.clamp_int(15, 0, 10)}")
      Io.println("pow={Math.pow_int(2, 20)}|{Math.pow_int(-3, 3)} gcd={Math.gcd(-48, 18)}|{Math.gcd(0, 0)}")
      Io.println("flt={Math.abs_float(-3.5)}|{Math.min_float(1.5, -2.0)}|{Math.max_float(1.5, -2.0)}|{Math.clamp_float(-5.0, 0.0, 1.0)}")
      Io.println("fcr={Math.floor(2.9)}|{Math.floor(-2.1)}|{Math.ceil(2.1)}|{Math.ceil(-2.9)}")
      Io.println("rnd={Math.round(2.5)}|{Math.round(3.5)}|{Math.round(-2.5)}|{Math.round(-2.4)}|{Math.round(0.0)}")
      let s1 = Math.sqrt(9.0).unwrap_or(-1.0)
      let s2 = match Math.sqrt(-4.0) {
        Ok(v) => Str(v),
        Err(e) => e,
      }
      Io.println("sqrt={s1}|{s2}")
    }
    `,
    "int=42|4|9|10\npow=1048576|-27 gcd=6|0\nflt=3.5|-2.0|1.5|0.0\nfcr=2|-3|3|-2\nrnd=3|4|-3|-2|0\nsqrt=3.0|sqrt of negative Float\n",
  );
});

test("07. Result & Option: combinators, method syntax, and pipe chaining", () => {
  assertStdlibParity(
    "result_option",
    `
    fn parse_pos(s: Str) -> Result[Int, Str] {
      Int.parse(s)
        |> Result.map_err(fn(e) => "bad:{e}")
        |> Result.and_then(fn(n) => if n > 0 { Ok(n * 2) } else { Err("non-pos") })
    }

    fn main() !io {
      let r1 = parse_pos("21")
      let r2 = parse_pos("-5")
      let r3 = parse_pos("abc")
      Io.println("flags={r1.is_ok()}|{r1.is_err()}|{r2.is_err()}")
      Io.println("u1={r1.unwrap_or(0)} u2={r2.unwrap_or(99)} u3={r3.unwrap_or_else(fn(e) => e.len())}")
      let r_mapped = r1.map(fn(x) => x + 8)
      Io.println("mapped={r_mapped.unwrap_or(0)} toOpt={r1.to_option().unwrap_or(0)}|{r2.to_option().is_none()}")

      let opt1: Option[Int] = Some(10)
      let opt2: Option[Int] = None
      let chained = opt1
        |> Option.map(fn(x) => x + 5)
        |> Option.and_then(fn(x) => if x > 10 { Some(x * 2) } else { None })
      let as_res1 = chained.ok_or("empty")
      let as_res2 = opt2.ok_or("missing")
      Io.println("opt={chained.is_some()}|{chained.unwrap_or(0)}|{as_res1.unwrap_or(0)}|{as_res2.unwrap_or_else(fn(_e) => -1)}")
    }
    `,
    "flags=true|false|true\nu1=42 u2=99 u3=22\nmapped=50 toOpt=42|true\nopt=true|30|30|-1\n",
  );
});

test("08. Json: typed getters, nested objects, lists, canonical stringify, and map encoders", () => {
  assertStdlibParity(
    "json_full",
    `
    fn decode(raw: Str) -> Result[Str, Str] {
      let root = Json.parse(raw)?
      let name = Json.get_str(root, "name")?
      let age = Json.get_int(root, "age")?
      let score = Json.get_float(root, "score")?
      let active = Json.get_bool(root, "active")?
      let nick = Json.get_opt_str(root, "nick")?.unwrap_or("none")
      let meta = Json.get_obj(root, "meta")?
      let role = Json.get_str(meta, "role")?
      let tags = Json.get_str_list(root, "tags")?
      let nums = Json.get_int_list(root, "nums")?
      let ks = Str.join(Json.keys(root), ",")
      let canon = Json.stringify(meta)
      Ok("{name}|{age}|{score}|{active}|{nick}|{role}|{Str.join(tags, \"+\")}|{nums.sum()}|{Json.has(root, \"nick\")}|{ks}|{canon}")
    }

    fn main() !io {
      let payload = "\\{\\"name\\":\\"Phước\\",\\"age\\":28,\\"score\\":9.5,\\"active\\":true,\\"nick\\":null,\\"meta\\":\\{\\"z\\":1,\\"role\\":\\"admin\\"\\},\\"tags\\":[\\"ai\\",\\"kodo\\"],\\"nums\\":[10,20,30]\\}"
      Io.println(decode(payload).unwrap_or_else(fn(e) => "ERR:{e}"))

      let sm = #{"2": "hai", "1": "một"}
      let im = #{"b": 2, "a": 1}
      Io.println(Json.encode_str("hi \\"kodo\\""))
      Io.println(Json.from_str_map(sm))
      Io.println(Json.from_int_map(im))
    }
    `,
    'Phước|28|9.5|true|none|admin|ai+kodo|60|false|active,age,meta,name,nick,nums,score,tags|{"role":"admin","z":1}\n"hi \\"kodo\\""\n{"2":"hai","1":"một"}\n{"b":2,"a":1}\n',
  );
});

test("09. Json: strict type rejection parity (bool is NOT Int or Float in Python/JS)", () => {
  assertStdlibParity(
    "json_errors",
    `
    fn inspect() -> Result[Str, Str] {
      let j = Json.parse("\\{\\"flag\\":true,\\"arr\\":[1,true]\\}")?
      let e1 = match Json.get_int(j, "flag") { Ok(_) => "ok", Err(e) => e }
      let e2 = match Json.get_float(j, "flag") { Ok(_) => "ok", Err(e) => e }
      let e3 = match Json.get_int_list(j, "arr") { Ok(_) => "ok", Err(e) => e }
      let e4 = match Json.parse("[1,2,3]") { Ok(_) => "ok", Err(e) => e }
      let e5 = match Json.parse("\\{bad") { Ok(_) => "ok", Err(e) => e }
      Ok("{e1}|{e2}|{e3}|{e4}|{e5}")
    }

    fn main() !io {
      Io.println(inspect().unwrap_or("fail"))
    }
    `,
    "field 'flag' must be Int|field 'flag' must be Float|field 'arr' must be List[Int]|expected JSON object|invalid JSON\n",
  );
});

test("10. Time: pure deterministic ISO-8601 UTC & duration helpers + !io clocks", () => {
  assertStdlibParity(
    "time_core",
    `
    fn pure_time_report() -> Str {
      let t0 = Time.format_iso_utc(0)
      let t_neg = Time.format_iso_utc(-1)
      let t_pos = Time.format_iso_utc(1733616000123)
      let p1 = Time.parse_iso_utc("2024-12-08T00:00:00.123Z").unwrap_or(-1)
      let p2 = Time.parse_iso_utc("2024-12-08T00:00:00.5Z").unwrap_or(-1)
      let p_bad = match Time.parse_iso_utc("2026-02-30T00:00:00Z") {
        Ok(v) => Str(v),
        Err(e) => e,
      }
      let d0 = Time.format_duration_ms(0)
      let d1 = Time.format_duration_ms(90061250)
      let d_neg = Time.format_duration_ms(-65000)
      "{t0}|{t_neg}|{t_pos}|{p1}|{p2}|{p_bad}|{d0}|{d1}|{d_neg}"
    }

    fn main() !io {
      Io.println(pure_time_report())
      let now = Time.now_ms()
      let m1 = Time.monotonic_ms()
      Time.sleep_ms(1)
      let m2 = Time.monotonic_ms()
      Io.println("clock_ok={now > 1700000000000 and m2 >= m1}")
    }
    `,
    "1970-01-01T00:00:00.000Z|1969-12-31T23:59:59.999Z|2024-12-08T00:00:00.123Z|1733616000123|1733616000500|invalid ISO-8601 UTC timestamp|0ms|1d 1h 1m 1s 250ms|-1m 5s\nclock_ok=true\n",
  );
});

test("11. Stdlib typechecker safety: !io isolation on Time clocks, E3035 on dropped Result combinators, and callback type checks", () => {
  const pureClock = checkSource("fn bad() -> Int = Time.now_ms()", "bad_clock.kd");
  assert.ok(pureClock.diagnostics.some((d) => d.code === "E3040"), "Expected E3040 when calling Time.now_ms in pure fn");

  const pureFormat = checkSource("fn ok_pure() -> Str = Time.format_iso_utc(0)", "ok_pure.kd");
  assert.equal(pureFormat.diagnostics.length, 0);

  const droppedMappedResult = checkSource(
    'fn f(r: Result[Int, Str]) -> Unit {\n  r.map(fn(x) => x + 1)\n  ()\n}',
    "dropped.kd",
  );
  assert.ok(droppedMappedResult.diagnostics.some((d) => d.code === "E3035"), "Expected E3035 on dropped Result.map");

  const badFlatMap = checkSource(
    "fn f(xs: List[Int]) -> List[Int] = xs.flat_map(fn(x) => x + 1)",
    "bad_flatmap.kd",
  );
  assert.ok(badFlatMap.diagnostics.some((d) => d.code === "E3010"), "Expected E3010 on non-List flat_map return");

  const badAndThenErr = checkSource(
    "fn f(r: Result[Int, Str]) -> Result[Int, Str] = r.and_then(fn(x) => Err(404))",
    "bad_andthen.kd",
  );
  assert.ok(badAndThenErr.diagnostics.some((d) => d.code === "E3010"), "Expected E3010 on mismatched Err type in Result.and_then");
});
