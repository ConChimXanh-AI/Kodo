import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { emitPy } from "../dist/emit_py/emitter.js";
import { emitJs, emitTs } from "../dist/emit_ts/emitter.js";
import { checkSource } from "../dist/typecheck/checker.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const SKILL_PATH = path.join(REPO_ROOT, "ai-skill", "SKILL.md");
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-ai-skill-"));

after(() => {
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
});

function extractKodoBlocks(markdown) {
  const blocks = [];
  const regex = /```kodo\r?\n([\s\S]*?)```/g;
  let match;
  while ((match = regex.exec(markdown)) !== null) {
    const prefix = markdown.slice(0, match.index);
    const startLine = prefix.split(/\r?\n/).length;
    blocks.push({
      index: blocks.length + 1,
      startLine,
      code: match[1],
    });
  }
  return blocks;
}

const skillRaw = fs.readFileSync(SKILL_PATH, "utf8");
const kodoBlocks = extractKodoBlocks(skillRaw);

test("01. ai-skill/SKILL.md has valid frontmatter, required sections, and lean token budget", () => {
  assert.match(skillRaw, /^---\r?\nname:\s*ai-skill\r?\ndescription:\s*.+\r?\n---\r?\n/);
  assert.ok(skillRaw.length <= 18000, `SKILL.md exceeded char budget: ${skillRaw.length}`);
  const lineCount = skillRaw.split(/\r?\n/).length;
  assert.ok(lineCount <= 400, `SKILL.md exceeded line budget: ${lineCount}`);

  assert.match(skillRaw, /Core Grammar Cheat Sheet/);
  assert.match(skillRaw, /Core Standard Library/);
  assert.match(skillRaw, /Ten Canonical Patterns/);
  assert.match(skillRaw, /Forbidden Pitfalls/);
  assert.match(skillRaw, /check .*--json/);
  assert.ok(
    kodoBlocks.length >= 10,
    `Expected at least 10 runnable Kodo examples in SKILL.md, found ${kodoBlocks.length}`,
  );
});

for (const block of kodoBlocks) {
  const label = `pattern_${String(block.index).padStart(2, "0")}_line_${block.startLine}`;
  test(`02.${String(block.index).padStart(2, "0")} SKILL.md example #${block.index} (line ${block.startLine}) compiles & runs identically on JS and Python`, () => {
    const checked = checkSource(block.code, `${label}.kd`);
    assert.equal(
      checked.diagnostics.length,
      0,
      `SKILL.md block #${block.index} (line ${block.startLine}) failed typecheck:\n${JSON.stringify(checked.diagnostics, null, 2)}`,
    );

    const tsCode = emitTs(checked.program, checked.info);
    const jsCode = emitJs(checked.program, checked.info);
    const pyCode = emitPy(checked.program, checked.info);

    const tsFile = path.join(TEMP_DIR, `${label}.ts`);
    const jsFile = path.join(TEMP_DIR, `${label}.mjs`);
    const pyFile = path.join(TEMP_DIR, `${label}.py`);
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

    assert.equal(
      tsRes.status,
      0,
      `Block #${block.index} TS failed (${tsRes.status}):\n${(tsRes.stderr ?? Buffer.alloc(0)).toString("utf8")}`,
    );
    assert.equal(
      jsRes.status,
      0,
      `Block #${block.index} JS failed (${jsRes.status}):\n${(jsRes.stderr ?? Buffer.alloc(0)).toString("utf8")}`,
    );
    assert.equal(
      pyRes.status,
      0,
      `Block #${block.index} Python failed (${pyRes.status}):\n${(pyRes.stderr ?? Buffer.alloc(0)).toString("utf8")}`,
    );

    const tsOut = tsRes.stdout ?? Buffer.alloc(0);
    const jsOut = jsRes.stdout ?? Buffer.alloc(0);
    const pyOut = pyRes.stdout ?? Buffer.alloc(0);

    assert.ok(tsOut.length > 0, `Block #${block.index} produced empty stdout`);
    assert.equal(
      Buffer.compare(tsOut, pyOut),
      0,
      `Block #${block.index} TS vs Python mismatch!\nTS: ${tsOut.toString("utf8")}\nPY: ${pyOut.toString("utf8")}`,
    );
    assert.equal(
      Buffer.compare(jsOut, pyOut),
      0,
      `Block #${block.index} JS vs Python mismatch!\nJS: ${jsOut.toString("utf8")}\nPY: ${pyOut.toString("utf8")}`,
    );
  });
}
