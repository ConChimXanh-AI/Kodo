---
name: ai-skill
description: Write, type-check, debug, and transpile Kodo (.kd) AI-Native programs to TypeScript/JS and Python with 100% parity. Use when generating, fixing, or reviewing .kd files or running kodo check --json.
---

# Kodo (`.kd`) — Token-Lean AI Coding Skill

Kodo is a strict, expression-oriented language compiling to TypeScript/JS (Node 22+) and Python (3.10+) with byte-for-byte parity. Zero `null`/`undefined`, zero implicit numeric coercion, mandatory `Result` handling, explicit `!io` effects.

## 1. Core Grammar Cheat Sheet

- **No semicolons, no parens on conditions**: newline terminates statements; blocks always use `{ ... }`.
- **Bindings**: `let x = 1` (immutable), `mut y = 1` (mutable: `=`, `+=`, `-=`, `*=`, and `/=` on `Float` only).
- **Types**: `Int` (53-bit safe), `Float` (must have `.`, e.g. `1.0`), `Str` (`"hi {x}"`), `Bool` (`true`/`false`), `Unit` (`()`), `JsonVal`, `List[T]`, `Map[K, V]` (`K` in `Str|Int|Bool`), `Option[T]` (`Some(v)`/`None`), `Result[T, E]` (`Ok(v)`/`Err(e)`), `fn(A) -> B [!io]`.
- **Operators**:
  - Logic: `and`, `or`, `not` (`!` is ONLY for `!io`).
  - Math: `+`, `-`, `*`, `/` (`Float / Float` ONLY), `div` (`Int` floor division), `%` (`Int` floor modulo).
  - Conversions: `Float(i)`, `Int(f)` (truncates toward 0), `Str(v)`, `Int.parse(s)`, `Float.parse(s)`.
  - Pipe & Propagation: `x |> f(a)` -> `f(x, a)`; `expr?` unwraps `Ok`/`Some` or returns `Err`/`None` early.
  - Ranges & Maps: `0..5` (exclusive), `0..=5` (inclusive), `#{"k": 1}`, empty `#{}` (annotate type).
- **Functions**:
  - Pure: `fn add(a: Int, b: Int) -> Int = a + b` or `{ a + b }`.
  - Effectful: `fn main() !io { ... }` or `fn load(u: Str) -> Result[Str, Str] !io { ... }`.
  - Lambda: `fn(x) => x * 2` or `fn(acc: Int, x: Int) -> Int => acc + x`.
- **ADTs**:
  - `struct User { id: Int, name: Str }` -> `User(id: 1, name: "An")`, clone-update `u with (name: "Binh")`.
  - `enum State { Idle, Busy(job: Int) }` -> exhaustive `match s { Idle => 0, Busy(j) => j }`.

## 2. Core Standard Library (`src/stdlib/`)

- **`Io` / `Http`**: `Io.println(s) !io`, `Http.get(url) -> Result[Str, Str] !io`.
- **`Time`**: `Time.now_ms() !io`, `Time.monotonic_ms() !io`, `Time.sleep_ms(ms) !io`; pure: `Time.format_iso_utc(ms)`, `Time.parse_iso_utc(s) -> Result[Int, Str]`, `Time.format_duration_ms(ms)`.
- **`Str`** (`Str.fn(s, ...)` or `s.fn(...)`): `len`, `is_empty`, `trim`, `to_lower`, `to_upper`, `split`, `Str.join(xs, sep)`, `contains`, `starts_with`, `ends_with`, `replace`, `repeat`, `slice(start, end)`, `index_of -> Option[Int]`, `pad_start(w, fill)`, `lines`.
- **`List`** (`List.fn(xs, ...)` or `xs.fn(...)`): `len`, `is_empty`, `get(i) -> Option[T]`, `first`, `last`, `push`, `concat`, `reverse`, `take`, `drop`, `contains`, `unique`, `filter`, `map`, `flat_map`, `fold(init, f)`, `find`, `any`, `all`, `sort_by`, `sum`, `sum_float`.
- **`Map`** (`Map.fn(m, ...)` or `m.fn(...)`): `len`, `is_empty`, `get(k) -> Option[V]`, `set(k, v)`, `remove(k)`, `has(k)`, `keys`, `values`, `entries` (`.key`, `.val`), `merge`.
- **`Result` & `Option`**: `Result`: `is_ok`, `is_err`, `unwrap_or`, `unwrap_or_else`, `map`, `map_err`, `and_then`, `to_option`; `Option`: `is_some`, `is_none`, `unwrap_or`, `map`, `and_then`, `ok_or(err)`.
- **`Math`**: `abs_int`, `min_int`, `max_int`, `clamp_int`, `pow_int`, `gcd`, `abs_float`, `min_float`, `max_float`, `clamp_float`, `floor`, `ceil`, `round`, `sqrt -> Result[Float, Str]`.
- **`Json`**: `parse`, `stringify`, `has`, `keys`, `get_str`, `get_int`, `get_float`, `get_bool`, `get_opt_str`, `get_obj`, `get_str_list`, `get_int_list`, `encode_str`, `from_str_map`, `from_int_map`.

