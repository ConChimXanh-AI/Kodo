import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import {
  encodeLspMessage,
  filePathToUri,
  LspFrameParser,
} from "../dist/lsp/protocol.js";
import { KodoLanguageServer } from "../dist/lsp/server.js";

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const {
  KodoLspClient,
  resolveLspServerInvocation,
} = require(path.join(REPO_ROOT, "editors", "vscode", "src", "lsp_client.js"));

function createHarness() {
  const outbox = [];
  let exitCode = null;
  const server = new KodoLanguageServer(
    (msg) => outbox.push(msg),
    (code) => {
      exitCode = code;
    },
  );

  let nextId = 1;
  return {
    server,
    outbox,
    getExitCode: () => exitCode,
    request(method, params) {
      const id = nextId++;
      server.handleMessage({ jsonrpc: "2.0", id, method, params });
      const reply = outbox.find((m) => m.id === id);
      assert.ok(reply, `Missing reply for request #${id} (${method})`);
      return reply;
    },
    notify(method, params) {
      server.handleMessage({ jsonrpc: "2.0", method, params });
    },
    latestDiagnostics(uri) {
      for (let i = outbox.length - 1; i >= 0; i -= 1) {
        const m = outbox[i];
        if (m.method === "textDocument/publishDiagnostics" && m.params?.uri === uri) {
          return m.params.diagnostics;
        }
      }
      return null;
    },
  };
}

test("01. LspFrameParser handles UTF-8 multi-byte split chunks, pipelined frames, and malformed frames", () => {
  const received = [];
  const errors = [];
  const parser = new LspFrameParser(
    (m) => received.push(m),
    (code, msg) => errors.push({ code, msg }),
  );

  const msg1 = { jsonrpc: "2.0", id: 1, method: "hover", params: { note: "Xin chào Phước 🚀" } };
  const msg2 = { jsonrpc: "2.0", id: 2, method: "shutdown", params: null };
  const combined = Buffer.concat([encodeLspMessage(msg1), encodeLspMessage(msg2)]);

  for (let i = 0; i < combined.length; i += 7) {
    parser.feed(combined.subarray(i, i + 7));
  }

  assert.equal(errors.length, 0);
  assert.equal(received.length, 2);
  assert.equal(received[0].params.note, "Xin chào Phước 🚀");
  assert.equal(received[1].method, "shutdown");

  // Malformed JSON followed by a valid message recovers cleanly
  const brokenBody = Buffer.from("{broken-json", "utf8");
  const brokenFrame = Buffer.concat([
    Buffer.from(`Content-Length: ${brokenBody.length}\r\n\r\n`, "ascii"),
    brokenBody,
    encodeLspMessage({ jsonrpc: "2.0", id: 3, method: "ping" }),
  ]);
  parser.feed(brokenFrame);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].code, -32700);
  assert.equal(received.length, 3);
  assert.equal(received[2].id, 3);
});

test("02. initialize, unknown method, shutdown, and exit follow LSP 3.17 lifecycle", () => {
  const h = createHarness();
  const initRes = h.request("initialize", { processId: 1, rootUri: null, capabilities: {} });
  assert.ok(!initRes.error);
  const caps = initRes.result.capabilities;
  assert.equal(caps.hoverProvider, true);
  assert.equal(caps.definitionProvider, true);
  assert.equal(caps.documentFormattingProvider, true);
  assert.deepEqual(caps.completionProvider.triggerCharacters, ["."]);
  assert.equal(caps.renameProvider.prepareProvider, true);

  h.notify("initialized", {});

  const unknown = h.request("workspace/nonExistentMethod", {});
  assert.equal(unknown.error.code, -32601);

  const shut = h.request("shutdown", null);
  assert.equal(shut.result, null);

  const afterShut = h.request("textDocument/hover", {});
  assert.equal(afterShut.error.code, -32600);

  h.notify("exit", null);
  assert.equal(h.getExitCode(), 0);

  // Unclean exit without shutdown exits with code 1
  const h2 = createHarness();
  h2.notify("exit", null);
  assert.equal(h2.getExitCode(), 1);
});

