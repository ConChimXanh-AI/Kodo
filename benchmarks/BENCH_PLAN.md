# Kodo v0.1 — Benchmark Plan (`BENCH_PLAN.md`)

> Objective, reproducible evaluation protocol comparing **Kodo (`.kd`)**, **TypeScript (`.ts`)**, and **Python (`.py`)**.  
> **Honesty Rule:** Zero fabricated or estimated numbers. All figures reported in `benchmarks/RESULTS.md` and `README.md` must come from running `node benchmarks/run_bench.js` and persisting raw measurements to `benchmarks/raw_results.json`.

---

## 1. Benchmark Suite (15 Standard Tasks)

Each task (`B01`..`B15`) lives in `benchmarks/cases/<id>/` with 3 equivalent implementations (`main.kd`, `main.ts`, `main.py`) plus deterministic test inputs and expected `stdout`.

| ID | Category | Task Title | Key Language Features Tested |
|---|---|---|---|
| `B01` | Algorithms & Numeric Parity | Fibonacci & Memoized Sum | `fn`, `Map`, recursion/loop, `Int` 53-bit parity |
| `B02` | Algorithms & Numeric Parity | Sieve of Eratosthenes (`N = 1000`) | `List`, `mut`, `while`, `for .. in`, `div` |
| `B03` | Algorithms & Numeric Parity | Integer Money Split & Remainder | Floor `div` and `%` parity across positive/negative values |
| `B04` | Data Pipeline & Pipe | Sales Group-By & Top-K Report | `struct`, `\|>`, `List.filter`, `List.fold`, `Map.entries`, `List.sort_by` |
| `B05` | Data Pipeline & Pipe | Server Log Parser & Error Rate | `Str.split`, `Int.parse`, `Result`, `Float` formatting |
| `B06` | Data Pipeline & Pipe | CSV Cleaner & Case-Insensitive Dedup | `Str.trim`, `Str.to_lower`, `Map`, `List.map` |
| `B07` | Schema & Null-Safety | JSON User Payload Validator | `Json.parse`, `Option[Str]`, `Result`, `?`, `ret` |
| `B08` | Schema & Null-Safety | Layered Config Merge | `Map`, `Option`, `match`, `with (...)` immutable update |
| `B09` | Schema & Null-Safety | Shopping Cart Pricing & Discounts | `enum` discount rules, `match` guards, `Float` arithmetic |
| `B10` | ADT & State Machine | Order Lifecycle State Machine | `enum` payloads, exhaustive `match`, `?`, `Result` |
| `B11` | ADT & State Machine | Mini Arithmetic AST Evaluator | Recursive `enum` / `struct`, `match`, division-by-zero `Err` |
| `B12` | ADT & State Machine | RBAC Policy Decision Engine | `enum Role/Action`, `struct Context`, boolean `and`/`or`/`not` |
| `B13` | Text/Unicode & `!io` | Vietnamese UTF-8 Word Frequency | Unicode strings, `Str.split`, `Map`, deterministic sort |
| `B14` | Text/Unicode & `!io` | Sliding-Window Rate Limiter | Pure state simulation, `List` pruning, `Result` quota check |
| `B15` | Text/Unicode & `!io` | API Client Retry & Circuit Breaker | `!io` effect propagation, mock transport, retry loop, `Time.sleep_ms` |

---

## 2. Measurement Metrics & Reproducible Protocol

### Metric 1 — Token & Character Efficiency
- **Input normalization:** Strip comments (`//`, `/* */`, `#`), format each file with canonical formatter (`kodo fmt`, Prettier for TS, Ruff/Black rules for Python), normalize line endings to `\n`.
- **Measurement:**
  - Exact UTF-8 character count and byte count.
  - Exact LLM BPE token count using a pinned tokenizer package recorded in `benchmarks/RESULTS.md` (e.g., `gpt-tokenizer` `o200k_base` and `cl100k_base`).
  - Report per-task and total/median reduction `%` vs TypeScript and vs Python.

### Metric 2 — Compile-Time Defect Catch Rate (12 Negative Cases)
Run 12 intentional defect snippets across `kodo check`, `tsc --noEmit` (default vs `--strict`), and Python (`py_compile` + `mypy --strict` if installed):
1. Unhandled `Result` / failable return ignored (`E3035`).
2. Possible missing value dereferenced without handling (`Option` / `null` / `None`).
3. Non-exhaustive `enum` / `match` missing a branch (`E3030`).
4. Implicit `Int` + `Float` mix (`E3010`).
5. Ambiguous `Int / Int` division (`E3012`).
6. Reassigning immutable `let` binding (`E3021`).
7. Pure function calling `!io` function (`E3040`).
8. Homogeneous list element type mismatch (`[1, "a"]`).
9. Capturing `mut` variable inside lambda (`E3025`).
10. Undefined struct field or wrong constructor arg type.
11. Incompatible `?` propagation return type (`E3036`).
12. Out-of-bounds bare list indexing attempt (`xs[0]`).

Record caught vs missed (`caught / 12`) per tool.

### Metric 3 — AI First-Pass & 1-Turn Self-Heal Rate
- **Protocol (Milestone 4):** Feed identical task specifications (`B01`..`B15`) + compact language cheatsheet (`<= 1,500` tokens) to a fixed LLM evaluator under deterministic temperature (`0`).
- **Turn 1 (Zero-shot):** Compile & run output against parity test suite. Record `first_pass_rate` (`X / 15`).
- **Turn 2 (Self-heal):** For failed cases only, feed back raw `kodo check --json` output (for Kodo) or `tsc` / `python` stderr (for TS/Py). Record `healed_in_1_turn_rate`.

### Metric 4 — Cross-Target Parity & Execution Overhead
- For every `B01`..`B15`:
  - Compile `.kd -> .ts` and `.kd -> .py`.
  - Run generated JS/TS on Node and generated `.py` on Python with identical UTF-8 `\n` stdout normalization check (`parity_ok: true/false`).
  - Measure compile time (`ms`) and median runtime across 5 warm runs (`ms`).

---

## 3. Output Schema (`benchmarks/raw_results.json`)

```json
{
  "generatedAt": "ISO-8601",
  "environment": {
    "node": "v24.x.x",
    "python": "3.13.x",
    "tokenizer": "gpt-tokenizer@x.y.z (cl100k_base)"
  },
  "tasks": [
    {
      "id": "B01",
      "kodo": { "chars": 0, "tokens_cl100k": 0, "compile_ms": 0, "run_node_ms": 0, "run_py_ms": 0, "parity_ok": true },
      "ts":   { "chars": 0, "tokens_cl100k": 0, "run_ms": 0 },
      "py":   { "chars": 0, "tokens_cl100k": 0, "run_ms": 0 }
    }
  ],
  "negativeCatch": {
    "total": 12,
    "kodo": 0,
    "tsc_default": 0,
    "tsc_strict": 0,
    "python_py_compile": 0
  }
}
```
