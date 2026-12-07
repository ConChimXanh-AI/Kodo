#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  formatDiagnosticsJson,
  formatDiagnosticsPretty,
} from "../diagnostics/diagnostic.js";
import { emitPy } from "../emit_py/emitter.js";
import { emitTs } from "../emit_ts/emitter.js";
import { checkSource } from "../typecheck/checker.js";
import { formatSource } from "./fmt.js";
import { startStdioLspServer } from "../lsp/server.js";
import { resolveSafeOutDir, safeStem } from "./security.js";

const VERSION = "0.1.0";

function printUsage(): void {
  const help = [
    `Kodo CLI v${VERSION}`,
    "",
    "Usage:",
    "  kodo check <file.kd> [--json]",
    "  kodo run <file.kd> [--target js|py]",
    "  kodo build <file.kd> --target js|py --out <dir>",
    "  kodo fmt <file.kd> [--check]",
    "  kodo lsp [--stdio]",
    "  kodo --version | --help",
  ].join("\n");
  console.log(help);
}

function readSourceFile(filePath: string): { absPath: string; source: string } | null {
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    console.error(`Error: file not found: ${filePath}`);
    return null;
  }
  return { absPath, source: fs.readFileSync(absPath, "utf8") };
}

function cmdCheck(args: readonly string[]): number {
  let filePath: string | null = null;
  let jsonMode = false;

  for (const a of args) {
    if (a === "--json") {
      jsonMode = true;
    } else if (!a.startsWith("-")) {
      filePath = a;
    } else {
      console.error(`Unknown flag for 'check': ${a}`);
      return 1;
    }
  }

  if (filePath === null) {
    console.error("Usage: kodo check <file.kd> [--json]");
    return 1;
  }

  if (!fs.existsSync(path.resolve(filePath))) {
    if (jsonMode) {
      console.log(
        JSON.stringify({
          ok: false,
          version: "0.1",
          diagnostics: [
            {
              code: "E4001",
              severity: "error",
              span: { file: filePath, line: 1, col: 1, endLine: 1, endCol: 1 },
              message: `File not found: ${filePath}`,
              hint: "Check the file path and try again.",
              expected: "existing .kd file",
              found: filePath,
              fix: null,
            },
          ],
        }),
      );
    } else {
      console.error(`Error: file not found: ${filePath}`);
    }
    return 1;
  }

  const source = fs.readFileSync(path.resolve(filePath), "utf8");
  const res = checkSource(source, filePath);

  if (jsonMode) {
    console.log(formatDiagnosticsJson(res.diagnostics, false));
  } else if (res.diagnostics.length === 0) {
    console.log(`OK: ${filePath} (0 errors)`);
  } else {
    console.error(formatDiagnosticsPretty(res.diagnostics, { [filePath]: source }));
  }

  return res.diagnostics.length === 0 ? 0 : 1;
}

function parseTargetFlag(args: readonly string[]): {
  filePath: string | null;
  target: "js" | "py";
  outDir: string | null;
  error: string | null;
} {
  let filePath: string | null = null;
  let target: "js" | "py" = "js";
  let outDir: string | null = null;

  for (let i = 0; i < args.length; i += 1) {
    const a = args[i]!;
    if (a === "--target") {
      const val = args[i + 1];
      if (val !== "js" && val !== "py") {
        return { filePath, target, outDir, error: "Invalid --target (expected 'js' or 'py')." };
      }
      target = val;
      i += 1;
    } else if (a === "--out") {
      const val = args[i + 1];
      if (val === undefined || val.length === 0) {
        return { filePath, target, outDir, error: "Missing directory after --out." };
      }
      outDir = val;
      i += 1;
    } else if (!a.startsWith("-")) {
      filePath = a;
    } else {
      return { filePath, target, outDir, error: `Unknown flag: ${a}` };
    }
  }
  return { filePath, target, outDir, error: null };
}

