# Kodo v0.1 — Language Specification (`SPEC.md`)

> **Name:** `kodo` | **CLI:** `kodo` | **Extension:** `.kd` | **Targets (v0.1):** TypeScript/Node (ESM, Node 22+) & Python (3.10+) with 100% stdout/exit-code parity.

---

## 1. Design Philosophy (3 Pillars)

1. **Token-Lean, AI-Safe Syntax**
   - Drop noise: no `;` line terminators, no `()` around `if` / `while` / `for` / `match` conditions, `mut x = 1` instead of `let mut`, `pub` instead of `export`, single-line expression functions `fn f(x: Int) -> Int = x * x`.
   - Keep `{ ... }` blocks so LLMs never break indentation when generating or patching diffs.
   - Expression-oriented blocks: the last expression of a block is its value; `ret [expr]` performs early return.
2. **Strict Soundness & Mandatory Error Handling**
   - **Zero `null` / `undefined`:** Absent values use `Option[T]` (`Some(v)` / `None`); failures use `Result[T, E]` (`Ok(v)` / `Err(e)`).
   - **No dropped `Result`:** Ignoring a `Result[T, E]` value in an expression statement is a compile error (`E3035`). Bind it, `match` it, or propagate with `?`.
   - **No implicit numeric coercion:** `Int` and `Float` never mix silently. `List[T]` is homogeneous.
   - **Exhaustive `match`:** Every `enum`, `Option`, `Result`, and `Bool` match must cover all cases (`E3030`).
   - **Effect isolation (`!io`):** Pure `fn` cannot call `!io` functions (`E3040`). No `async`/`await` coloring in source; the compiler lowers `!io` to `async`/`await` in TS/JS and synchronous calls in Python.
3. **Machine-Readable Diagnostics (`kodo check --json`)**
   - Every lexer, parser, type, effect, and module error returns structured JSON with exact `span`, `expected`, `found`, human `hint`, and optional deterministic auto-`fix` patch so an AI agent fixes bugs in 1 pass.

---

## 2. Lexical Rules & Newline Handling

- **Encoding:** UTF-8 everywhere (string literals, comments, identifiers/strings).
- **Comments:** `// line comment` and `/* block comment */` (nestable).
- **Identifiers:**
  - `IDENT`: `[a-z_][a-zA-Z0-9_]*` (variables, functions, fields, parameters, module aliases).
  - `UPPER_IDENT`: `[A-Z][a-zA-Z0-9_]*` (types, structs, enums, variants, stdlib namespaces).
- **Reserved Keywords (25 + contextual `io`):**
  `let`, `mut`, `fn`, `struct`, `enum`, `type`, `pub`, `import`, `as`, `if`, `else`, `match`, `for`, `in`, `while`, `break`, `continue`, `ret`, `with`, `and`, `or`, `not`, `div`, `true`, `false`, `io` (contextual after `!`).
  Predefined constructors in scope: `Some`, `None`, `Ok`, `Err`.
- **Statement Termination (Semicolon-Free):**
  - `NEWLINE` ends a statement at top-level or inside `{ ... }`, except when suppressed:
    1. Inside `(...)` or `[...]`, all `NEWLINE` tokens are ignored.
    2. After a trailing continuation token (`=`, `=>`, `,`, `.`, `|>`, `->`, `:`, `+`, `-`, `*`, `/`, `div`, `%`, `==`, `!=`, `<`, `<=`, `>`, `>=`, `..`, `..=`, `and`, `or`, `not`), `NEWLINE` is ignored.
    3. Before a leading continuation token (`|>`, `.`, `else`), preceding `NEWLINE` is ignored.
  - Optional `;` is accepted as an explicit statement separator (useful for one-liners), though `kodo fmt` normalizes to newlines.
  - **No-newline restriction:** `ret` and its return value must start on the same line (if `NEWLINE` follows `ret`, `ret` returns `Unit`). Callee `f` and `(` must be on the same line (`f(x)`).

---

## 3. Types & Value Semantics

| Type | Description | Example / Notes |
|---|---|---|
| `Int` | 53-bit safe signed integer | `[-9007199254740991, 9007199254740991]` for exact JS/Py parity |
| `Float` | IEEE-754 64-bit float | Must contain `.` (`1.0`, `3.14`) |
| `Str` | Immutable UTF-8 string | `"hello {name}"` |
| `Bool` | Boolean | `true`, `false` |
| `Unit` | Empty return value | Literal `()`, returned implicitly by `Io.println` |
| `List[T]` | Homogeneous immutable-by-default list | `[1, 2, 3]`; safe lookup via `.get(i) -> Option[T]` |
| `Map[K, V]` | Ordered dictionary | `#{"a": 1, "b": 2}`, empty `#{}` (`K` in `Str \| Int \| Bool`) |
| `Option[T]` | Optional value | `Some(v)` or `None` |
| `Result[T, E]` | Failable outcome | `Ok(v)` or `Err(e)` |
| `fn(A, B) -> R [!io]` | Function type | Optional `!io` effect suffix |