test("03. didOpen, didChange (full & ranged), and didClose publish accurate live diagnostics and release memory", () => {
  const h = createHarness();
  h.request("initialize", {});
  const uri = "file:///workspace/live.kd";

  h.notify("textDocument/didOpen", {
    textDocument: {
      uri,
      languageId: "kodo",
      version: 1,
      text: "fn calc() -> Int {\n  let x = 10\n  x\n}\n",
    },
  });
  assert.deepEqual(h.latestDiagnostics(uri), []);
  assert.equal(h.server.getOpenDocumentCount(), 1);

  // Introduce immutable reassignment error E3021
  h.notify("textDocument/didChange", {
    textDocument: { uri, version: 2 },
    contentChanges: [{ text: "fn calc() -> Int {\n  let x = 10\n  x = 20\n  x\n}\n" }],
  });
  const errDiags = h.latestDiagnostics(uri);
  assert.equal(errDiags.length, 1);
  assert.equal(errDiags[0].code, "E3021");
  assert.match(errDiags[0].message, /Hint:/);

  // Fix using incremental ranged edit (`let` -> `mut` on line 1, char 2..5)
  h.notify("textDocument/didChange", {
    textDocument: { uri, version: 3 },
    contentChanges: [
      {
        range: { start: { line: 1, character: 2 }, end: { line: 1, character: 5 } },
        text: "mut",
      },
    ],
  });
  assert.deepEqual(h.latestDiagnostics(uri), []);

  h.notify("textDocument/didClose", { textDocument: { uri } });
  assert.deepEqual(h.latestDiagnostics(uri), []);
  assert.equal(h.server.getOpenDocumentCount(), 0);
});

test("04. hover displays inferred types for functions, locals, struct fields, and stdlib calls", () => {
  const h = createHarness();
  h.request("initialize", {});
  const uri = "file:///workspace/hover.kd";
  const src = [
    "struct User { id: Int, email: Str }",
    "fn greet(u: User) -> Str {",
    "  let clean = Str.trim(u.email)",
    "  clean",
    "}",
  ].join("\n");

  h.notify("textDocument/didOpen", {
    textDocument: { uri, languageId: "kodo", version: 1, text: src },
  });

  // Hover on `greet` (line 1, char 4)
  const fnHover = h.request("textDocument/hover", {
    textDocument: { uri },
    position: { line: 1, character: 4 },
  });
  assert.match(fnHover.result.contents.value, /fn greet\(u: User\) -> Str/);

  // Hover on `clean` (line 2, char 7)
  const varHover = h.request("textDocument/hover", {
    textDocument: { uri },
    position: { line: 2, character: 7 },
  });
  assert.match(varHover.result.contents.value, /let clean: Str/);

  // Hover on `.email` field access (line 2, char 27)
  const fieldHover = h.request("textDocument/hover", {
    textDocument: { uri },
    position: { line: 2, character: 27 },
  });
  assert.match(fieldHover.result.contents.value, /\(field\) User\.email: Str/);

  // Hover on `Str.trim` (line 2, char 19)
  const stdHover = h.request("textDocument/hover", {
    textDocument: { uri },
    position: { line: 2, character: 19 },
  });
  assert.match(stdHover.result.contents.value, /Str\.trim/);
});

test("05. completion provides stdlib methods, struct fields, list methods, and locals even on incomplete lines", () => {
  const h = createHarness();
  h.request("initialize", {});
  const uri = "file:///workspace/complete.kd";
  const goodSrc = [
    "struct Account { owner: Str, balance: Int }",
    "fn work(acc: Account, nums: List[Int]) -> Int {",
    "  let bonus = 5",
    "  acc.balance + bonus + nums.sum()",
    "}",
  ].join("\n");

  h.notify("textDocument/didOpen", {
    textDocument: { uri, languageId: "kodo", version: 1, text: goodSrc },
  });

  // User types incomplete `  Str.pa` mid-function
  const edit1 = [
    "struct Account { owner: Str, balance: Int }",
    "fn work(acc: Account, nums: List[Int]) -> Int {",
    "  let bonus = 5",
    "  Str.pa",
    "}",
  ].join("\n");
  h.notify("textDocument/didChange", {
    textDocument: { uri, version: 2 },
    contentChanges: [{ text: edit1 }],
  });
  const cStr = h.request("textDocument/completion", {
    textDocument: { uri },
    position: { line: 3, character: 8 },
  });
  assert.ok(cStr.result.some((it) => it.label === "pad_start"));

  // User types incomplete `  acc.` mid-function
  const edit2 = [
    "struct Account { owner: Str, balance: Int }",
    "fn work(acc: Account, nums: List[Int]) -> Int {",
    "  let bonus = 5",
    "  acc.",
    "}",
  ].join("\n");
  h.notify("textDocument/didChange", {
    textDocument: { uri, version: 3 },
    contentChanges: [{ text: edit2 }],
  });
  const cStruct = h.request("textDocument/completion", {
    textDocument: { uri },
    position: { line: 3, character: 6 },
  });
  const structLabels = cStruct.result.map((it) => it.label);
  assert.ok(structLabels.includes("owner"));
  assert.ok(structLabels.includes("balance"));

  // User types incomplete `  nums.fl`
  const edit3 = [
    "struct Account { owner: Str, balance: Int }",
    "fn work(acc: Account, nums: List[Int]) -> Int {",
    "  let bonus = 5",
    "  nums.fl",
    "}",
  ].join("\n");
  h.notify("textDocument/didChange", {
    textDocument: { uri, version: 4 },
    contentChanges: [{ text: edit3 }],
  });
  const cList = h.request("textDocument/completion", {
    textDocument: { uri },
    position: { line: 3, character: 9 },
  });
  assert.ok(cList.result.some((it) => it.label === "flat_map"));

  // Lexical prefix `  bo` suggests `bonus`
  const edit4 = [
    "struct Account { owner: Str, balance: Int }",
    "fn work(acc: Account, nums: List[Int]) -> Int {",
    "  let bonus = 5",
    "  bo",
    "}",
  ].join("\n");
  h.notify("textDocument/didChange", {
    textDocument: { uri, version: 5 },
    contentChanges: [{ text: edit4 }],
  });
  const cLex = h.request("textDocument/completion", {
    textDocument: { uri },
    position: { line: 3, character: 4 },
  });
  assert.ok(cLex.result.some((it) => it.label === "bonus"));
});

