import { formatSource } from "./compiler/cli/fmt.js";
import {
  formatDiagnosticsJson,
  formatDiagnosticsPretty,
} from "./compiler/diagnostics/diagnostic.js";
import { emitPy } from "./compiler/emit_py/emitter.js";
import { emitJs, emitTs } from "./compiler/emit_ts/emitter.js";
import { checkSource } from "./compiler/typecheck/checker.js";
import { PLAYGROUND_EXAMPLES } from "./examples.js";

const STORAGE_CODE_KEY = "kodo_playground_code_v1";
const STORAGE_THEME_KEY = "kodo_playground_theme_v1";
const MAX_HASH_CODE_CHARS = 32768;
const WORKER_TIMEOUT_MS = 3000;

const el = {
  root: document.documentElement,
  workspace: document.getElementById("workspace"),
  exampleSelect: document.getElementById("exampleSelect"),
  codeEditor: document.getElementById("codeEditor"),
  compiledView: document.getElementById("compiledView"),
  resultView: document.getElementById("resultView"),
  statusBadge: document.getElementById("statusBadge"),
  statusMeta: document.getElementById("statusMeta"),
  btnFormat: document.getElementById("btnFormat"),
  btnCopySource: document.getElementById("btnCopySource"),
  btnShare: document.getElementById("btnShare"),
  btnTheme: document.getElementById("btnTheme"),
  btnRun: document.getElementById("btnRun"),
  btnCopyCompiled: document.getElementById("btnCopyCompiled"),
  btnClearOut: document.getElementById("btnClearOut"),
  btnMobileRun: document.getElementById("btnMobileRun"),
  btnMobileFmt: document.getElementById("btnMobileFmt"),
  btnMobileShare: document.getElementById("btnMobileShare"),
};

const state = {
  targetTab: "ts",
  resultTab: "stdout",
  lastCompiled: { ts: "", js: "", py: "" },
  lastDiagnostics: [],
  lastStdout: "",
  lastRunError: "",
  hasErrors: false,
  activeWorker: null,
  debounceTimer: null,
};

function encodeBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(b64url) {
  const pad = b64url.length % 4 === 0 ? "" : "=".repeat(4 - (b64url.length % 4));
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function loadInitialCode() {
  const hash = window.location.hash;
  if (hash.startsWith("#code=")) {
    try {
      const decoded = decodeBase64Url(hash.slice(6));
      if (decoded.length > 0 && decoded.length <= MAX_HASH_CODE_CHARS) {
        return decoded;
      }
    } catch {
      // Ignore malformed share hash
    }
  }
  try {
    const saved = localStorage.getItem(STORAGE_CODE_KEY);
    if (saved !== null && saved.trim().length > 0) {
      return saved;
    }
  } catch {
    // Storage unavailable
  }
  return PLAYGROUND_EXAMPLES[0]?.code ?? "";
}

function populateExamples() {
  const sel = el.exampleSelect;
  while (sel.firstChild) {
    sel.removeChild(sel.firstChild);
  }
  for (const ex of PLAYGROUND_EXAMPLES) {
    const opt = document.createElement("option");
    opt.value = ex.id;
    opt.textContent = ex.label;
    sel.appendChild(opt);
  }
  const customOpt = document.createElement("option");
  customOpt.value = "__custom__";
  customOpt.textContent = "Custom snippet";
  sel.appendChild(customOpt);
}

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  el.root.setAttribute("data-theme", next);
  el.btnTheme.textContent = next === "dark" ? "Light Mode" : "Dark Mode";
  try {
    localStorage.setItem(STORAGE_THEME_KEY, next);
  } catch {
    // Ignore storage errors
  }
}

function renderCompiledTab() {
  if (state.hasErrors) {
    el.compiledView.textContent =
      "// Fix the compiler diagnostics on the right panel to emit TypeScript, JavaScript, and Python.";
    return;
  }
  el.compiledView.textContent = state.lastCompiled[state.targetTab] ?? "";
}

function renderResultTab() {
  const source = el.codeEditor.value;
  el.resultView.classList.remove("is-error");

  if (state.resultTab === "json") {
    el.resultView.textContent = formatDiagnosticsJson(state.lastDiagnostics, true);
    if (state.hasErrors) el.resultView.classList.add("is-error");
    return;
  }

  if (state.resultTab === "pretty") {
    el.resultView.textContent = formatDiagnosticsPretty(state.lastDiagnostics, {
      "main.kd": source,
    });
    if (state.hasErrors) el.resultView.classList.add("is-error");
    return;
  }

  if (state.lastRunError.length > 0) {
    el.resultView.classList.add("is-error");
    el.resultView.textContent = state.lastRunError;
    return;
  }

  if (state.hasErrors) {
    el.resultView.classList.add("is-error");
    el.resultView.textContent = formatDiagnosticsPretty(state.lastDiagnostics, {
      "main.kd": source,
    });
    return;
  }

  el.resultView.textContent =
    state.lastStdout.length > 0 ? state.lastStdout : "(Click 'Run Code' to execute in browser)";
}

