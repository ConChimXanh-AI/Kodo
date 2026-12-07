import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { emitJs, emitTs } from "../dist/emit_ts/emitter.js";
import { checkSource } from "../dist/typecheck/checker.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const EXAMPLES_DIR = path.join(ROOT, "examples");
const PG_DIR = path.join(ROOT, "playground");
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-pg-test-"));

after(() => {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
});

for (const ex of [
  "01_fibonacci",
  "02_json_validate",
  "03_sales_report",
  "04_order_state_machine",
  "05_api_retry",
]) {
  test(`emitJs runs in pure ESM and matches emitTs stdout byte-for-byte on ${ex}`, () => {
    const src = fs.readFileSync(path.join(EXAMPLES_DIR, ex, "main.kd"), "utf8");
    const checked = checkSource(src, `${ex}.kd`);
    assert.equal(checked.diagnostics.length, 0);

    const jsCode = emitJs(checked.program, checked.info);
    const tsCode = emitTs(checked.program, checked.info);

    const jsFile = path.join(TMP_DIR, `${ex}.mjs`);
    const tsFile = path.join(TMP_DIR, `${ex}.ts`);
    fs.writeFileSync(jsFile, jsCode, "utf8");
    fs.writeFileSync(tsFile, tsCode, "utf8");

    const rJs = spawnSync("node", [jsFile], { encoding: null });
    const rTs = spawnSync("node", [tsFile], { encoding: null });
    assert.equal(rJs.status, 0, (rJs.stderr ?? Buffer.alloc(0)).toString("utf8"));
    assert.equal(rTs.status, 0, (rTs.stderr ?? Buffer.alloc(0)).toString("utf8"));
    assert.equal(Buffer.compare(rJs.stdout, rTs.stdout), 0);
  });
}

test("playground static bundle contains required compiler files and examples", () => {
  for (const rel of [
    "index.html",
    "styles.css",
    "app.js",
    "examples.js",
    "compiler/typecheck/checker.js",
    "compiler/emit_ts/emitter.js",
    "compiler/emit_py/emitter.js",
    "compiler/cli/fmt.js",
  ]) {
    assert.equal(fs.existsSync(path.join(PG_DIR, rel)), true, `Missing playground/${rel}`);
  }
});

test("playground source files contain zero unsafe innerHTML, eval, or new Function", () => {
  for (const rel of ["index.html", "app.js"]) {
    const content = fs.readFileSync(path.join(PG_DIR, rel), "utf8");
    assert.equal(/innerHTML|outerHTML/.test(content), false, `Found innerHTML in ${rel}`);
    assert.equal(/\beval\s*\(|new\s+Function\s*\(/.test(content), false, `Found eval/Function in ${rel}`);
  }
});
