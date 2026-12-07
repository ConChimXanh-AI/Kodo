# Kodo v0.1 — Benchmark Results (`RESULTS.md`)

> **Generated automatically by `node benchmarks/run_bench.js`** — 100% measured data (zero estimates).
> - **Timestamp:** 2026-12-07T13:10:57.972Z
> - **Runtime:** Node v24.19.0 | Python 3.13.17 | win32 10.0.26300
> - **Tokenizer:** `gpt-tokenizer@4.1.2 (cl100k_base & o200k_base)`

---

## 1. Summary Totals (15 Tasks — 15/15 4-Way Parity PASS)

| Metric | Kodo (`.kd`) | TypeScript (`.ts`) | Kodo vs TS | Python (`.py`) | Kodo vs Py |
|---|---:|---:|---:|---:|---:|
| Total UTF-8 Chars | 10315 | 13501 | -23.6% | 12843 | -19.7% |
| Total Tokens (`cl100k_base`) | 3520 | 4253 | -17.2% | 3688 | -4.6% |
| Total Tokens (`o200k_base`) | 3513 | 4254 | -17.4% | 3664 | -4.1% |
| Compile-Time Bug Catch (12 cases) | **12/12** | 2/12 (default) / 5/12 (strict) | — | 0/12 (`py_compile`) | — |

---

## 2. Per-Task Measurements (Tokens, Chars, Compile & Process Median Runtime)

| Task | Kodo Chars | TS Chars | Py Chars | Kodo `cl100k` | TS `cl100k` | Py `cl100k` | Compile (ms) | Kodo->Node (ms) | Kodo->Py (ms) | Parity |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|:---:|
| `B01_fibonacci_memo` | 528 | 481 | 430 | 214 | 177 | 167 | 2.7 | 270.53 | 495.65 | PASS |
| `B02_prime_sieve` | 339 | 389 | 404 | 131 | 138 | 129 | 0.84 | 232.48 | 417.62 | PASS |
| `B03_money_split` | 297 | 371 | 334 | 99 | 110 | 106 | 0.92 | 364.3 | 492.74 | PASS |
| `B04_sales_groupby` | 813 | 840 | 818 | 281 | 264 | 247 | 1.95 | 252.16 | 452.34 | PASS |
| `B05_log_parser` | 684 | 902 | 700 | 219 | 294 | 204 | 1.04 | 234.63 | 467.6 | PASS |
| `B06_csv_dedup` | 429 | 443 | 426 | 150 | 127 | 126 | 0.5 | 234.08 | 426.95 | PASS |
| `B07_json_validator` | 825 | 1404 | 1285 | 266 | 409 | 336 | 1.9 | 279.76 | 539.35 | PASS |
| `B08_config_merge` | 833 | 985 | 987 | 275 | 276 | 266 | 1.61 | 238.31 | 504.61 | PASS |
| `B09_cart_pricing` | 819 | 1095 | 1159 | 295 | 361 | 348 | 1.43 | 323.04 | 492.57 | PASS |
| `B10_order_fsm` | 1174 | 1809 | 1963 | 378 | 570 | 468 | 3.29 | 343.22 | 444.6 | PASS |
| `B11_expr_eval` | 795 | 1491 | 1436 | 294 | 523 | 426 | 2.01 | 394.9 | 578.41 | PASS |
| `B12_rbac_policy` | 669 | 788 | 846 | 215 | 234 | 248 | 1.24 | 391.17 | 760.56 | PASS |
| `B13_vn_word_freq` | 709 | 660 | 629 | 234 | 193 | 192 | 1.34 | 377.25 | 973.96 | PASS |
| `B14_rate_limiter` | 664 | 825 | 728 | 213 | 254 | 209 | 1.03 | 303.49 | 649.85 | PASS |
| `B15_api_retry_breaker` | 737 | 1018 | 698 | 256 | 323 | 216 | 1.26 | 355.68 | 852.23 | PASS |

---

## 3. Compile-Time Defect Catch Matrix (12 Negative Cases)

| Case | Defect | Kodo `check` | `tsc` (default) | `tsc --strict` | Python `py_compile` |
|---|---|---|---|---|---|
| `N01_unhandled_result` | Silently dropping failable Result return value | E3035 | MISSED | MISSED | MISSED |
| `N02_null_deref` | Dereferencing optional/nullable value without check | E3010 | MISSED | CAUGHT | MISSED |
| `N03_non_exhaustive_match` | Non-exhaustive match missing an enum/union variant | E3030 | MISSED | CAUGHT | MISSED |
| `N04_int_float_mix` | Implicit Int + Float addition | E3010 | MISSED | MISSED | MISSED |
| `N05_int_div_ambiguity` | Ambiguous Int / Int division (float vs floor) | E3012 | MISSED | MISSED | MISSED |
| `N06_mutate_let` | Reassigning an immutable binding | E3021 | CAUGHT | CAUGHT | MISSED |
| `N07_pure_calls_io` | Pure function performing I/O side effect | E3040 | MISSED | MISSED | MISSED |
| `N08_heterogeneous_list` | Mixing Int and Str in inferred list literal | E3010 | MISSED | MISSED | MISSED |
| `N09_mut_capture_closure` | Lambda capturing outer mutable variable | E3025 | MISSED | MISSED | MISSED |
| `N10_wrong_field_access` | Accessing misspelled struct field | E3001 | CAUGHT | CAUGHT | MISSED |
| `N11_bad_try_return` | Propagating ? error into incompatible return type | E3036 | MISSED | MISSED | MISSED |
| `N12_bare_index_oob` | Unchecked out-of-bounds bare list indexing | E2001 | MISSED | CAUGHT | MISSED |

---

## 4. Honest Trade-Offs & Notes
- **Process startup vs runtime:** `run_node_ms` / `run_py_ms` above measure full OS process spawn + runtime startup for tiny inputs; pure algorithmic speed differences are dominated by Node/Python process startup (~30–100 ms per invocation).
- **Python vs Kodo token count:** On small algorithmic loops or dynamic scripts (`B01`–`B03`), Python can be close to or slightly shorter than Kodo because Python does not require `{ ... }` braces or `Result`/`Option` wrappers, whereas Kodo saves substantial tokens on typed ADTs, JSON validation, and pipe pipelines while catching more static defects.
- **TypeScript comparison:** Handwritten TypeScript files used idiomatic explicit types (`interface`, `readonly`, discriminated union `Result<T, E>`). Python `py_compile` only checks syntax/bytecode, not types (an external typechecker like `mypy --strict` was not run here).
