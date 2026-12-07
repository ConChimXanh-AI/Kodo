import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const VSCODE_DIR = path.join(REPO_ROOT, "editors", "vscode");
const EXAMPLES_DIR = path.join(REPO_ROOT, "examples");

const {
  resolveCliInvocation,
  parseDiagnosticsJson,
  runKodoCheck,
  runKodoFormat,
} = require(path.join(VSCODE_DIR, "src", "diagnostics_bridge.js"));

function readJson(relPath) {
  const full = path.join(VSCODE_DIR, relPath);
  return JSON.parse(fs.readFileSync(full, "utf8"));
}

function collectRegexPatterns(node, trail = "$", out = []) {
  if (Array.isArray(node)) {
    node.forEach((item, idx) => collectRegexPatterns(item, `${trail}[${idx}]`, out));
    return out;
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if ((k === "match" || k === "begin" || k === "end") && typeof v === "string") {
        out.push({ path: `${trail}.${k}`, pattern: v });
      } else {
        collectRegexPatterns(v, `${trail}.${k}`, out);
      }
    }
  }
  return out;
}

function collectIncludes(node, out = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectIncludes(item, out);
    return out;
  }
  if (node && typeof node === "object") {
    if (typeof node.include === "string") {
      out.push(node.include);
    }
    for (const v of Object.values(node)) {
      collectIncludes(v, out);
    }
  }
  return out;
}