function compileCurrent() {
  const source = el.codeEditor.value;
  try {
    localStorage.setItem(STORAGE_CODE_KEY, source);
  } catch {
    // Ignore
  }

  const t0 = performance.now();
  const checked = checkSource(source, "main.kd");
  const compileMs = (performance.now() - t0).toFixed(1);

  state.lastDiagnostics = checked.diagnostics;
  state.hasErrors = checked.diagnostics.length > 0;

  if (!state.hasErrors) {
    state.lastCompiled = {
      ts: emitTs(checked.program, checked.info),
      js: emitJs(checked.program, checked.info),
      py: emitPy(checked.program, checked.info),
    };
    el.statusBadge.textContent = "0 Errors";
    el.statusBadge.className = "status-pill status-ok";
    if (state.resultTab === "pretty" && state.lastDiagnostics.length === 0) {
      // Keep user's selected tab
    }
  } else {
    state.lastCompiled = { ts: "", js: "", py: "" };
    el.statusBadge.textContent = `${checked.diagnostics.length} Error(s)`;
    el.statusBadge.className = "status-pill status-err";
  }

  el.statusMeta.textContent = `${checked.diagnostics.length} errors · ${compileMs} ms · ${[...source].length} chars`;
  renderCompiledTab();
  renderResultTab();
  return checked;
}

function stopActiveWorker() {
  if (state.activeWorker !== null) {
    state.activeWorker.terminate();
    state.activeWorker = null;
  }
}