## 3. Ten Canonical Patterns (100% Runnable)

### Pattern 1: Pure Expression Functions, `div` vs `/`, and `!io` Entrypoint
```kodo
fn ratio(a: Int, b: Int) -> Float = Float(a) / Float(b)
fn quotient(a: Int, b: Int) -> Int = a div b

fn main() !io {
  Io.println("q={quotient(7, 2)} r={ratio(7, 2)}")
}
```

### Pattern 2: Local `mut` State with Ranges and Loops
```kodo
fn sum_evens(limit: Int) -> Int {
  mut acc = 0
  for n in 1..=limit {
    if n % 2 == 0 {
      acc += n
    }
  }
  acc
}

fn main() !io {
  Io.println(Str(sum_evens(10)))
}
```

### Pattern 3: Immutable `struct` and `with` Update
```kodo
struct Account { id: Int, owner: Str, balance: Int }

fn deposit(acc: Account, amount: Int) -> Account {
  acc with (balance: acc.balance + amount)
}

fn main() !io {
  let a0 = Account(id: 1, owner: "An", balance: 100)
  let a1 = deposit(a0, 50)
  Io.println("{a1.owner}:{a0.balance}->{a1.balance}")
}
```

### Pattern 4: Algebraic `enum` and Exhaustive `match` with Guards
```kodo
enum Order { Draft, Paid(total: Int), Cancelled(reason: Str) }

fn describe(o: Order) -> Str = match o {
  Draft => "draft",
  Paid(t) if t >= 100 => "vip:{t}",
  Paid(t) => "paid:{t}",
  Cancelled(r) => "cancel:{r}",
}

fn main() !io {
  let a = describe(Paid(total: 150))
  let b = describe(Cancelled(reason: "timeout"))
  Io.println("{a}|{b}")
}
```

### Pattern 5: Safe `Option[T]` Indexing and Combinators
```kodo
fn second_upper(words: List[Str]) -> Str {
  words.get(1)
    |> Option.map(fn(w) => w.trim().to_upper())
    |> Option.unwrap_or("MISSING")
}

fn main() !io {
  let ok = second_upper(["a", "  kodo "])
  let miss = second_upper(["only"])
  Io.println("{ok}|{miss}")
}
```

### Pattern 6: `Result[T, E]` Error Propagation (`?`) and Combinators
```kodo
fn parse_total(a: Str, b: Str) -> Result[Int, Str] {
  let x = Int.parse(a)?
  let y = Int.parse(b)?
  Ok(x + y)
}

fn main() !io {
  let ok_v = parse_total("15", "27").unwrap_or(0)
  let err_v = parse_total("15", "bad")
    |> Result.map_err(fn(e) => "err:{e}")
    |> Result.unwrap_or_else(fn(e) => e.len())
  Io.println("{ok_v}|{err_v}")
}
```

### Pattern 7: Pipe `|>` Collection Pipelines (`List`)
```kodo
fn top_scores(xs: List[Int]) -> Int {
  xs
    |> List.filter(fn(x) => x >= 50)
    |> List.unique()
    |> List.sort_by(fn(x) => -x)
    |> List.take(3)
    |> List.sum()
}

fn main() !io {
  Io.println(Str(top_scores([40, 80, 95, 80, 60, 70])))
}
```

### Pattern 8: Immutable `Map[K, V]` Word Frequency Counter
```kodo
fn count_words(words: List[Str]) -> Map[Str, Int] {
  let empty: Map[Str, Int] = #{}
  words |> List.fold(empty, fn(acc, w) => {
    let prev = acc.get(w).unwrap_or(0)
    acc.set(w, prev + 1)
  })
}

fn main() !io {
  let freq = count_words(["ai", "kodo", "ai"])
  let parts = freq.entries() |> List.map(fn(e) => "{e.key}={e.val}")
  Io.println(Str.join(parts, ","))
}
```

