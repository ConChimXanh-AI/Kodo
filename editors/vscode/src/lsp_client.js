"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const HEADER_DELIM = Buffer.from("\r\n\r\n", "ascii");
const MAX_FRAME_BYTES = 16 * 1024 * 1024;

/**
 * Resolves the Kodo LSP server invocation safely (shell: false).
 * @param {object} [options]
 * @param {string} [options.workspaceRoot]
 * @param {string} [options.extensionRoot]
 * @param {string} [options.configuredLspPath]
 * @param {string} [options.configuredCliPath]
 * @param {string} [options.configuredNodePath]
 * @returns {{ command: string, args: string[], source: string }}
 */
function resolveLspServerInvocation(options = {}) {
  const workspaceRoot = typeof options.workspaceRoot === "string" ? options.workspaceRoot.trim() : "";
  const extensionRoot = typeof options.extensionRoot === "string" ? options.extensionRoot.trim() : "";
  const configuredLsp = typeof options.configuredLspPath === "string" ? options.configuredLspPath.trim() : "";
  const configuredCli = typeof options.configuredCliPath === "string" ? options.configuredCliPath.trim() : "";
  const nodeExe =
    typeof options.configuredNodePath === "string" && options.configuredNodePath.trim().length > 0
      ? options.configuredNodePath.trim()
      : "node";

  if (configuredLsp.length > 0) {
    if (/\.(?:js|mjs|cjs)$/i.test(configuredLsp)) {
      return { command: nodeExe, args: [configuredLsp], source: "configuredLsp" };
    }
    return { command: configuredLsp, args: [], source: "configuredLsp" };
  }

  if (workspaceRoot.length > 0) {
    const wsServer = path.join(workspaceRoot, "dist", "lsp", "server.js");
    if (fs.existsSync(wsServer)) {
      return { command: nodeExe, args: [wsServer], source: "workspaceLsp" };
    }
  }

  if (extensionRoot.length > 0) {
    const repoServer = path.resolve(extensionRoot, "..", "..", "dist", "lsp", "server.js");
    if (fs.existsSync(repoServer)) {
      return { command: nodeExe, args: [repoServer], source: "repoLsp" };
    }
  }

  if (configuredCli.length > 0) {
    if (/\.(?:js|mjs|cjs)$/i.test(configuredCli)) {
      return { command: nodeExe, args: [configuredCli, "lsp"], source: "configuredCliLsp" };
    }
    return { command: configuredCli, args: ["lsp"], source: "configuredCliLsp" };
  }

  return { command: "kodo", args: ["lsp"], source: "pathLsp" };
}

function encodeFrame(payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii");
  return Buffer.concat([header, body]);
}

class KodoLspClient {
  /**
   * @param {object} options
   * @param {string} [options.workspaceRoot]
   * @param {string} [options.extensionRoot]
   * @param {string} [options.configuredLspPath]
   * @param {string} [options.configuredCliPath]
   * @param {string} [options.configuredNodePath]
   * @param {(method: string, params: any) => void} [options.onNotification]
   * @param {(line: string) => void} [options.onLog]
   */
  constructor(options = {}) {
    this.options = options;
    this.proc = null;
    this.buffer = Buffer.alloc(0);
    this.nextId = 1;
    this.pending = new Map();
    this.started = false;
    this.stopping = false;
  }

  isRunning() {
    return this.started && this.proc !== null && !this.stopping;
  }