function runInSandboxWorker() {
  stopActiveWorker();
  state.lastStdout = "";
  state.lastRunError = "";

  const checked = compileCurrent();
  if (checked.diagnostics.length > 0) {
    setResultTab("pretty");
    switchMobilePane("output");
    return;
  }

  setResultTab("stdout");
  switchMobilePane("output");
  el.resultView.textContent = "Running in sandboxed Web Worker…";

  const jsCode = state.lastCompiled.js;
  const workerScript = [
    "const __lines = [];",
    'globalThis.__kd_print = (s) => { __lines.push(String(s)); self.postMessage({ type: "line", line: String(s) }); };',
    "try {",
    jsCode,
    '  self.postMessage({ type: "done", lines: __lines });',
    "} catch (err) {",
    '  self.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });',
    "}",
  ].join("\n");

  const blob = new Blob([workerScript], { type: "text/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  const worker = new Worker(blobUrl, { type: "module" });
  state.activeWorker = worker;

  const lines = [];
  const timer = setTimeout(() => {
    if (state.activeWorker === worker) {
      worker.terminate();
      state.activeWorker = null;
      URL.revokeObjectURL(blobUrl);
      state.lastRunError = `Execution timed out after ${WORKER_TIMEOUT_MS}ms (infinite loop guard).`;
      renderResultTab();
    }
  }, WORKER_TIMEOUT_MS);

  worker.onmessage = (ev) => {
    const msg = ev.data;
    if (msg?.type === "line") {
      lines.push(msg.line);
      state.lastStdout = lines.join("\n");
      renderResultTab();
    } else if (msg?.type === "done") {
      clearTimeout(timer);
      URL.revokeObjectURL(blobUrl);
      if (state.activeWorker === worker) state.activeWorker = null;
      state.lastStdout = lines.length > 0 ? lines.join("\n") : "(Program exited with 0 output)";
      renderResultTab();
    } else if (msg?.type === "error") {
      clearTimeout(timer);
      URL.revokeObjectURL(blobUrl);
      if (state.activeWorker === worker) state.activeWorker = null;
      state.lastRunError = `Runtime Error: ${msg.message}`;
      renderResultTab();
    }
  };

  worker.onerror = (ev) => {
    clearTimeout(timer);
    URL.revokeObjectURL(blobUrl);
    if (state.activeWorker === worker) state.activeWorker = null;
    state.lastRunError = `Worker Error: ${ev.message}`;
    renderResultTab();
  };
}

function setTargetTab(tab) {
  state.targetTab = tab;
  document.querySelectorAll("[data-target-tab]").forEach((btn) => {
    const active = btn.getAttribute("data-target-tab") === tab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  renderCompiledTab();
}

function setResultTab(tab) {
  state.resultTab = tab;
  document.querySelectorAll("[data-result-tab]").forEach((btn) => {
    const active = btn.getAttribute("data-result-tab") === tab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  renderResultTab();
}

function switchMobilePane(pane) {
  el.workspace.setAttribute("data-active-pane", pane);
  document.querySelectorAll("[data-mobile-pane]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-mobile-pane") === pane);
  });
}

function handleFormat() {
  const res = formatSource(el.codeEditor.value, "main.kd");
  if (res.diagnostics.length > 0) {
    state.lastDiagnostics = res.diagnostics;
    state.hasErrors = true;
    setResultTab("pretty");
    switchMobilePane("output");
    return;
  }
  el.codeEditor.value = res.formatted;
  compileCurrent();
}

async function copyText(text, btn, defaultLabel) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
    btn.textContent = "Copied!";
    setTimeout(() => {
      btn.textContent = defaultLabel;
    }, 1200);
  } catch {
    btn.textContent = "Ready";
  }
}

function handleShare(triggerBtn, label) {
  const code = el.codeEditor.value;
  if (code.length > MAX_HASH_CODE_CHARS) {
    state.lastRunError = "Code exceeds 32 KB share URL limit.";
    renderResultTab();
    return;
  }
  const encoded = encodeBase64Url(code);
  window.location.hash = `code=${encoded}`;
  void copyText(window.location.href, triggerBtn, label);
}

function init() {
  populateExamples();

  try {
    const savedTheme = localStorage.getItem(STORAGE_THEME_KEY);
    if (savedTheme === "light" || savedTheme === "dark") {
      applyTheme(savedTheme);
    }
  } catch {
    // Ignore
  }

  const initial = loadInitialCode();
  el.codeEditor.value = initial;
  const matched = PLAYGROUND_EXAMPLES.find((ex) => ex.code === initial);
  el.exampleSelect.value = matched ? matched.id : "__custom__";

  el.exampleSelect.addEventListener("change", () => {
    const chosen = PLAYGROUND_EXAMPLES.find((ex) => ex.id === el.exampleSelect.value);
    if (chosen) {
      el.codeEditor.value = chosen.code;
      state.lastStdout = "";
      state.lastRunError = "";
      runInSandboxWorker();
    }
  });

  el.codeEditor.addEventListener("input", () => {
    el.exampleSelect.value = "__custom__";
    clearTimeout(state.debounceTimer);
    state.debounceTimer = setTimeout(() => {
      state.lastRunError = "";
      compileCurrent();
    }, 120);
  });

  el.codeEditor.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
      ev.preventDefault();
      runInSandboxWorker();
    }
  });

  el.btnRun.addEventListener("click", runInSandboxWorker);
  el.btnMobileRun.addEventListener("click", runInSandboxWorker);
  el.btnFormat.addEventListener("click", handleFormat);
  el.btnMobileFmt.addEventListener("click", handleFormat);
  el.btnCopySource.addEventListener("click", () =>
    void copyText(el.codeEditor.value, el.btnCopySource, "Copy .kd"),
  );
  el.btnCopyCompiled.addEventListener("click", () =>
    void copyText(el.compiledView.textContent ?? "", el.btnCopyCompiled, "Copy"),
  );
  el.btnShare.addEventListener("click", () => handleShare(el.btnShare, "Share Link"));
  el.btnMobileShare.addEventListener("click", () => handleShare(el.btnMobileShare, "Share"));
  el.btnTheme.addEventListener("click", () => {
    const cur = el.root.getAttribute("data-theme");
    applyTheme(cur === "dark" ? "light" : "dark");
  });
  el.btnClearOut.addEventListener("click", () => {
    state.lastStdout = "";
    state.lastRunError = "";
    renderResultTab();
  });

  document.querySelectorAll("[data-target-tab]").forEach((btn) => {
    btn.addEventListener("click", () => setTargetTab(btn.getAttribute("data-target-tab")));
  });
  document.querySelectorAll("[data-result-tab]").forEach((btn) => {
    btn.addEventListener("click", () => setResultTab(btn.getAttribute("data-result-tab")));
  });
  document.querySelectorAll("[data-mobile-pane]").forEach((btn) => {
    btn.addEventListener("click", () => switchMobilePane(btn.getAttribute("data-mobile-pane")));
  });

  runInSandboxWorker();
}

init();
