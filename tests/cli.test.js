import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");
const CLI_PATH = path.join(ROOT, "dist", "cli", "main.js");
const EXAMPLES_DIR = path.join(ROOT, "examples");
const WORK_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-cli-test-"));

after(() => {
  fs.rmSync(WORK_TMP, { recursive: true, force: true });
});

function runCli(args, cwd = WORK_TMP) {
  return spawnSync("node", [CLI_PATH, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, PYTHONUTF8: "1" },
  });
}

test("01. kodo --version and --help return exit code 0", () => {
  const v = runCli(["--version"]);
  assert.equal(v.status, 0);
  assert.match(v.stdout, /kodo 0\.1\.0/);

  const h = runCli(["--help"]);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /kodo check/);
});

test("02. kodo check exits 0 on valid file and 1 on type error", () => {
  const okFile = path.join(EXAMPLES_DIR, "01_fibonacci", "main.kd");
  const rOk = runCli(["check", okFile], ROOT);
  assert.equal(rOk.status, 0);
  assert.match(rOk.stdout, /OK:/);

  const badFile = path.join(WORK_TMP, "bad_type.kd");
  fs.writeFileSync(badFile, "fn f() -> Float = 1 + 2.5\n", "utf8");
  const rBad = runCli(["check", badFile]);
  assert.equal(rBad.status, 1);
  assert.match(rBad.stderr, /E3010/);
});

test("03. kodo check --json outputs stable AI-readable JSON schema for valid and error files", () => {
  const okFile = path.join(EXAMPLES_DIR, "02_json_validate", "main.kd");
  const rOk = runCli(["check", okFile, "--json"], ROOT);
  assert.equal(rOk.status, 0);
  const okJson = JSON.parse(rOk.stdout);
  assert.equal(okJson.ok, true);
  assert.equal(okJson.version, "0.1");
  assert.deepEqual(okJson.diagnostics, []);

  const errFile = path.join(WORK_TMP, "err_json.kd");
  fs.writeFileSync(errFile, "fn f() -> Unit {\n  let x = 1\n  x = 2\n}\n", "utf8");
  const rErr = runCli(["check", errFile, "--json"]);
  assert.equal(rErr.status, 1);
  const errJson = JSON.parse(rErr.stdout);
  assert.equal(errJson.ok, false);
  assert.equal(errJson.version, "0.1");
  assert.equal(errJson.diagnostics[0].code, "E3021");
  for (const field of ["code", "severity", "span", "message", "hint", "expected", "found", "fix"]) {
    assert.equal(field in errJson.diagnostics[0], true, `missing ${field}`);
  }
});

test("04. kodo run --target js and --target py produce identical stdout on 01_fibonacci", () => {
  const file = path.join(EXAMPLES_DIR, "01_fibonacci", "main.kd");
  const rJs = runCli(["run", file, "--target", "js"], ROOT);
  const rPy = runCli(["run", file, "--target", "py"], ROOT);
  assert.equal(rJs.status, 0, rJs.stderr);
  assert.equal(rPy.status, 0, rPy.stderr);
  assert.equal(rJs.stdout, rPy.stdout);
  assert.match(rJs.stdout, /fib\(10\) = 55 \[odd\]/);
});

test("05. kodo run --target js and --target py produce identical stdout on 03_sales_report", () => {
  const file = path.join(EXAMPLES_DIR, "03_sales_report", "main.kd");
  const rJs = runCli(["run", file, "--target", "js"], ROOT);
  const rPy = runCli(["run", file, "--target", "py"], ROOT);
  assert.equal(rJs.status, 0, rJs.stderr);
  assert.equal(rPy.status, 0, rPy.stderr);
  assert.equal(rJs.stdout, rPy.stdout);
  assert.match(rJs.stdout, /Bakery: 120000/);
});

test("06. kodo build --target js and --target py emit runnable output inside safe outDir", () => {
  const srcFile = path.join(WORK_TMP, "hello.kd");
  fs.writeFileSync(srcFile, 'fn main() !io { Io.println("hello build") }\n', "utf8");

  const bJs = runCli(["build", "hello.kd", "--target", "js", "--out", "dist_js"]);
  const bPy = runCli(["build", "hello.kd", "--target", "py", "--out", "dist_py"]);
  assert.equal(bJs.status, 0, bJs.stderr);
  assert.equal(bPy.status, 0, bPy.stderr);

  const runJs = spawnSync("node", [path.join(WORK_TMP, "dist_js", "hello.ts")], { encoding: "utf8" });
  const runPy = spawnSync("python", [path.join(WORK_TMP, "dist_py", "hello.py")], {
    encoding: "utf8",
    env: { ...process.env, PYTHONUTF8: "1" },
  });
  assert.equal(runJs.stdout, "hello build\n");
  assert.equal(runPy.stdout, "hello build\n");
});

test("07. security: kodo build blocks path traversal outside working directory", () => {
  const srcFile = path.join(WORK_TMP, "sec.kd");
  fs.writeFileSync(srcFile, "fn main() !io { () }\n", "utf8");

  const outsideDir = path.join(os.tmpdir(), "kodo-traversal-target");
  const res = runCli(["build", "sec.kd", "--target", "js", "--out", "../kodo-traversal-target"]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /path traversal|forbidden/i);
  assert.equal(fs.existsSync(path.join(outsideDir, "sec.ts")), false);
});

test("08. kodo fmt --check detects unformatted code and kodo fmt fixes it cleanly", () => {
  const file = path.join(WORK_TMP, "messy_fmt.kd");
  fs.writeFileSync(file, "fn  hi( x : Int ) -> Int {   x+1 }\n", "utf8");

  const chk1 = runCli(["fmt", file, "--check"]);
  assert.equal(chk1.status, 1);

  const fmtRun = runCli(["fmt", file]);
  assert.equal(fmtRun.status, 0);

  const chk2 = runCli(["fmt", file, "--check"]);
  assert.equal(chk2.status, 0);
});

test("09. kodo check exits 1 for missing file in both text and --json modes", () => {
  const rText = runCli(["check", "nope.kd"]);
  assert.equal(rText.status, 1);

  const rJson = runCli(["check", "nope.kd", "--json"]);
  assert.equal(rJson.status, 1);
  const parsed = JSON.parse(rJson.stdout);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.diagnostics[0].code, "E4001");
});

test("10. kodo returns exit 1 on unknown command or invalid --target", () => {
  const r1 = runCli(["unknowncmd"]);
  assert.equal(r1.status, 1);

  const r2 = runCli(["run", "x.kd", "--target", "rust"]);
  assert.equal(r2.status, 1);
});
