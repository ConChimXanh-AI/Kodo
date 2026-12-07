# Kodo (`v0.1.0`)

[![CI](https://github.com/ConChimXanh-AI/Kodo/actions/workflows/ci.yml/badge.svg)](https://github.com/ConChimXanh-AI/Kodo/actions/workflows/ci.yml)
[![Live Playground](https://img.shields.io/badge/Playground-Try%20Online-2563eb)](https://conchimxanh-ai.github.io/Kodo/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

**A token-lean, strictly typed, zero-null programming language built for AI agents — compiling cleanly to both TypeScript/JS and Python with 100% behavioral parity.**

**[Try Live Web Playground](https://conchimxanh-ai.github.io/Kodo/)** · [Tiếng Việt (README.vi.md)](./README.vi.md) · [Language Spec](./docs/SPEC.md) · [Formal Grammar](./docs/GRAMMAR.ebnf) · [Benchmark Results](./benchmarks/RESULTS.md) · [VS Code Extension](./editors/vscode/README.md) · [AI Skill](./ai-skill/SKILL.md) · [Contributing](./CONTRIBUTING.md)

---

## Why Kodo?

LLMs routinely burn tokens on boilerplate and slip on hidden runtime traps (`null`/`undefined`, silent `Int/Float` division bugs, ignored errors, indentation drift). Kodo fixes this at the language boundary:

1. **Zero `null` / `undefined` & Mandatory Error Handling:** Absent values use `Option[T]`; failable calls return `Result[T, E]` and cannot be silently dropped (`E3035`).
2. **Brace-Delimited, Semicolon-Free Syntax:** Keeps `{ ... }` blocks so LLM diffs never break indentation, while dropping `;`, condition `()`, and `async/await` coloring (`!io`).
3. **100% Cross-Target Parity (`Node` & `Python`):** Floor division (`div`, `%`), float formatting (`1.0`), and immutable collections behave identically byte-for-byte on Node 24+ and Python 3.10+.
4. **AI-Readable JSON Diagnostics (`kodo check --json`):** Fixed schema with `code`, `span`, `expected`, `found`, and `hint` so agents repair mistakes in one pass.

---

## 10-Line Comparison

Same JSON user validation logic in Kodo vs TypeScript vs Python:

```kodo
struct User { name: Str, age: Int }

fn validate_user(raw: Str) -> Result[User, Str] {
  let doc = Json.parse(raw)?
  let name = Str.trim(Json.get_str(doc, "name")?)
  let age = Json.get_int(doc, "age")?
  if Str.len(name) == 0 { ret Err("empty name") }
  if age < 0 or age > 150 { ret Err("bad age") }
  Ok(User(name: name, age: age))
}
```

- **TypeScript equivalent:** Requires `Result<T, E>` boilerplate, repeated `if (!res.ok) return res;` propagation checks, and `typeof` / `Number.isInteger` guards ([full comparison](./examples/02_json_validate/main.ts)).
- **Python equivalent:** Shorter on small scripts, but lacks static exhaustiveness and allows silent `None`/type mismatches without external tooling ([full comparison](./examples/02_json_validate/main.py)).

---

## Measured Benchmark Results (15 Tasks + 12 Defect Traps)

All measurements below were produced by running [`node benchmarks/run_bench.js`](./benchmarks/run_bench.js) on Node `v24.19.0`, Python `3.13.17`, and `gpt-tokenizer@4.1.2` ([raw JSON](./benchmarks/raw_results.json) · [full report](./benchmarks/RESULTS.md)):

| Metric | Kodo (`.kd`) | TypeScript (`.ts`) | Kodo vs TS | Python (`.py`) | Kodo vs Py |
|---|---:|---:|---:|---:|---:|
| Total UTF-8 Chars (15 tasks) | `10315` | `13501` | `-23.6%` | `12843` | `-19.7%` |
| Total Tokens (`cl100k_base`) | `3520` | `4253` | `-17.2%` | `3688` | `-4.6%` |
| Total Tokens (`o200k_base`) | `3513` | `4254` | `-17.4%` | `3664` | `-4.1%` |
| Compile-Time Bug Catch (12 cases) | **`12/12`** | `2/12` (default) / `5/12` (`--strict`) | — | `0/12` (`py_compile`) | — |
| 4-Way Output Parity | **`15/15 PASS`** | `15/15` | — | `15/15` | — |

**Honest Trade-Offs:** On small loop-heavy scripts (`B01`, `B04`, `B06`, `B13`), idiomatic Python uses fewer tokens than Kodo because Python omits `{ ... }` braces and explicit `Result`/`Option` types. Kodo shines on structured pipelines, ADTs, state machines, and compile-time safety.

---

## Browser Web Playground (`playground/`)

**[Open Live Web Playground](https://conchimxanh-ai.github.io/Kodo/)** — runs 100% client-side in your browser (zero backend, sandboxed Web Worker execution, dark/light theme, mobile-ready `390px` layout, compiled bundle in [`playground/`](./playground/index.html)).

Run locally:

```bash
npm install
npm run build
npm run build:playground
node scripts/serve_playground.js 4173
```

Then open `http://127.0.0.1:4173/` in your browser. You can deploy the `playground/` folder directly to **GitHub Pages** or **Cloudflare Pages** as static assets.

---

## CLI Quickstart

Requires **Node.js >= 22** (with native TypeScript execution for `--target js`) and **Python >= 3.10** (for `--target py`).

```bash
npm install
npm run build

# Type-check & emit machine-readable JSON diagnostics
node dist/cli/main.js check examples/02_json_validate/main.kd --json

# Compile and execute immediately on Node.js or Python
node dist/cli/main.js run examples/03_sales_report/main.kd --target js
node dist/cli/main.js run examples/03_sales_report/main.kd --target py

# Emit target source files into a safe directory
node dist/cli/main.js build examples/04_order_state_machine/main.kd --target py --out ./build_py

# Canonical zero-config formatting
node dist/cli/main.js fmt examples/01_fibonacci/main.kd --check
```

---

## Project Layout & Test Suite

- `src/diagnostics/` — Structured diagnostic schema & terminal/JSON formatters
- `src/lexer/` — Semicolon-free newline suppression & interpolated string lexer
- `src/parser/` — LL(2) recursive-descent parser with panic-mode recovery
- `src/typecheck/` — Strict type checker, exhaustiveness (`E3030`), and `!io` effect isolation (`E3040`)
- `src/emit_ts/` & `src/emit_py/` — Parity-verified TypeScript/JS and Python 3.10+ transpilers
- `src/stdlib/` — Immutable core stdlib (`Str`, `List`, `Map`, `Math`, `Result`, `Option`, `Json`, `Time`) with JS/Python parity
- `src/lsp/` — Built-in Language Server (JSON-RPC 2.0 stdio: diagnostics, hover, completion, definition, rename, formatting)
- `src/cli/` — `check`, `run`, `build`, canonical `fmt`, and `lsp` CLI
- `editors/vscode/` — Official VS Code extension wired to `kodo` LSP (`.vsix` packaged)
- `ai-skill/SKILL.md` — Token-lean AI agent coding skill with verified runnable patterns

Run all checks and tests:

```bash
npm run check
npm run build
npm run build:playground
npm test
```

## License

Released under the [MIT License](./LICENSE).