test("06. go-to-definition resolves functions, locals, struct types, fields, and enum variants", () => {
  const h = createHarness();
  h.request("initialize", {});
  const uri = "file:///workspace/def.kd";
  const src = [
    "struct Point { x: Int, y: Int }",
    "enum Mode { Fast, Safe(level: Int) }",
    "fn norm(p: Point) -> Int {",
    "  let dx = p.x",
    "  dx",
    "}",
    "fn run() -> Int {",
    "  let m = Safe(level: 2)",
    "  match m { Fast => 0, Safe(lv) => norm(Point(x: lv, y: 1)) }",
    "}",
  ].join("\n");

  h.notify("textDocument/didOpen", {
    textDocument: { uri, languageId: "kodo", version: 1, text: src },
  });

  // `dx` usage on line 4 -> `let dx` on line 3
  const defDx = h.request("textDocument/definition", {
    textDocument: { uri },
    position: { line: 4, character: 3 },
  });
  assert.equal(defDx.result.range.start.line, 3);
  assert.equal(defDx.result.range.start.character, 6);

  // `p.x` field on line 3 -> `x: Int` in struct Point on line 0
  const defField = h.request("textDocument/definition", {
    textDocument: { uri },
    position: { line: 3, character: 14 },
  });
  assert.equal(defField.result.range.start.line, 0);
  assert.equal(defField.result.range.start.character, 15);

  // `norm(...)` call on line 8 -> `fn norm` on line 2
  const defFn = h.request("textDocument/definition", {
    textDocument: { uri },
    position: { line: 8, character: 37 },
  });
  assert.equal(defFn.result.range.start.line, 2);
  assert.equal(defFn.result.range.start.character, 3);

  // `Safe(level: 2)` on line 7 -> `Safe` variant on line 1
  const defVar = h.request("textDocument/definition", {
    textDocument: { uri },
    position: { line: 7, character: 12 },
  });
  assert.equal(defVar.result.range.start.line, 1);
});

test("07. rename is lexical-scope aware and rejects invalid or reserved names", () => {
  const h = createHarness();
  h.request("initialize", {});
  const uri = "file:///workspace/rename.kd";
  const src = [
    "struct Box { val: Int }",
    "fn first_fn(b: Box) -> Int {",
    "  mut count = b.val",
    "  count += 1",
    "  count",
    "}",
    "fn second_fn() -> Int {",
    "  let count = 99",
    "  count",
    "}",
  ].join("\n");

  h.notify("textDocument/didOpen", {
    textDocument: { uri, languageId: "kodo", version: 1, text: src },
  });

  // prepareRename on `count` inside first_fn (line 3, char 4)
  const prep = h.request("textDocument/prepareRename", {
    textDocument: { uri },
    position: { line: 3, character: 4 },
  });
  assert.equal(prep.result.placeholder, "count");

  // Rename `count` in first_fn -> only 3 occurrences in lines 2..4, NOT lines 7..8!
  const renLocal = h.request("textDocument/rename", {
    textDocument: { uri },
    position: { line: 3, character: 4 },
    newName: "step_count",
  });
  const localEdits = renLocal.result.changes[uri];
  assert.equal(localEdits.length, 3);
  assert.ok(localEdits.every((e) => e.range.start.line >= 2 && e.range.start.line <= 4));

  // Rename `struct Box` -> updates `struct Box` AND `b: Box`
  const renStruct = h.request("textDocument/rename", {
    textDocument: { uri },
    position: { line: 0, character: 8 },
    newName: "Cell",
  });
  assert.equal(renStruct.result.changes[uri].length, 2);

  // Reject renaming variable to reserved keyword `let`
  const badKw = h.request("textDocument/rename", {
    textDocument: { uri },
    position: { line: 3, character: 4 },
    newName: "let",
  });
  assert.equal(badKw.error.code, -32602);

  // Reject renaming struct to lowercase identifier
  const badCase = h.request("textDocument/rename", {
    textDocument: { uri },
    position: { line: 0, character: 8 },
    newName: "cell",
  });
  assert.equal(badCase.error.code, -32602);
});