### Numeric & String Parity Rules (JS ↔ Python)
1. `+`, `-`, `*`: operands must both be `Int` or both be `Float`.
2. `/`: **`Float / Float -> Float` only**. `Int / Int` is a compile error (`E3012`) with hint to use `div` (integer division) or `Float(a) / Float(b)`. Division by zero raises a runtime error in both targets.
3. `div` and `%`: **`Int` only**, using **floor division** so `a == (a div b) * b + (a % b)` holds for negative numbers (JS emits `kd_idiv`/`kd_imod` helpers to match Python `//` and `%`).
4. Explicit conversions:
   - `Int(x: Float) -> Int` (truncates toward zero, matches `Math.trunc` / `int(x)`).
   - `Float(x: Int) -> Float`.
   - `Str(x)` formats values deterministically: `Float` `1.0` formats as `"1.0"` in both JS and Python (`kd_fmt_float`).
   - `Int.parse(s: Str) -> Result[Int, Str]`, `Float.parse(s: Str) -> Result[Float, Str]`.
5. No bare indexing `xs[i]` or `m[k]`: use `xs.get(i) -> Option[T]` and `m.get(k) -> Option[V]` to prevent out-of-bounds/missing-key crashes.

---

## 4. Complete Syntax Reference

| Construct | Syntax | Semantics & Notes |
|---|---|---|
| Immutable binding | `let x = 10` / `let x: Int = 10` | Type inferred or checked; reassignment triggers `E3021` |
| Mutable binding | `mut c = 0` / `mut c: Int = 0` | Reassign via `c = 1`, `c += 1`, `c -= 1`, `c *= 2`, `c /= 2.0` (`Float` only for `/=`) |
| String literal | `"Hi {user.name}, n={n + 1}"` | Escapes: `\"`, `\\`, `\n`, `\r`, `\t`, `\{`, `\}` |
| List literal | `[1, 2, 3]` / `[]` | Empty `[]` requires contextual or annotated type `List[T]` |
| Map literal | `#{"k": 1}`, `#{}` | `#{}` syntax eliminates ambiguity with `{ ... }` blocks |
| Boolean logic | `a and b`, `a or b`, `not ok` | Short-circuiting; `!` is reserved for `!io` |
| Comparison | `==`, `!=`, `<`, `<=`, `>`, `>=` | Same type on both sides; `==` is structural equality |
| Pure function | `fn add(a: Int, b: Int) -> Int { a + b }` | Shorthand: `fn add(a: Int, b: Int) -> Int = a + b`; omitting `-> Type` defaults to `-> Unit` |
| Effect function | `fn fetch(u: Str) -> Result[Str, Str] !io { ... }` | May call `!io` and pure functions; lowered to `async` in TS |
| Lambda | `fn(x) => x * 2` or `fn(x: Int) -> Int => { ... }` | Optional `!io` before `=>` if body performs I/O |
| Struct | `struct User { id: Int, name: Str }` | Instantiate `User(id: 1, name: "An")`; clone-update `u with (name: "Binh")` |
| Enum (ADT) | `enum State { Draft, Paid(amount: Int), Shipped(code: Str) }` | Variants with 0 or more named/typed fields |
| Type alias | `type UserId = Int` | Transparent alias for readability |
| Pattern match | `match val { Some(x) if x > 0 => x, _ => 0 }` | Exhaustive check required; supports literals, tuples/variants, structs, guards |
| Pipe | `items |> List.filter(fn(x) => x > 0) |> List.len()` | `x |> f(a)` desugars to `f(x, a)`; `x |> f` desugars to `f(x)` |
| Error propagation | `let data = Json.parse(raw)?` | Unwraps `Ok(v)`/`Some(v)` or returns `Err(e)`/`None` early |
| Conditionals | `let label = if n > 0 { "pos" } else { "non-pos" }` | `if` with `else` is an expression; without `else` evaluates to `Unit` |
| Loops | `for x in xs { ... }`, `for i in 0..5 { ... }`, `for i in 0..=5 { ... }`, `while cond { ... }` | Supports `break` and `continue` |
| Modules | `pub fn ...`, `import "./models" { Order }`, `import "./math" as m` | Cyclic imports rejected (`E4002`); relative `.kd` paths; executable entry point is `fn main() [!io]` |

### Scope & Capture Semantics
- Closures capture outer `let` bindings by value/immutable reference.
- Capturing a `mut` local inside a lambda is disallowed in v0.1 (`E3025`) to guarantee identical closure behavior across JS and Python without `nonlocal`/box wrappers.

---

## 5. Built-in Standard Library Namespaces (v0.1 Core)

Pre-imported in every `.kd` module:

- **`Io`** (`!io`): `Io.println(s: Str) -> Unit !io`
- **`Time`**:
  - `!io`: `Time.sleep_ms(ms: Int) -> Unit !io`, `Time.now_ms() -> Int !io`, `Time.monotonic_ms() -> Int !io`
  - Pure: `Time.format_iso_utc(epoch_ms: Int) -> Str`, `Time.parse_iso_utc(iso: Str) -> Result[Int, Str]`, `Time.format_duration_ms(ms: Int) -> Str`