### Pattern 9: Strict `Json` Validation and Canonical Output
```kodo
fn extract_user(raw: Str) -> Result[Str, Str] {
  let doc = Json.parse(raw)?
  let user = Json.get_str(doc, "user")?
  let pts = Json.get_int_list(doc, "pts")?
  let tag = Json.get_opt_str(doc, "tag")?.unwrap_or("none")
  let out = #{"user": user, "tag": tag, "sum": Str(pts.sum())}
  Ok(Json.from_str_map(out))
}

fn main() !io {
  let raw = "\{\"user\":\"linh\",\"pts\":[10,20],\"tag\":null\}"
  Io.println(extract_user(raw).unwrap_or("invalid"))
}
```

### Pattern 10: Deterministic `Time` and `Math` Helpers
```kodo
fn build_summary(iso: Str, ms: Int, area: Float) -> Result[Str, Str] {
  let ts = Time.parse_iso_utc(iso)?
  let side = Math.sqrt(area)?
  let rounded = Math.round(side)
  let clamped = Math.clamp_int(rounded, 1, 100)
  Ok("{Time.format_iso_utc(ts)}|{Time.format_duration_ms(ms)}|{clamped}")
}

fn main() !io {
  let res = build_summary("2026-12-07T00:00:00Z", 65000, 12.25)
  Io.println(res.unwrap_or("err"))
}
```

## 4. Forbidden Pitfalls (Compiler Rejects These)

| Forbidden Pattern | Error | Required Kodo Pattern |
|---|---|---|
| `10 / 3` on `Int` | `E3012` | `10 div 3` (int) or `Float(10) / Float(3)` |
| `1 + 2.5` mixed numeric | `E3010` | `Float(1) + 2.5` or `1 + Int(2.5)` |
| `null` / `undefined` / `None()` | `E3001` | `Option[T]` with `Some(v)` or bare `None` |
| `xs[0]` or `m["k"]` indexing | `E2001` | `xs.get(0)` or `m.get("k")` returning `Option` |
| `!ok`, `a && b`, `a \|\| b` | `E2001` | `not ok`, `a and b`, `a or b` |
| Bare `Int.parse(s)` statement | `E3035` | Bind `let r = ...`, `match`, `.unwrap_or(...)`, or `?` |
| `let x = 1` then `x = 2` | `E3021` | Declare mutable variables with `mut x = 1` |
| Capturing `mut k` inside `fn(x) => x + k` | `E3025` | Copy to immutable `let snap = k` before lambda |
| Calling `Io.println` / `Time.now_ms` in pure `fn` | `E3040` | Add `!io` to function signature: `fn run() !io` |
| Non-exhaustive or guard-only `match` | `E3030` | Cover all variants without guard or add `_ => ...` |
| Untyped empty `let xs = []` or `let m = #{}` | `E3010` | Annotate: `let xs: List[Int] = []`, `let m: Map[Str, Int] = #{}` |
| `{ "a": 1 }` map or newline after `ret` | `E2001` | Map uses `#{"a": 1}`; keep `ret expr` on one line |
| Unescaped `{` / `}` in literal JSON string | `E1002` | Escape literal braces as `\{` and `\}` inside `"..."` |
| `\"` inside `"{fn(\"x\")}"` interpolation | `E1001` | Bind `let s = fn("x")` first or use plain `"x"` inside `{...}` |

## 5. One-Pass AI Self-Repair Workflow (`kodo check --json`)

Always validate generated `.kd` files via JSON diagnostics before executing:

```bash
# 1. Machine-readable type & effect check (exit 0 = clean, exit 1 = diagnostics JSON on stdout)
kodo check app.kd --json
# From repo source:
node dist/cli/main.js check app.kd --json

# 2. Canonical format (idempotent, zero style config)
kodo fmt app.kd

# 3. Run or build for TypeScript/Node or Python
kodo run app.kd --target js
kodo run app.kd --target py
kodo build app.kd --target py --out build_out
```

When `ok` is `false`, apply each diagnostic's `span` (`1-based` line/col), `code`, `hint`, `expected`, `found`, and optional `fix.replacement` in a single edit pass, then re-run `kodo check <file.kd> --json` until `{"ok":true,"version":"0.1","diagnostics":[]}`. See `references/SOURCE_NOTES.md` for compiler source mappings.