function readZipEntryNames(zipPath) {
  const buf = fs.readFileSync(zipPath);
  assert.ok(buf.length >= 22, "VSIX archive is unexpectedly small");
  assert.equal(buf.readUInt32LE(0), 0x04034b50, "Expected ZIP local file header magic PK\\x03\\x04");

  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.ok(eocdOffset >= 0, "Could not locate ZIP End of Central Directory record");

  const entryCount = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const entries = [];

  let cursor = cdOffset;
  for (let i = 0; i < entryCount; i += 1) {
    assert.equal(buf.readUInt32LE(cursor), 0x02014b50, `Invalid central directory signature at ${cursor}`);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const name = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString("utf8");
    entries.push(name);
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

test("01. manifest package.json is valid and insulated as commonjs", () => {
  const pkg = readJson("package.json");
  assert.equal(pkg.name, "kodo-lang");
  assert.equal(pkg.type, "commonjs");
  assert.equal(pkg.main, "./src/extension.js");
  assert.ok(fs.existsSync(path.join(VSCODE_DIR, pkg.main)));
  assert.equal(pkg.contributes.languages[0].id, "kodo");
  assert.deepEqual(pkg.contributes.languages[0].extensions, [".kd"]);
  assert.equal(pkg.contributes.grammars[0].scopeName, "source.kodo");
  assert.ok(pkg.contributes.configuration.properties["kodo.cliPath"]);
  assert.ok(pkg.contributes.configuration.properties["kodo.checkOnSave"]);
  assert.ok(pkg.contributes.commands.some((c) => c.command === "kodo.checkFile"));
  assert.ok(pkg.contributes.commands.some((c) => c.command === "kodo.formatFile"));
});

test("02. language-configuration.json has comments, brackets, autoClosingPairs, and valid regexes", () => {
  const cfg = readJson("language-configuration.json");
  assert.equal(cfg.comments.lineComment, "//");
  assert.deepEqual(cfg.comments.blockComment, ["/*", "*/"]);
  assert.equal(cfg.brackets.length, 3);
  assert.ok(cfg.autoClosingPairs.some((p) => p.open === "\"" && p.close === "\""));
  assert.doesNotThrow(() => new RegExp(cfg.indentationRules.increaseIndentPattern));
  assert.doesNotThrow(() => new RegExp(cfg.indentationRules.decreaseIndentPattern));
  assert.doesNotThrow(() => new RegExp(cfg.wordPattern));

  const incRe = new RegExp(cfg.indentationRules.increaseIndentPattern);
  const decRe = new RegExp(cfg.indentationRules.decreaseIndentPattern);
  assert.equal(incRe.test("fn main() !io {"), true);
  assert.equal(incRe.test("  Ok(v) => "), true);
  assert.equal(decRe.test("  }"), true);
});

test("03. snippets/kodo.json defines core Kodo snippets", () => {
  const snippets = readJson("snippets/kodo.json");
  const prefixes = new Set(Object.values(snippets).map((s) => s.prefix));
  for (const required of ["fn", "fnio", "main", "struct", "enum", "match", "matchres", "pipe", "let", "mut", "map"]) {
    assert.ok(prefixes.has(required), `Missing snippet prefix '${required}'`);
  }
  for (const [name, entry] of Object.entries(snippets)) {
    assert.ok(entry.prefix && entry.body, `Snippet '${name}' must have prefix and body`);
  }
});

test("04. TextMate grammar repository references and regexes are valid", () => {
  const grammar = readJson("syntaxes/kodo.tmLanguage.json");
  assert.equal(grammar.scopeName, "source.kodo");
  assert.ok(grammar.repository && typeof grammar.repository === "object");

  const includes = collectIncludes(grammar);
  for (const inc of includes) {
    assert.ok(inc.startsWith("#"), `Unexpected non-local include: ${inc}`);
    const key = inc.slice(1);
    assert.ok(Object.hasOwn(grammar.repository, key), `Missing repository rule '${key}'`);
  }

  const patterns = collectRegexPatterns(grammar);
  assert.ok(patterns.length >= 20, "Expected at least 20 TextMate regex patterns");
  for (const p of patterns) {
    assert.doesNotThrow(() => new RegExp(p.pattern), `Invalid regex at ${p.path}: ${p.pattern}`);
  }
});

test("05. TextMate grammar matches all core Kodo tokens, interpolation, pipe, and operators", () => {
  const grammar = readJson("syntaxes/kodo.tmLanguage.json");
  const repo = grammar.repository;

  const findRule = (group, ruleName) =>
    repo[group].patterns.find((r) => r.name === ruleName);

  assert.match("fn main() !io {", new RegExp(findRule("effects", "storage.modifier.effect.kodo").match));
  assert.match("ret Ok(42)", new RegExp(findRule("keywords", "keyword.control.kodo").match));
  assert.match("struct User { name: Str }", new RegExp(findRule("keywords", "keyword.declaration.kodo").match));
  assert.match("a div b and not c", new RegExp(findRule("keywords", "keyword.operator.word.kodo").match));
  assert.match("Some(Ok(true))", new RegExp(findRule("constants", "constant.language.constructor.kodo").match));
  assert.match("1_000", new RegExp(findRule("numbers", "constant.numeric.integer.kodo").match));
  assert.match("3.1415", new RegExp(findRule("numbers", "constant.numeric.float.kodo").match));
  assert.match("Result[Int, Str]", new RegExp(findRule("types", "support.type.builtin.kodo").match));
  assert.match("xs |> List.map(fn(x) => x + 1)", new RegExp(findRule("operators", "keyword.operator.pipe.kodo").match));
  assert.match("for i in 0..=10 {", new RegExp(findRule("operators", "keyword.operator.range.kodo").match));
  assert.match('#{ "k": 1 }', new RegExp(findRule("operators", "punctuation.section.map.begin.kodo").match));
  assert.match("fn(x) -> Int => x?", new RegExp(findRule("operators", "keyword.operator.arrow.kodo").match));
  assert.match("// line comment", new RegExp(findRule("comments", "comment.line.double-slash.kodo").match));
  assert.match('"{name}"', new RegExp(repo.strings.patterns.find((p) => p.include === "#interpolation").begin));
  assert.match('"\\"\\n\\{ok\\}"', new RegExp(repo.strings.patterns.find((p) => p.name === "constant.character.escape.kodo").match));
});

test("06. resolveCliInvocation selects configured, workspace, and PATH targets safely", () => {
  const ws = resolveCliInvocation({ workspaceRoot: REPO_ROOT });
  assert.equal(ws.source, "workspace");
  assert.equal(ws.command, "node");
  assert.deepEqual(ws.baseArgs, [path.join(REPO_ROOT, "dist", "cli", "main.js")]);

  const customJs = resolveCliInvocation({
    workspaceRoot: REPO_ROOT,
    configuredCliPath: "C:\\tools\\kodo.js",
    configuredNodePath: "C:\\node\\node.exe",
  });
  assert.equal(customJs.source, "configured");
  assert.equal(customJs.command, "C:\\node\\node.exe");
  assert.deepEqual(customJs.baseArgs, ["C:\\tools\\kodo.js"]);

  const customBin = resolveCliInvocation({
    workspaceRoot: REPO_ROOT,
    configuredCliPath: "C:\\tools\\kodo.exe",
  });
  assert.equal(customBin.source, "configured");
  assert.equal(customBin.command, "C:\\tools\\kodo.exe");
  assert.deepEqual(customBin.baseArgs, []);

  const fallback = resolveCliInvocation({ workspaceRoot: os.tmpdir() });
  assert.equal(fallback.source, "path");
  assert.equal(fallback.command, "kodo");
});

test("07. parseDiagnosticsJson converts 1-based spans to 0-based ranges and preserves hints", () => {
  const sample = JSON.stringify({
    ok: false,
    version: "0.1",
    diagnostics: [
      {
        code: "E3021",
        severity: "error",
        span: { file: "a.kd", line: 3, col: 5, endLine: 3, endCol: 10 },
        message: "Cannot assign to immutable variable `x`.",
        hint: "Declare with `mut x = ...` if reassignment is intended.",
        expected: "mutable binding",
        found: "immutable binding",
        fix: null,
      },
    ],
  });

  const parsed = parseDiagnosticsJson(sample);
  assert.ok(parsed);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.diagnostics.length, 1);
  const d = parsed.diagnostics[0];
  assert.equal(d.startLine, 2);
  assert.equal(d.startCol, 4);
  assert.equal(d.endLine, 2);
  assert.equal(d.endCol, 9);
  assert.equal(d.code, "E3021");
  assert.match(d.displayMessage, /Hint: Declare with `mut x = \.\.\.`/);

  assert.equal(parseDiagnosticsJson(""), null);
  assert.equal(parseDiagnosticsJson("not-json"), null);
});

test("08. runKodoCheck passes cleanly on examples/01_fibonacci/main.kd", async () => {
  const target = path.join(EXAMPLES_DIR, "01_fibonacci", "main.kd");
  const res = await runKodoCheck(target, { workspaceRoot: REPO_ROOT });
  assert.equal(res.error, null);
  assert.equal(res.ok, true);
  assert.equal(res.exitCode, 0);
  assert.equal(res.diagnostics.length, 0);
});

test("09. runKodoCheck reports E3021 type error and hint from live CLI even with exitCode 1", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-vscode-err-"));
  try {
    const filePath = path.join(tmpDir, "bad_mut.kd");
    fs.writeFileSync(filePath, "fn main() -> Int {\n  let x = 1\n  x = 2\n  x\n}\n", "utf8");

    const res = await runKodoCheck(filePath, { workspaceRoot: REPO_ROOT });
    assert.equal(res.error, null);
    assert.equal(res.ok, false);
    assert.equal(res.exitCode, 1);
    assert.ok(res.diagnostics.length >= 1);
    const diag = res.diagnostics.find((d) => d.code === "E3021");
    assert.ok(diag, "Expected E3021 diagnostic");
    assert.equal(diag.startLine, 2);
    assert.ok(diag.hint.length > 0);
    assert.match(diag.displayMessage, /Hint:/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("10. runKodoCheck reports E2xxx syntax diagnostics cleanly", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-vscode-syn-"));
  try {
    const filePath = path.join(tmpDir, "bad_syntax.kd");
    fs.writeFileSync(filePath, "fn broken( -> Int {\n  1\n}\n", "utf8");

    const res = await runKodoCheck(filePath, { workspaceRoot: REPO_ROOT });
    assert.equal(res.error, null);
    assert.equal(res.ok, false);
    assert.ok(res.diagnostics.some((d) => /^E2\d{3}$/.test(d.code)), "Expected E2xxx syntax diagnostic");
    assert.ok(res.diagnostics[0].hint.length > 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("11. diagnostics bridge prevents command injection (shell: false, no shell execution on special filenames)", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-vscode-inj-"));
  try {
    const sentinel = path.join(tmpDir, "PWNED.txt");
    const nastyName = "safe & echo INJECTED; $(bad) (1).kd";
    const filePath = path.join(tmpDir, nastyName);
    fs.writeFileSync(filePath, "fn main() -> Int = 42\n", "utf8");

    const res = await runKodoCheck(filePath, { workspaceRoot: REPO_ROOT });
    assert.equal(res.error, null);
    assert.equal(res.ok, true);
    assert.equal(fs.existsSync(sentinel), false);

    const nulAttempt = await runKodoCheck("bad\0path.kd", { workspaceRoot: REPO_ROOT });
    assert.equal(nulAttempt.ok, false);
    assert.match(nulAttempt.error, /NUL/);

    const bridgeSrc = fs.readFileSync(path.join(VSCODE_DIR, "src", "diagnostics_bridge.js"), "utf8");
    const lspClientSrc = fs.readFileSync(path.join(VSCODE_DIR, "src", "lsp_client.js"), "utf8");
    const extSrc = fs.readFileSync(path.join(VSCODE_DIR, "src", "extension.js"), "utf8");
    const forbiddenExec = new RegExp("\\bex" + "ec(?:Sync)?\\s*\\(");
    const forbiddenDynamic = new RegExp("\\bev" + "al\\s*\\(");
    const forbiddenShellTrue = /shell\s*:\s*true/;

    for (const src of [bridgeSrc, lspClientSrc, extSrc]) {
      assert.equal(forbiddenExec.test(src), false, "Forbidden shell execution call detected");
      assert.equal(forbiddenDynamic.test(src), false, "Forbidden dynamic code execution call detected");
      assert.equal(forbiddenShellTrue.test(src), false, "shell: true must never be enabled");
    }
    assert.match(bridgeSrc, /\bexecFile\b/);
    assert.match(bridgeSrc, /shell:\s*false/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("12. runKodoFormat formats a .kd file safely via CLI bridge", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-vscode-fmt-"));
  try {
    const filePath = path.join(tmpDir, "unformatted.kd");
    fs.writeFileSync(filePath, "fn   add( a:Int,b : Int )->Int{ret a+b}\n", "utf8");

    const fmtRes = await runKodoFormat(filePath, { workspaceRoot: REPO_ROOT });
    assert.equal(fmtRes.error, null);
    assert.equal(fmtRes.ok, true);
    const formatted = fs.readFileSync(filePath, "utf8");
    assert.match(formatted, /fn add\(a: Int, b: Int\) -> Int/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("13. packaged .vsix archive exists and contains all required extension entries", () => {
  const vsixPath = path.join(VSCODE_DIR, "kodo-lang-0.1.0.vsix");
  assert.equal(fs.existsSync(vsixPath), true, `Missing packaged VSIX at ${vsixPath}`);

  const stat = fs.statSync(vsixPath);
  assert.ok(stat.size > 1024, "Expected packaged .vsix to be > 1 KB");

  const entries = new Set(readZipEntryNames(vsixPath));
  const requiredEntries = [
    "[Content_Types].xml",
    "extension.vsixmanifest",
    "extension/package.json",
    "extension/language-configuration.json",
    "extension/syntaxes/kodo.tmLanguage.json",
    "extension/snippets/kodo.json",
    "extension/src/extension.js",
    "extension/src/diagnostics_bridge.js",
    "extension/src/lsp_client.js",
  ];
  for (const entry of requiredEntries) {
    assert.ok(entries.has(entry), `Missing required VSIX entry: ${entry}`);
  }
});