- **`Http`** (`!io`): `Http.get(url: Str) -> Result[Str, Str] !io`
- **`Str`** (static `Str.fn(s, ...)` & method `s.fn(...)`): `len`, `is_empty`, `trim`, `to_lower`, `to_upper`, `split`, `join` (`Str.join(xs, sep)`), `contains`, `starts_with`, `ends_with`, `replace`, `repeat`, `slice`, `index_of -> Option[Int]`, `pad_start`, `lines`
- **`List`** (static `List.fn(xs, ...)` & method `xs.fn(...)`): `len`, `is_empty`, `get -> Option[T]`, `first`, `last`, `push`, `concat`, `reverse`, `take`, `drop`, `contains`, `unique`, `filter`, `map`, `flat_map`, `fold`, `find -> Option[T]`, `any`, `all`, `sort_by`, `sum` (`List[Int]`), `sum_float` (`List[Float]`)
- **`Map`** (static `Map.fn(m, ...)` & method `m.fn(...)`): `len`, `is_empty`, `get -> Option[V]`, `set`, `remove`, `has`, `keys`, `values`, `entries -> List[Entry[K, V]]`, `merge`
- **`Result`** (static `Result.fn(r, ...)` & method `r.fn(...)`): `is_ok`, `is_err`, `unwrap_or`, `unwrap_or_else`, `map`, `map_err`, `and_then`, `to_option`
- **`Option`** (static `Option.fn(o, ...)` & method `o.fn(...)`): `is_some`, `is_none`, `unwrap_or`, `map`, `and_then`, `ok_or`
- **`Json`**: `parse`, `stringify` (canonical sorted-key UTF-8), `has`, `keys`, `get_str`, `get_int`, `get_float`, `get_bool`, `get_opt_str`, `get_obj`, `get_str_list`, `get_int_list`, `encode_str`, `from_str_map`, `from_int_map`
- **`Math`**: `abs_int`, `min_int`, `max_int`, `clamp_int`, `pow_int` (53-bit safe), `gcd`, `abs_float`, `min_float`, `max_float`, `clamp_float`, `floor`, `ceil`, `round` (half away from zero), `sqrt -> Result[Float, Str]`

---

## 6. AI-First Error Diagnostics Protocol (`kodo check --json`)

Every compiler phase emits diagnostics conforming to this fixed schema:

```json
{
  "ok": false,
  "version": "0.1",
  "diagnostics": [
    {
      "code": "E3035",
      "severity": "error",
      "span": { "file": "main.kd", "line": 12, "col": 3, "endLine": 12, "endCol": 21 },
      "message": "Unhandled Result value of type Result[User, Str]",
      "hint": "Use `match`, bind with `let res = ...`, or propagate with `?`.",
      "expected": "Unit",
      "found": "Result[User, Str]",
      "fix": {
        "span": { "file": "main.kd", "line": 12, "col": 21, "endLine": 12, "endCol": 21 },
        "replacement": "?"
      }
    }
  ]
}
```

### Diagnostic Code Ranges
- `E1001–E1099` **Lexer:** `E1001` unexpected character, `E1002` unterminated string/interpolation, `E1003` invalid escape, `E1004` invalid number literal, `E1005` integer out of 53-bit parity range.
- `E2001–E2099` **Parser:** `E2001` unexpected token, `E2002` missing `}` / `)` / `]`, `E2003` invalid pattern, `E2004` malformed `import`/`struct`/`enum`.
- `E3001–E3099` **Type & Effect Checker:** `E3001` undefined symbol (with Levenshtein "did you mean" hint), `E3010` type mismatch, `E3012` `Int / Int` forbidden (use `div` or `Float`), `E3021` reassigning `let` binding, `E3025` capturing `mut` in closure, `E3030` non-exhaustive `match` (lists missing patterns), `E3035` unused `Result` value, `E3036` `?` used in incompatible return type, `E3040` pure function calling `!io` function.
- `E4001–E4099` **Module & Emit:** `E4001` module file not found, `E4002` circular import, `E4003` unexported symbol imported.

---

## 7. Compiler Module Architecture (`<= 60 KB` per file)

1. `src/diagnostics/` — Diagnostic types, JSON & terminal pretty formatter.
2. `src/lexer/` — `tokens.ts`, `lexer.ts` (newline suppression stack, UTF-8 span tracking, string interpolation tokenization).
3. `src/parser/` — `ast.ts`, `parser.ts` (LL(2) recursive descent with panic-mode recovery).
4. `src/typecheck/` — `types.ts`, `checker.ts` (split into helpers if > 45 KB: scope, exhaustiveness, effect checker).
5. `src/emit_ts/` — `emitter.ts` + runtime prelude (`kd_idiv`, `kd_imod`, `kd_fmt_float`, `Ok`/`Err`/`Some`/`None`).
6. `src/emit_py/` — `emitter.ts` + Python 3.10+ prelude with matching helpers and dataclasses.
7. `src/stdlib/` — Pure JS/Py stdlib definitions & type signatures shared with checker.
8. `src/cli/` — `main.ts`, `fmt.ts` (zero-config canonical formatter), `runner.ts` (`run`, `check`, `build`, `fmt`).