test("08. formatting formats valid code cleanly and returns [] without crashing on broken code", () => {
  const h = createHarness();
  h.request("initialize", {});
  const uri = "file:///workspace/fmt.kd";

  h.notify("textDocument/didOpen", {
    textDocument: {
      uri,
      languageId: "kodo",
      version: 1,
      text: "fn   add( a:Int,b :Int )->Int{ret a+b}\n",
    },
  });
  const fmtOk = h.request("textDocument/formatting", {
    textDocument: { uri },
    options: { tabSize: 2, insertSpaces: true },
  });
  assert.equal(fmtOk.result.length, 1);
  assert.match(fmtOk.result[0].newText, /fn add\(a: Int, b: Int\) -> Int/);

  // Broken code while user is mid-keystroke -> safe empty edit array
  h.notify("textDocument/didChange", {
    textDocument: { uri, version: 2 },
    contentChanges: [{ text: "fn broken( -> Int {" }],
  });
  const fmtBroken = h.request("textDocument/formatting", {
    textDocument: { uri },
    options: { tabSize: 2, insertSpaces: true },
  });
  assert.deepEqual(fmtBroken.result, []);
});

test("09. resilience & memory bounds: 300 incomplete keystroke edits and LRU document cap never crash or leak", () => {
  const h = createHarness();
  h.request("initialize", {});

  const brokenFragments = [
    "fn ",
    "fn demo(",
    "fn demo(x: ",
    "fn demo(x: Int) -> ",
    "fn demo(x: Int) -> Int {\n  let s = \"unclosed {x",
    "fn demo(x: Int) -> Int {\n  /* unclosed comment",
    "fn demo(x: Int) -> Int {\n  match x {",
    "fn demo(x: Int) -> Int {\n  x |> ",
    "fn demo(x: Int) -> Int {\n  Str.",
    "fn demo(x: Int) -> Int {\n  #{ \"k\": ",
  ];

  const baseHeap = process.memoryUsage().heapUsed;
  const uri = "file:///workspace/typing.kd";
  h.notify("textDocument/didOpen", {
    textDocument: { uri, languageId: "kodo", version: 1, text: "" },
  });

  for (let i = 0; i < 300; i += 1) {
    const frag = brokenFragments[i % brokenFragments.length];
    h.outbox.length = 0;
    h.notify("textDocument/didChange", {
      textDocument: { uri, version: i + 2 },
      contentChanges: [{ text: frag }],
    });
    h.request("textDocument/hover", {
      textDocument: { uri },
      position: { line: 1, character: 999 },
    });
    h.request("textDocument/completion", {
      textDocument: { uri },
      position: { line: 1, character: 6 },
    });
    h.request("textDocument/definition", {
      textDocument: { uri },
      position: { line: 0, character: 3 },
    });
    h.request("textDocument/formatting", {
      textDocument: { uri },
      options: { tabSize: 2, insertSpaces: true },
    });
  }

  // Test LRU cap across 300 distinct open documents (capped at 256)
  for (let i = 0; i < 300; i += 1) {
    h.outbox.length = 0;
    h.notify("textDocument/didOpen", {
      textDocument: {
        uri: `file:///workspace/tmp_${i}.kd`,
        languageId: "kodo",
        version: 1,
        text: `fn f_${i}() -> Int = ${i}\n`,
      },
    });
  }
  assert.ok(h.server.getOpenDocumentCount() <= 256, `Expected <= 256 open docs, got ${h.server.getOpenDocumentCount()}`);

  const endHeap = process.memoryUsage().heapUsed;
  const deltaMb = (endHeap - baseHeap) / (1024 * 1024);
  assert.ok(deltaMb < 40, `Unexpectedly high heap growth during fuzzing: ${deltaMb.toFixed(2)} MB`);
});