  async start(rootUri = null) {
    if (this.isRunning()) return true;

    const invocation = resolveLspServerInvocation(this.options);
    const cwd =
      typeof this.options.workspaceRoot === "string" && this.options.workspaceRoot.trim().length > 0
        ? this.options.workspaceRoot
        : process.cwd();

    try {
      this.proc = spawn(invocation.command, invocation.args, {
        cwd,
        stdio: ["pipe", "pipe", "pipe"],
        shell: false,
        windowsHide: true,
      });
    } catch (err) {
      this._log(`Failed to spawn LSP server: ${err && err.message ? err.message : String(err)}`);
      this.proc = null;
      return false;
    }

    let spawnFailed = false;
    this.proc.on("error", (err) => {
      spawnFailed = true;
      this._log(`LSP process error: ${err.message}`);
      this._rejectAllPending(err);
      this.started = false;
    });

    this.proc.on("exit", (code) => {
      this._log(`LSP process exited with code ${code}`);
      this._rejectAllPending(new Error(`LSP server exited (${code})`));
      this.started = false;
      this.proc = null;
    });

    this.proc.stdout.on("data", (chunk) => {
      this._onStdoutData(chunk);
    });

    this.proc.stderr.on("data", (chunk) => {
      this._log(chunk.toString("utf8").trim());
    });

    try {
      await this.request("initialize", {
        processId: process.pid,
        rootUri,
        capabilities: {},
      });
      if (spawnFailed) return false;
      this.notify("initialized", {});
      this.started = true;
      return true;
    } catch (err) {
      this._log(`LSP initialize failed: ${err && err.message ? err.message : String(err)}`);
      await this.stop();
      return false;
    }
  }

  notify(method, params) {
    if (!this.proc || !this.proc.stdin || this.proc.stdin.destroyed) return;
    this.proc.stdin.write(
      encodeFrame({
        jsonrpc: "2.0",
        method,
        params,
      }),
    );
  }

  request(method, params, timeoutMs = 8000) {
    if (!this.proc || !this.proc.stdin || this.proc.stdin.destroyed) {
      return Promise.reject(new Error("LSP process is not running"));
    }

    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`LSP request '${method}' timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(
        encodeFrame({
          jsonrpc: "2.0",
          id,
          method,
          params,
        }),
      );
    });
  }

  async stop() {
    if (!this.proc) return;
    this.stopping = true;
    const activeProc = this.proc;
    try {
      await this.request("shutdown", null, 1500);
      this.notify("exit", null);
    } catch {
      // Ignore shutdown errors when stopping
    }
    this._rejectAllPending(new Error("LSP client stopped"));
    if (activeProc.stdin && !activeProc.stdin.destroyed) {
      activeProc.stdin.end();
    }
    setTimeout(() => {
      if (!activeProc.killed) {
        try {
          activeProc.kill();
        } catch {
          // Process already terminated
        }
      }
    }, 300).unref();
    this.proc = null;
    this.started = false;
    this.stopping = false;
  }

  _onStdoutData(chunk) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
    this.buffer = this.buffer.length === 0 ? buf : Buffer.concat([this.buffer, buf]);

    while (true) {
      const delim = this.buffer.indexOf(HEADER_DELIM);
      if (delim < 0) return;

      const header = this.buffer.subarray(0, delim).toString("ascii");
      const m = header.match(/Content-Length:\s*(\d+)/i);
      if (!m) {
        this.buffer = this.buffer.subarray(delim + 4);
        continue;
      }

      const len = Number(m[1]);
      if (!Number.isFinite(len) || len < 0 || len > MAX_FRAME_BYTES) {
        this.buffer = Buffer.alloc(0);
        return;
      }

      const bodyStart = delim + 4;
      const bodyEnd = bodyStart + len;
      if (this.buffer.length < bodyEnd) return;

      const rawJson = this.buffer.subarray(bodyStart, bodyEnd).toString("utf8");
      this.buffer = this.buffer.subarray(bodyEnd);

      let msg;
      try {
        msg = JSON.parse(rawJson);
      } catch {
        continue;
      }

      if (msg && msg.id !== undefined && msg.id !== null && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          const err = new Error(msg.error.message || "LSP error");
          err.code = msg.error.code;
          entry.reject(err);
        } else {
          entry.resolve(msg.result);
        }
      } else if (msg && typeof msg.method === "string") {
        if (typeof this.options.onNotification === "function") {
          this.options.onNotification(msg.method, msg.params);
        }
      }
    }
  }

  _rejectAllPending(err) {
    for (const [, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this.pending.clear();
  }

  _log(line) {
    if (line && typeof this.options.onLog === "function") {
      this.options.onLog(line);
    }
  }
}

module.exports = {
  resolveLspServerInvocation,
  KodoLspClient,
};