function cmdRun(args: readonly string[]): number {
  const parsed = parseTargetFlag(args);
  if (parsed.error !== null || parsed.filePath === null || parsed.outDir !== null) {
    console.error(parsed.error ?? "Usage: kodo run <file.kd> [--target js|py]");
    return 1;
  }

  const loaded = readSourceFile(parsed.filePath);
  if (loaded === null) return 1;

  const checked = checkSource(loaded.source, parsed.filePath);
  if (checked.diagnostics.length > 0) {
    console.error(formatDiagnosticsPretty(checked.diagnostics, { [parsed.filePath]: loaded.source }));
    return 1;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kodo-run-"));
  try {
    if (parsed.target === "js") {
      const code = emitTs(checked.program, checked.info);
      const outFile = path.join(tmpDir, "main.ts");
      fs.writeFileSync(outFile, code, "utf8");
      const run = spawnSync("node", [outFile], { stdio: "inherit", shell: false });
      return run.status ?? 1;
    }
    const code = emitPy(checked.program, checked.info);
    const outFile = path.join(tmpDir, "main.py");
    fs.writeFileSync(outFile, code, "utf8");
    const run = spawnSync("python", [outFile], {
      stdio: "inherit",
      shell: false,
      env: { ...process.env, PYTHONUTF8: "1" },
    });
    return run.status ?? 1;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function cmdBuild(args: readonly string[]): number {
  const parsed = parseTargetFlag(args);
  if (parsed.error !== null || parsed.filePath === null || parsed.outDir === null) {
    console.error(parsed.error ?? "Usage: kodo build <file.kd> --target js|py --out <dir>");
    return 1;
  }

  let safeOut: string;
  let stem: string;
  try {
    safeOut = resolveSafeOutDir(parsed.outDir, process.cwd());
    stem = safeStem(parsed.filePath);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }

  const loaded = readSourceFile(parsed.filePath);
  if (loaded === null) return 1;

  const checked = checkSource(loaded.source, parsed.filePath);
  if (checked.diagnostics.length > 0) {
    console.error(formatDiagnosticsPretty(checked.diagnostics, { [parsed.filePath]: loaded.source }));
    return 1;
  }

  fs.mkdirSync(safeOut, { recursive: true });
  const ext = parsed.target === "js" ? ".ts" : ".py";
  const outPath = path.join(safeOut, `${stem}${ext}`);
  const code =
    parsed.target === "js"
      ? emitTs(checked.program, checked.info)
      : emitPy(checked.program, checked.info);
  fs.writeFileSync(outPath, code, "utf8");
  console.log(`Built ${outPath}`);
  return 0;
}

function cmdFmt(args: readonly string[]): number {
  let filePath: string | null = null;
  let checkOnly = false;

  for (const a of args) {
    if (a === "--check") {
      checkOnly = true;
    } else if (!a.startsWith("-")) {
      filePath = a;
    } else {
      console.error(`Unknown flag for 'fmt': ${a}`);
      return 1;
    }
  }

  if (filePath === null) {
    console.error("Usage: kodo fmt <file.kd> [--check]");
    return 1;
  }

  const loaded = readSourceFile(filePath);
  if (loaded === null) return 1;

  const res = formatSource(loaded.source, filePath);
  if (res.diagnostics.length > 0) {
    console.error(formatDiagnosticsPretty(res.diagnostics, { [filePath]: loaded.source }));
    return 1;
  }

  const normalizedInput = loaded.source.replace(/\r\n/g, "\n");
  if (checkOnly) {
    if (normalizedInput !== res.formatted) {
      console.error(`Needs formatting: ${filePath}`);
      return 1;
    }
    console.log(`Formatted OK: ${filePath}`);
    return 0;
  }

  if (normalizedInput !== res.formatted) {
    fs.writeFileSync(loaded.absPath, res.formatted, "utf8");
    console.log(`Formatted: ${filePath}`);
  } else {
    console.log(`Unchanged: ${filePath}`);
  }
  return 0;
}

export function runCli(argv: readonly string[]): number {
  const cmd = argv[0];
  if (cmd === undefined || cmd === "--help" || cmd === "-h") {
    printUsage();
    return 0;
  }
  if (cmd === "--version" || cmd === "-v") {
    console.log(`kodo ${VERSION}`);
    return 0;
  }
  const rest = argv.slice(1);
  switch (cmd) {
    case "check":
      return cmdCheck(rest);
    case "run":
      return cmdRun(rest);
    case "build":
      return cmdBuild(rest);
    case "fmt":
      return cmdFmt(rest);
    case "lsp":
      startStdioLspServer();
      return 0;
    default:
      console.error(`Unknown command '${cmd}'. Run 'kodo --help'.`);
      return 1;
  }
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isMain) {
  process.exitCode = runCli(process.argv.slice(2));
}