test("10. end-to-end stdio integration via editors/vscode KodoLspClient against dist/lsp/server.js", async () => {
  const inv = resolveLspServerInvocation({ workspaceRoot: REPO_ROOT });
  assert.equal(inv.source, "workspaceLsp");

  const notifications = [];
  const client = new KodoLspClient({
    workspaceRoot: REPO_ROOT,
    onNotification: (method, params) => {
      notifications.push({ method, params });
    },
  });

  try {
    const started = await client.start(filePathToUri(REPO_ROOT));
    assert.equal(started, true, "Expected KodoLspClient to start and initialize over stdio");

    const docUri = filePathToUri(path.join(REPO_ROOT, "virtual_e2e.kd"));
    client.notify("textDocument/didOpen", {
      textDocument: {
        uri: docUri,
        languageId: "kodo",
        version: 1,
        text: "fn double(n: Int) -> Int = n * 2\nfn main() !io {\n  Io.println(Str(double(21)))\n}\n",
      },
    });

    const hover = await client.request("textDocument/hover", {
      textDocument: { uri: docUri },
      position: { line: 2, character: 19 },
    });
    assert.ok(hover && hover.contents);
    assert.match(hover.contents.value, /fn double\(n: Int\) -> Int/);

    const def = await client.request("textDocument/definition", {
      textDocument: { uri: docUri },
      position: { line: 2, character: 19 },
    });
    assert.equal(def.range.start.line, 0);

    const completions = await client.request("textDocument/completion", {
      textDocument: { uri: docUri },
      position: { line: 2, character: 5 },
    });
    assert.ok(Array.isArray(completions) && completions.some((c) => c.label === "println"));

    assert.ok(notifications.some((n) => n.method === "textDocument/publishDiagnostics"));
  } finally {
    await client.stop();
  }
});

test("11. npm pack --dry-run produces a clean package with zero test/benchmark/vsix/secret bloat", () => {
  const bundledNpmCli = path.join(
    path.dirname(process.execPath),
    "node_modules",
    "npm",
    "bin",
    "npm-cli.js",
  );
  const useNodeCli = spawnSync(process.execPath, [bundledNpmCli, "--version"], {
    encoding: "utf8",
    shell: false,
  }).status === 0;
  const res = useNodeCli
    ? spawnSync(
        process.execPath,
        [bundledNpmCli, "pack", "--dry-run", "--json", "--ignore-scripts"],
        { cwd: REPO_ROOT, encoding: "utf8", shell: false },
      )
    : spawnSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
        cwd: REPO_ROOT,
        encoding: "utf8",
        shell: false,
      });
  assert.equal(res.status, 0, `npm pack --dry-run failed:\n${res.stderr}`);

  const parsed = JSON.parse(res.stdout.trim());
  assert.ok(Array.isArray(parsed) && parsed.length === 1);
  const files = parsed[0].files.map((f) => f.path);
  const fileSet = new Set(files);

  for (const required of [
    "package.json",
    "LICENSE",
    "README.md",
    "README.vi.md",
    "docs/SPEC.md",
    "docs/GRAMMAR.ebnf",
    "ai-skill/SKILL.md",
    "dist/cli/main.js",
    "dist/lsp/server.js",
  ]) {
    assert.ok(fileSet.has(required), `Missing required published file in npm tarball: ${required}`);
  }

  for (const p of files) {
    assert.equal(p.startsWith("tests/"), false, `Test file leaked into npm package: ${p}`);
    assert.equal(p.startsWith("benchmarks/"), false, `Benchmark file leaked into npm package: ${p}`);
    assert.equal(p.startsWith("playground/"), false, `Playground file leaked into npm package: ${p}`);
    assert.equal(p.startsWith("editors/"), false, `Editor extension leaked into npm package: ${p}`);
    assert.equal(p.startsWith("scripts/"), false, `Build script leaked into npm package: ${p}`);
    assert.equal(p.startsWith("src/"), false, `Raw TS source leaked into npm package: ${p}`);
    assert.equal(p.endsWith(".vsix"), false, `VSIX binary leaked into npm package: ${p}`);
    assert.notEqual(p, "GOAL_KE_HOACH.md", "Internal roadmap leaked into npm package");
    assert.notEqual(p, "AGENTS.md", "Internal agent config leaked into npm package");
  }
});
