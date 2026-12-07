"use strict";

const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

/**
 * Resolves the CLI executable and base arguments without invoking a shell.
 * @param {object} [options]
 * @param {string} [options.workspaceRoot]
 * @param {string} [options.configuredCliPath]
 * @param {string} [options.configuredNodePath]
 * @returns {{ command: string, baseArgs: string[], source: "configured" | "workspace" | "path" }}
 */
function resolveCliInvocation(options = {}) {
  const workspaceRoot = typeof options.workspaceRoot === "string" ? options.workspaceRoot.trim() : "";
  const configuredCli = typeof options.configuredCliPath === "string" ? options.configuredCliPath.trim() : "";
  const nodeExe =
    typeof options.configuredNodePath === "string" && options.configuredNodePath.trim().length > 0
      ? options.configuredNodePath.trim()
      : "node";

  if (configuredCli.length > 0) {
    if (/\.(?:js|mjs|cjs)$/i.test(configuredCli)) {
      return {
        command: nodeExe,
        baseArgs: [configuredCli],
        source: "configured",
      };
    }
    return {
      command: configuredCli,
      baseArgs: [],
      source: "configured",
    };
  }

  if (workspaceRoot.length > 0) {
    const localCli = path.join(workspaceRoot, "dist", "cli", "main.js");
    if (fs.existsSync(localCli)) {
      return {
        command: nodeExe,
        baseArgs: [localCli],
        source: "workspace",
      };
    }
  }

  return {
    command: "kodo",
    baseArgs: [],
    source: "path",
  };
}

/**
 * Parses `kodo check --json` output into normalized 0-based diagnostics.
 * @param {string} stdoutText
 * @returns {{ ok: boolean, diagnostics: Array<object> } | null}
 */
function parseDiagnosticsJson(stdoutText) {
  if (typeof stdoutText !== "string") return null;
  const trimmed = stdoutText.trim();
  if (trimmed.length === 0) return null;

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.diagnostics)) {
    return null;
  }

  const mapped = parsed.diagnostics.map((diag) => {
    const rawSpan = diag && typeof diag.span === "object" && diag.span !== null ? diag.span : {};
    const startLine = Math.max(0, Number(rawSpan.line || 1) - 1);
    const startCol = Math.max(0, Number(rawSpan.col || 1) - 1);
    const endLine = Math.max(startLine, Number(rawSpan.endLine || rawSpan.line || 1) - 1);
    const rawEndCol = Number(rawSpan.endCol || rawSpan.col || 1) - 1;
    const endCol = endLine === startLine ? Math.max(startCol + 1, rawEndCol) : Math.max(0, rawEndCol);

    const severity = diag && diag.severity === "warning" ? "warning" : "error";
    const code = diag && diag.code ? String(diag.code) : "KODO";
    const message = diag && diag.message ? String(diag.message) : "Unknown Kodo diagnostic";
    const hint = diag && typeof diag.hint === "string" ? diag.hint.trim() : "";
    const expected = diag && diag.expected !== undefined ? diag.expected : null;
    const found = diag && diag.found !== undefined ? diag.found : null;

    const details = [message];
    if (hint.length > 0) {
      details.push(`Hint: ${hint}`);
    }
    if (expected !== null && found !== null) {
      details.push(`Expected: ${expected}, found: ${found}`);
    }

    return {
      code,
      severity,
      startLine,
      startCol,
      endLine,
      endCol,
      message,
      hint,
      expected,
      found,
      displayMessage: details.join("\n"),
    };
  });

  return {
    ok: Boolean(parsed.ok),
    diagnostics: mapped,
  };
}

function validateSafeFilePath(filePath) {
  if (typeof filePath !== "string" || filePath.trim().length === 0) {
    return "File path must be a non-empty string.";
  }
  if (filePath.includes("\0")) {
    return "File path must not contain NUL bytes.";
  }
  return null;
}

/**
 * Runs `kodo check <file> --json` safely via execFile (shell: false).
 * @param {string} filePath
 * @param {object} [options]
 * @returns {Promise<{ ok: boolean, diagnostics: Array<object>, error: string | null, exitCode: number }>}
 */
function runKodoCheck(filePath, options = {}) {
  const pathError = validateSafeFilePath(filePath);
  if (pathError !== null) {
    return Promise.resolve({
      ok: false,
      diagnostics: [],
      error: pathError,
      exitCode: 1,
    });
  }

  const absFilePath = path.resolve(filePath);
  const invocation = resolveCliInvocation(options);
  const args = [...invocation.baseArgs, "check", absFilePath, "--json"];
  const timeout = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 8000;
  const cwd =
    typeof options.workspaceRoot === "string" && options.workspaceRoot.trim().length > 0
      ? options.workspaceRoot
      : path.dirname(absFilePath);

  return new Promise((resolve) => {
    execFile(
      invocation.command,
      args,
      {
        cwd,
        shell: false,
        windowsHide: true,
        timeout,
        maxBuffer: 4 * 1024 * 1024,
      },
      (err, stdout, stderr) => {
        const parsed = parseDiagnosticsJson(stdout);
        const exitCode =
          err && typeof err.code === "number"
            ? err.code
            : err
              ? 1
              : 0;

        if (parsed !== null) {
          resolve({
            ok: parsed.ok,
            diagnostics: parsed.diagnostics,
            error: null,
            exitCode,
          });
          return;
        }

        const reason =
          (stderr && stderr.trim().length > 0 ? stderr.trim() : null) ||
          (err && err.message ? err.message : "Failed to parse Kodo CLI output.");

        resolve({
          ok: false,
          diagnostics: [],
          error: reason,
          exitCode,
        });
      },
    );
  });
}

/**
 * Runs `kodo fmt <file>` safely via execFile (shell: false).
 * @param {string} filePath
 * @param {object} [options]
 * @returns {Promise<{ ok: boolean, stdout: string, error: string | null, exitCode: number }>}
 */
function runKodoFormat(filePath, options = {}) {
  const pathError = validateSafeFilePath(filePath);
  if (pathError !== null) {
    return Promise.resolve({
      ok: false,
      stdout: "",
      error: pathError,
      exitCode: 1,
    });
  }

  const absFilePath = path.resolve(filePath);
  const invocation = resolveCliInvocation(options);
  const args = [...invocation.baseArgs, "fmt", absFilePath];
  const timeout = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 8000;
  const cwd =
    typeof options.workspaceRoot === "string" && options.workspaceRoot.trim().length > 0
      ? options.workspaceRoot
      : path.dirname(absFilePath);

  return new Promise((resolve) => {
    execFile(
      invocation.command,
      args,
      {
        cwd,
        shell: false,
        windowsHide: true,
        timeout,
        maxBuffer: 4 * 1024 * 1024,
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({
            ok: true,
            stdout: stdout || "",
            error: null,
            exitCode: 0,
          });
          return;
        }

        resolve({
          ok: false,
          stdout: stdout || "",
          error: (stderr && stderr.trim()) || err.message || "Kodo format failed.",
          exitCode: typeof err.code === "number" ? err.code : 1,
        });
      },
    );
  });
}

module.exports = {
  resolveCliInvocation,
  parseDiagnosticsJson,
  runKodoCheck,
  runKodoFormat,
};
