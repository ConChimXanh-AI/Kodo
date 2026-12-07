export const JS_STDLIB_BODY = `
async function __kd_io_println(s) {
  const hook = globalThis.__kd_print;
  if (typeof hook === "function") {
    hook(s);
  } else {
    console.log(s);
  }
}

async function __kd_time_sleep_ms(ms) {
  if (ms > 0) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}
async function __kd_time_now_ms() {
  return Date.now();
}
async function __kd_time_monotonic_ms() {
  return Math.floor(performance.now());
}
function __kd_time_format_iso_utc(ms) {
  return new Date(ms).toISOString();
}
function __kd_time_parse_iso_utc(iso) {
  const m = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2}):(\\d{2})(?:\\.(\\d{1,3}))?Z$/.exec(iso);
  if (!m) return Err("invalid ISO-8601 UTC timestamp");
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const ms = m[7] ? Number(m[7].padEnd(3, "0")) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return Err("invalid ISO-8601 UTC timestamp");
  }
  const ts = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const d = new Date(ts);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return Err("invalid ISO-8601 UTC timestamp");
  }
  return Ok(ts === 0 ? 0 : ts);
}
function __kd_time_format_duration_ms(ms) {
  if (ms === 0) return "0ms";
  if (ms < 0) return "-" + __kd_time_format_duration_ms(-ms);
  let rem = ms;
  const d = Math.floor(rem / 86400000);
  rem %= 86400000;
  const h = Math.floor(rem / 3600000);
  rem %= 3600000;
  const m = Math.floor(rem / 60000);
  rem %= 60000;
  const s = Math.floor(rem / 1000);
  const msRem = rem % 1000;
  const parts = [];
  if (d > 0) parts.push(\`\${d}d\`);
  if (h > 0) parts.push(\`\${h}h\`);
  if (m > 0) parts.push(\`\${m}m\`);
  if (s > 0) parts.push(\`\${s}s\`);
  if (msRem > 0) parts.push(\`\${msRem}ms\`);
  return parts.join(" ");
}

async function __kd_http_get(url) {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return Err(\`HTTP \${resp.status}\`);
    return Ok(await resp.text());
  } catch (e) {
    return Err(e instanceof Error ? e.message : String(e));
  }
}

const __kd_str_len = (s) => [...s].length;
const __kd_str_is_empty = (s) => s.length === 0;
const __kd_str_trim = (s) => s.trim();
const __kd_str_to_lower = (s) => s.toLowerCase();
const __kd_str_to_upper = (s) => s.toUpperCase();
const __kd_str_split = (s, sep) => (sep === "" ? [...s] : s.split(sep));
const __kd_str_join = (xs, sep) => xs.join(sep);
const __kd_str_contains = (s, sub) => s.includes(sub);
const __kd_str_starts_with = (s, p) => s.startsWith(p);
const __kd_str_ends_with = (s, p) => s.endsWith(p);
const __kd_str_replace = (s, from, to) => s.replaceAll(from, to);
const __kd_str_repeat = (s, count) => (count <= 0 ? "" : s.repeat(count));
function __kd_str_slice(s, start, end) {
  const cps = [...s];
  const lo = Math.max(0, Math.min(cps.length, start));
  const hi = Math.max(lo, Math.min(cps.length, end));
  return cps.slice(lo, hi).join("");
}
function __kd_str_index_of(s, sub) {
  const idx = s.indexOf(sub);
  return idx < 0 ? None : Some([...s.slice(0, idx)].length);
}
function __kd_str_pad_start(s, width, fill) {
  const sCps = [...s];
  const fCps = [...fill];
  if (sCps.length >= width || fCps.length === 0) return s;
  const need = width - sCps.length;
  const pad = [];
  for (let i = 0; i < need; i++) pad.push(fCps[i % fCps.length]);
  return pad.join("") + s;
}
function __kd_str_lines(s) {
  if (s.length === 0) return [];
  const norm = s.replace(/\\r\\n/g, "\\n");
  const body = norm.endsWith("\\n") ? norm.slice(0, -1) : norm;
  return body.split("\\n");
}

const __kd_list_len = (xs) => xs.length;
const __kd_list_is_empty = (xs) => xs.length === 0;
const __kd_list_get = (xs, i) => (i >= 0 && i < xs.length ? Some(xs[i]) : None);
const __kd_list_first = (xs) => (xs.length > 0 ? Some(xs[0]) : None);
const __kd_list_last = (xs) => (xs.length > 0 ? Some(xs[xs.length - 1]) : None);
const __kd_list_push = (xs, v) => [...xs, v];
const __kd_list_concat = (xs, ys) => [...xs, ...ys];
const __kd_list_reverse = (xs) => [...xs].reverse();
const __kd_list_take = (xs, n) => (n <= 0 ? [] : xs.slice(0, n));
const __kd_list_drop = (xs, n) => (n <= 0 ? [...xs] : xs.slice(n));
function __kd_list_contains(xs, item) {
  for (const x of xs) {
    if (__kd_eq(x, item)) return true;
  }
  return false;
}
function __kd_list_unique(xs) {
  const out = [];
  for (const x of xs) {
    if (!__kd_list_contains(out, x)) out.push(x);
  }
  return out;
}
const __kd_list_filter = (xs, pred) => xs.filter(pred);
const __kd_list_map = (xs, f) => xs.map(f);
function __kd_list_flat_map(xs, f) {
  const out = [];
  for (const x of xs) {
    for (const y of f(x)) out.push(y);
  }
  return out;
}
function __kd_list_fold(xs, init, f) {
  let acc = init;
  for (const x of xs) acc = f(acc, x);
  return acc;
}
function __kd_list_find(xs, pred) {
  for (const x of xs) {
    if (pred(x)) return Some(x);
  }
  return None;
}
function __kd_list_any(xs, pred) {
  for (const x of xs) {
    if (pred(x)) return true;
  }
  return false;
}
function __kd_list_all(xs, pred) {
  for (const x of xs) {
    if (!pred(x)) return false;
  }
  return true;
}
function __kd_list_sort_by(xs, keyFn) {
  return [...xs].sort((a, b) => {
    const ka = keyFn(a);
    const kb = keyFn(b);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}
const __kd_list_sum = (xs) => {
  let s = 0;
  for (const x of xs) s += x;
  return s === 0 ? 0 : s;
};
const __kd_list_sum_float = (xs) => {
  let s = 0.0;
  for (const x of xs) s += x;
  return s === 0 ? 0.0 : s;
};

const __kd_map_len = (m) => m.size;
const __kd_map_is_empty = (m) => m.size === 0;
function __kd_map_get(m, k) {
  return m.has(k) ? Some(m.get(k)) : None;
}
function __kd_map_set(m, k, v) {
  const next = new Map(m);
  next.set(k, v);
  return next;
}
function __kd_map_remove(m, k) {
  const next = new Map(m);
  next.delete(k);
  return next;
}
const __kd_map_has = (m, k) => m.has(k);
const __kd_map_keys = (m) => [...m.keys()];
const __kd_map_values = (m) => [...m.values()];
function __kd_map_entries(m) {
  const out = [];
  for (const [key, val] of m.entries()) out.push({ key, val });
  return out;
}
function __kd_map_merge(a, b) {
  const next = new Map(a);
  for (const [k, v] of b.entries()) next.set(k, v);
  return next;
}

const __kd_result_is_ok = (r) => r.__tag === "Ok";
const __kd_result_is_err = (r) => r.__tag === "Err";
const __kd_result_unwrap_or = (r, fb) => (r.__tag === "Ok" ? r.value : fb);
const __kd_result_unwrap_or_else = (r, f) => (r.__tag === "Ok" ? r.value : f(r.error));
const __kd_result_map = (r, f) => (r.__tag === "Ok" ? Ok(f(r.value)) : r);
const __kd_result_map_err = (r, f) => (r.__tag === "Err" ? Err(f(r.error)) : r);
const __kd_result_and_then = (r, f) => (r.__tag === "Ok" ? f(r.value) : r);
const __kd_result_to_option = (r) => (r.__tag === "Ok" ? Some(r.value) : None);

const __kd_option_is_some = (o) => o.__tag === "Some";
const __kd_option_is_none = (o) => o.__tag === "None";
const __kd_option_unwrap_or = (o, fb) => (o.__tag === "Some" ? o.value : fb);
const __kd_option_map = (o, f) => (o.__tag === "Some" ? Some(f(o.value)) : None);
const __kd_option_and_then = (o, f) => (o.__tag === "Some" ? f(o.value) : None);
const __kd_option_ok_or = (o, err) => (o.__tag === "Some" ? Ok(o.value) : Err(err));

function __kd_json_parse(raw) {
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return Err("expected JSON object");
    }
    return Ok(parsed);
  } catch {
    return Err("invalid JSON");
  }
}
function __kd_json_canon(v) {
  if (Array.isArray(v)) return \`[\${v.map(__kd_json_canon).join(",")}]\`;
  if (v !== null && typeof v === "object") {
    const keys = Object.keys(v).sort();
    return \`{\${keys.map((k) => \`\${JSON.stringify(k)}:\${__kd_json_canon(v[k])}\`).join(",")}}\`;
  }
  if (typeof v === "number" && Object.is(v, -0)) return "0";
  return JSON.stringify(v);
}
const __kd_json_stringify = (obj) => __kd_json_canon(obj);
const __kd_json_has = (obj, key) =>
  Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== null;
const __kd_json_keys = (obj) => Object.keys(obj).sort();
function __kd_json_get_str(obj, key) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "string") return Err(\`field '\${key}' must be Str\`);
  return Ok(val);
}
function __kd_json_get_int(obj, key) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "number" || !Number.isInteger(val) || !Number.isSafeInteger(val)) {
    return Err(\`field '\${key}' must be Int\`);
  }
  return Ok(val === 0 ? 0 : val);
}
function __kd_json_get_float(obj, key) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "number" || !Number.isFinite(val)) return Err(\`field '\${key}' must be Float\`);
  return Ok(val === 0 ? 0.0 : val);
}
function __kd_json_get_bool(obj, key) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "boolean") return Err(\`field '\${key}' must be Bool\`);
  return Ok(val);
}
function __kd_json_get_opt_str(obj, key) {
  if (!Object.prototype.hasOwnProperty.call(obj, key) || obj[key] === null) return Ok(None);
  const val = obj[key];
  if (typeof val !== "string") return Err(\`field '\${key}' must be Str\`);
  return Ok(Some(val));
}
function __kd_json_get_obj(obj, key) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "object" || val === null || Array.isArray(val)) {
    return Err(\`field '\${key}' must be Object\`);
  }
  return Ok(val);
}
function __kd_json_get_str_list(obj, key) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (!Array.isArray(val) || !val.every((x) => typeof x === "string")) {
    return Err(\`field '\${key}' must be List[Str]\`);
  }
  return Ok([...val]);
}
function __kd_json_get_int_list(obj, key) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (!Array.isArray(val) || !val.every((x) => typeof x === "number" && Number.isInteger(x) && Number.isSafeInteger(x))) {
    return Err(\`field '\${key}' must be List[Int]\`);
  }
  return Ok(val.map((x) => (x === 0 ? 0 : x)));
}
const __kd_json_encode_str = (s) => JSON.stringify(s);
function __kd_json_from_str_map(m) {
  const parts = [];
  for (const [k, v] of m.entries()) parts.push(\`\${JSON.stringify(k)}:\${JSON.stringify(v)}\`);
  return \`{\${parts.join(",")}}\`;
}
function __kd_json_from_int_map(m) {
  const parts = [];
  for (const [k, v] of m.entries()) parts.push(\`\${JSON.stringify(k)}:\${JSON.stringify(v === 0 ? 0 : v)}\`);
  return \`{\${parts.join(",")}}\`;
}

const __kd_math_abs_int = (x) => {
  const r = Math.abs(x);
  return r === 0 ? 0 : r;
};
const __kd_math_min_int = (a, b) => {
  const r = Math.min(a, b);
  return r === 0 ? 0 : r;
};
const __kd_math_max_int = (a, b) => {
  const r = Math.max(a, b);
  return r === 0 ? 0 : r;
};
const __kd_math_clamp_int = (x, lo, hi) => __kd_math_min_int(__kd_math_max_int(x, lo), hi);
function __kd_math_pow_int(base, exp) {
  if (exp < 0) throw new Error("Negative exponent in Math.pow_int");
  const r = BigInt(base) ** BigInt(exp);
  if (r < -9007199254740991n || r > 9007199254740991n) {
    throw new Error("Integer overflow in Math.pow_int");
  }
  return Number(r);
}
function __kd_math_gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 0 : x;
}
const __kd_math_abs_float = (x) => {
  const r = Math.abs(x);
  return r === 0 ? 0.0 : r;
};
const __kd_math_min_float = (a, b) => {
  const r = Math.min(a, b);
  return r === 0 ? 0.0 : r;
};
const __kd_math_max_float = (a, b) => {
  const r = Math.max(a, b);
  return r === 0 ? 0.0 : r;
};
const __kd_math_clamp_float = (x, lo, hi) => __kd_math_min_float(__kd_math_max_float(x, lo), hi);
const __kd_math_floor = (x) => {
  const r = Math.floor(x);
  return r === 0 ? 0 : r;
};
const __kd_math_ceil = (x) => {
  const r = Math.ceil(x);
  return r === 0 ? 0 : r;
};
const __kd_math_round = (x) => {
  const r = x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5);
  return r === 0 ? 0 : r;
};
function __kd_math_sqrt(x) {
  if (x < 0) return Err("sqrt of negative Float");
  const r = Math.sqrt(x);
  return Ok(r === 0 ? 0.0 : r);
}

function __kd_int_parse(s) {
  const t = s.trim();
  if (!/^[+-]?\\d+$/.test(t)) return Err(\`invalid Int: '\${s}'\`);
  const n = Number(t);
  if (!Number.isSafeInteger(n)) return Err(\`invalid Int: '\${s}'\`);
  return Ok(n === 0 ? 0 : n);
}

function __kd_float_parse(s) {
  const t = s.trim();
  if (!/^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?$/.test(t)) {
    return Err(\`invalid Float: '\${s}'\`);
  }
  const n = Number(t);
  if (!Number.isFinite(n)) return Err(\`invalid Float: '\${s}'\`);
  return Ok(n === 0 ? 0.0 : n);
}
`;
export const TS_STDLIB_BODY = `
async function __kd_io_println(s: string): Promise<void> {
  const hook = (globalThis as { __kd_print?: (line: string) => void }).__kd_print;
  if (typeof hook === "function") {
    hook(s);
  } else {
    console.log(s);
  }
}

async function __kd_time_sleep_ms(ms: number): Promise<void> {
  if (ms > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  }
}
async function __kd_time_now_ms(): Promise<number> {
  return Date.now();
}
async function __kd_time_monotonic_ms(): Promise<number> {
  return Math.floor(performance.now());
}
function __kd_time_format_iso_utc(ms: number): string {
  return new Date(ms).toISOString();
}
function __kd_time_parse_iso_utc(iso: string): __KdResult<number, string> {
  const m = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2}):(\\d{2})(?:\\.(\\d{1,3}))?Z$/.exec(iso);
  if (!m) return Err("invalid ISO-8601 UTC timestamp");
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const ms = m[7] ? Number(m[7].padEnd(3, "0")) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return Err("invalid ISO-8601 UTC timestamp");
  }
  const ts = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const d = new Date(ts);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return Err("invalid ISO-8601 UTC timestamp");
  }
  return Ok(ts === 0 ? 0 : ts);
}
function __kd_time_format_duration_ms(ms: number): string {
  if (ms === 0) return "0ms";
  if (ms < 0) return "-" + __kd_time_format_duration_ms(-ms);
  let rem = ms;
  const d = Math.floor(rem / 86400000);
  rem %= 86400000;
  const h = Math.floor(rem / 3600000);
  rem %= 3600000;
  const m = Math.floor(rem / 60000);
  rem %= 60000;
  const s = Math.floor(rem / 1000);
  const msRem = rem % 1000;
  const parts: string[] = [];
  if (d > 0) parts.push(\`\${d}d\`);
  if (h > 0) parts.push(\`\${h}h\`);
  if (m > 0) parts.push(\`\${m}m\`);
  if (s > 0) parts.push(\`\${s}s\`);
  if (msRem > 0) parts.push(\`\${msRem}ms\`);
  return parts.join(" ");
}

async function __kd_http_get(url: string): Promise<__KdResult<string, string>> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return Err(\`HTTP \${resp.status}\`);
    return Ok(await resp.text());
  } catch (e) {
    return Err(e instanceof Error ? e.message : String(e));
  }
}

const __kd_str_len = (s: string): number => [...s].length;
const __kd_str_is_empty = (s: string): boolean => s.length === 0;
const __kd_str_trim = (s: string): string => s.trim();
const __kd_str_to_lower = (s: string): string => s.toLowerCase();
const __kd_str_to_upper = (s: string): string => s.toUpperCase();
const __kd_str_split = (s: string, sep: string): string[] => (sep === "" ? [...s] : s.split(sep));
const __kd_str_join = (xs: readonly string[], sep: string): string => xs.join(sep);
const __kd_str_contains = (s: string, sub: string): boolean => s.includes(sub);
const __kd_str_starts_with = (s: string, p: string): boolean => s.startsWith(p);
const __kd_str_ends_with = (s: string, p: string): boolean => s.endsWith(p);
const __kd_str_replace = (s: string, from: string, to: string): string => s.replaceAll(from, to);
const __kd_str_repeat = (s: string, count: number): string => (count <= 0 ? "" : s.repeat(count));
function __kd_str_slice(s: string, start: number, end: number): string {
  const cps = [...s];
  const lo = Math.max(0, Math.min(cps.length, start));
  const hi = Math.max(lo, Math.min(cps.length, end));
  return cps.slice(lo, hi).join("");
}
function __kd_str_index_of(s: string, sub: string): __KdOption<number> {
  const idx = s.indexOf(sub);
  return idx < 0 ? None : Some([...s.slice(0, idx)].length);
}
function __kd_str_pad_start(s: string, width: number, fill: string): string {
  const sCps = [...s];
  const fCps = [...fill];
  if (sCps.length >= width || fCps.length === 0) return s;
  const need = width - sCps.length;
  const pad: string[] = [];
  for (let i = 0; i < need; i++) pad.push(fCps[i % fCps.length] as string);
  return pad.join("") + s;
}
function __kd_str_lines(s: string): string[] {
  if (s.length === 0) return [];
  const norm = s.replace(/\\r\\n/g, "\\n");
  const body = norm.endsWith("\\n") ? norm.slice(0, -1) : norm;
  return body.split("\\n");
}

const __kd_list_len = <T>(xs: readonly T[]): number => xs.length;
const __kd_list_is_empty = <T>(xs: readonly T[]): boolean => xs.length === 0;
const __kd_list_get = <T>(xs: readonly T[], i: number): __KdOption<T> =>
  i >= 0 && i < xs.length ? Some(xs[i] as T) : None;
const __kd_list_first = <T>(xs: readonly T[]): __KdOption<T> =>
  xs.length > 0 ? Some(xs[0] as T) : None;
const __kd_list_last = <T>(xs: readonly T[]): __KdOption<T> =>
  xs.length > 0 ? Some(xs[xs.length - 1] as T) : None;
const __kd_list_push = <T>(xs: readonly T[], v: T): T[] => [...xs, v];
const __kd_list_concat = <T>(xs: readonly T[], ys: readonly T[]): T[] => [...xs, ...ys];
const __kd_list_reverse = <T>(xs: readonly T[]): T[] => [...xs].reverse();
const __kd_list_take = <T>(xs: readonly T[], n: number): T[] => (n <= 0 ? [] : xs.slice(0, n));
const __kd_list_drop = <T>(xs: readonly T[], n: number): T[] => (n <= 0 ? [...xs] : xs.slice(n));
function __kd_list_contains<T>(xs: readonly T[], item: T): boolean {
  for (const x of xs) {
    if (__kd_eq(x, item)) return true;
  }
  return false;
}
function __kd_list_unique<T>(xs: readonly T[]): T[] {
  const out: T[] = [];
  for (const x of xs) {
    if (!__kd_list_contains(out, x)) out.push(x);
  }
  return out;
}
const __kd_list_filter = <T>(xs: readonly T[], pred: (x: T) => boolean): T[] => xs.filter(pred);
const __kd_list_map = <T, U>(xs: readonly T[], f: (x: T) => U): U[] => xs.map(f);
function __kd_list_flat_map<T, U>(xs: readonly T[], f: (x: T) => readonly U[]): U[] {
  const out: U[] = [];
  for (const x of xs) {
    for (const y of f(x)) out.push(y);
  }
  return out;
}
function __kd_list_fold<T, U>(xs: readonly T[], init: U, f: (acc: U, x: T) => U): U {
  let acc = init;
  for (const x of xs) acc = f(acc, x);
  return acc;
}
function __kd_list_find<T>(xs: readonly T[], pred: (x: T) => boolean): __KdOption<T> {
  for (const x of xs) {
    if (pred(x)) return Some(x);
  }
  return None;
}
function __kd_list_any<T>(xs: readonly T[], pred: (x: T) => boolean): boolean {
  for (const x of xs) {
    if (pred(x)) return true;
  }
  return false;
}
function __kd_list_all<T>(xs: readonly T[], pred: (x: T) => boolean): boolean {
  for (const x of xs) {
    if (!pred(x)) return false;
  }
  return true;
}
function __kd_list_sort_by<T, K extends number | string>(xs: readonly T[], keyFn: (x: T) => K): T[] {
  return [...xs].sort((a, b) => {
    const ka = keyFn(a);
    const kb = keyFn(b);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}
const __kd_list_sum = (xs: readonly number[]): number => {
  let s = 0;
  for (const x of xs) s += x;
  return s === 0 ? 0 : s;
};
const __kd_list_sum_float = (xs: readonly number[]): number => {
  let s = 0.0;
  for (const x of xs) s += x;
  return s === 0 ? 0.0 : s;
};

const __kd_map_len = <K, V>(m: ReadonlyMap<K, V>): number => m.size;
const __kd_map_is_empty = <K, V>(m: ReadonlyMap<K, V>): boolean => m.size === 0;
function __kd_map_get<K, V>(m: ReadonlyMap<K, V>, k: K): __KdOption<V> {
  return m.has(k) ? Some(m.get(k) as V) : None;
}
function __kd_map_set<K, V>(m: ReadonlyMap<K, V>, k: K, v: V): Map<K, V> {
  const next = new Map(m);
  next.set(k, v);
  return next;
}
function __kd_map_remove<K, V>(m: ReadonlyMap<K, V>, k: K): Map<K, V> {
  const next = new Map(m);
  next.delete(k);
  return next;
}
const __kd_map_has = <K, V>(m: ReadonlyMap<K, V>, k: K): boolean => m.has(k);
const __kd_map_keys = <K, V>(m: ReadonlyMap<K, V>): K[] => [...m.keys()];
const __kd_map_values = <K, V>(m: ReadonlyMap<K, V>): V[] => [...m.values()];
function __kd_map_entries<K, V>(m: ReadonlyMap<K, V>): __KdEntry<K, V>[] {
  const out: __KdEntry<K, V>[] = [];
  for (const [key, val] of m.entries()) out.push({ key, val });
  return out;
}
function __kd_map_merge<K, V>(a: ReadonlyMap<K, V>, b: ReadonlyMap<K, V>): Map<K, V> {
  const next = new Map(a);
  for (const [k, v] of b.entries()) next.set(k, v);
  return next;
}

const __kd_result_is_ok = <T, E>(r: __KdResult<T, E>): boolean => r.__tag === "Ok";
const __kd_result_is_err = <T, E>(r: __KdResult<T, E>): boolean => r.__tag === "Err";
const __kd_result_unwrap_or = <T, E>(r: __KdResult<T, E>, fb: T): T =>
  r.__tag === "Ok" ? r.value : fb;
const __kd_result_unwrap_or_else = <T, E>(r: __KdResult<T, E>, f: (e: E) => T): T =>
  r.__tag === "Ok" ? r.value : f(r.error);
const __kd_result_map = <T, E, U>(r: __KdResult<T, E>, f: (v: T) => U): __KdResult<U, E> =>
  r.__tag === "Ok" ? Ok(f(r.value)) : r;
const __kd_result_map_err = <T, E, F>(r: __KdResult<T, E>, f: (e: E) => F): __KdResult<T, F> =>
  r.__tag === "Err" ? Err(f(r.error)) : r;
const __kd_result_and_then = <T, E, U>(
  r: __KdResult<T, E>,
  f: (v: T) => __KdResult<U, E>,
): __KdResult<U, E> => (r.__tag === "Ok" ? f(r.value) : r);
const __kd_result_to_option = <T, E>(r: __KdResult<T, E>): __KdOption<T> =>
  r.__tag === "Ok" ? Some(r.value) : None;

const __kd_option_is_some = <T>(o: __KdOption<T>): boolean => o.__tag === "Some";
const __kd_option_is_none = <T>(o: __KdOption<T>): boolean => o.__tag === "None";
const __kd_option_unwrap_or = <T>(o: __KdOption<T>, fb: T): T =>
  o.__tag === "Some" ? o.value : fb;
const __kd_option_map = <T, U>(o: __KdOption<T>, f: (v: T) => U): __KdOption<U> =>
  o.__tag === "Some" ? Some(f(o.value)) : None;
const __kd_option_and_then = <T, U>(o: __KdOption<T>, f: (v: T) => __KdOption<U>): __KdOption<U> =>
  o.__tag === "Some" ? f(o.value) : None;
const __kd_option_ok_or = <T, E>(o: __KdOption<T>, err: E): __KdResult<T, E> =>
  o.__tag === "Some" ? Ok(o.value) : Err(err);

function __kd_json_parse(raw: string): __KdResult<Record<string, unknown>, string> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return Err("expected JSON object");
    }
    return Ok(parsed as Record<string, unknown>);
  } catch {
    return Err("invalid JSON");
  }
}
function __kd_json_canon(v: unknown): string {
  if (Array.isArray(v)) return \`[\${v.map(__kd_json_canon).join(",")}]\`;
  if (v !== null && typeof v === "object") {
    const rec = v as Record<string, unknown>;
    const keys = Object.keys(rec).sort();
    return \`{\${keys.map((k) => \`\${JSON.stringify(k)}:\${__kd_json_canon(rec[k])}\`).join(",")}}\`;
  }
  if (typeof v === "number" && Object.is(v, -0)) return "0";
  return JSON.stringify(v);
}
const __kd_json_stringify = (obj: Record<string, unknown>): string => __kd_json_canon(obj);
const __kd_json_has = (obj: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== null;
const __kd_json_keys = (obj: Record<string, unknown>): string[] => Object.keys(obj).sort();
function __kd_json_get_str(obj: Record<string, unknown>, key: string): __KdResult<string, string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "string") return Err(\`field '\${key}' must be Str\`);
  return Ok(val);
}
function __kd_json_get_int(obj: Record<string, unknown>, key: string): __KdResult<number, string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "number" || !Number.isInteger(val) || !Number.isSafeInteger(val)) {
    return Err(\`field '\${key}' must be Int\`);
  }
  return Ok(val === 0 ? 0 : val);
}
function __kd_json_get_float(obj: Record<string, unknown>, key: string): __KdResult<number, string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "number" || !Number.isFinite(val)) return Err(\`field '\${key}' must be Float\`);
  return Ok(val === 0 ? 0.0 : val);
}
function __kd_json_get_bool(obj: Record<string, unknown>, key: string): __KdResult<boolean, string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "boolean") return Err(\`field '\${key}' must be Bool\`);
  return Ok(val);
}
function __kd_json_get_opt_str(
  obj: Record<string, unknown>,
  key: string,
): __KdResult<__KdOption<string>, string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key) || obj[key] === null) return Ok(None);
  const val = obj[key];
  if (typeof val !== "string") return Err(\`field '\${key}' must be Str\`);
  return Ok(Some(val));
}
function __kd_json_get_obj(
  obj: Record<string, unknown>,
  key: string,
): __KdResult<Record<string, unknown>, string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (typeof val !== "object" || val === null || Array.isArray(val)) {
    return Err(\`field '\${key}' must be Object\`);
  }
  return Ok(val as Record<string, unknown>);
}
function __kd_json_get_str_list(
  obj: Record<string, unknown>,
  key: string,
): __KdResult<string[], string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (!Array.isArray(val) || !val.every((x) => typeof x === "string")) {
    return Err(\`field '\${key}' must be List[Str]\`);
  }
  return Ok([...(val as string[])]);
}
function __kd_json_get_int_list(
  obj: Record<string, unknown>,
  key: string,
): __KdResult<number[], string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return Err(\`missing field '\${key}'\`);
  const val = obj[key];
  if (
    !Array.isArray(val) ||
    !val.every((x) => typeof x === "number" && Number.isInteger(x) && Number.isSafeInteger(x))
  ) {
    return Err(\`field '\${key}' must be List[Int]\`);
  }
  return Ok((val as number[]).map((x) => (x === 0 ? 0 : x)));
}
const __kd_json_encode_str = (s: string): string => JSON.stringify(s);
function __kd_json_from_str_map(m: ReadonlyMap<string, string>): string {
  const parts: string[] = [];
  for (const [k, v] of m.entries()) parts.push(\`\${JSON.stringify(k)}:\${JSON.stringify(v)}\`);
  return \`{\${parts.join(",")}}\`;
}
function __kd_json_from_int_map(m: ReadonlyMap<string, number>): string {
  const parts: string[] = [];
  for (const [k, v] of m.entries()) {
    parts.push(\`\${JSON.stringify(k)}:\${JSON.stringify(v === 0 ? 0 : v)}\`);
  }
  return \`{\${parts.join(",")}}\`;
}

const __kd_math_abs_int = (x: number): number => {
  const r = Math.abs(x);
  return r === 0 ? 0 : r;
};
const __kd_math_min_int = (a: number, b: number): number => {
  const r = Math.min(a, b);
  return r === 0 ? 0 : r;
};
const __kd_math_max_int = (a: number, b: number): number => {
  const r = Math.max(a, b);
  return r === 0 ? 0 : r;
};
const __kd_math_clamp_int = (x: number, lo: number, hi: number): number =>
  __kd_math_min_int(__kd_math_max_int(x, lo), hi);
function __kd_math_pow_int(base: number, exp: number): number {
  if (exp < 0) throw new Error("Negative exponent in Math.pow_int");
  const r = BigInt(base) ** BigInt(exp);
  if (r < -9007199254740991n || r > 9007199254740991n) {
    throw new Error("Integer overflow in Math.pow_int");
  }
  return Number(r);
}
function __kd_math_gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 0 : x;
}
const __kd_math_abs_float = (x: number): number => {
  const r = Math.abs(x);
  return r === 0 ? 0.0 : r;
};
const __kd_math_min_float = (a: number, b: number): number => {
  const r = Math.min(a, b);
  return r === 0 ? 0.0 : r;
};
const __kd_math_max_float = (a: number, b: number): number => {
  const r = Math.max(a, b);
  return r === 0 ? 0.0 : r;
};
const __kd_math_clamp_float = (x: number, lo: number, hi: number): number =>
  __kd_math_min_float(__kd_math_max_float(x, lo), hi);
const __kd_math_floor = (x: number): number => {
  const r = Math.floor(x);
  return r === 0 ? 0 : r;
};
const __kd_math_ceil = (x: number): number => {
  const r = Math.ceil(x);
  return r === 0 ? 0 : r;
};
const __kd_math_round = (x: number): number => {
  const r = x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5);
  return r === 0 ? 0 : r;
};
function __kd_math_sqrt(x: number): __KdResult<number, string> {
  if (x < 0) return Err("sqrt of negative Float");
  const r = Math.sqrt(x);
  return Ok(r === 0 ? 0.0 : r);
}

function __kd_int_parse(s: string): __KdResult<number, string> {
  const t = s.trim();
  if (!/^[+-]?\\d+$/.test(t)) return Err(\`invalid Int: '\${s}'\`);
  const n = Number(t);
  if (!Number.isSafeInteger(n)) return Err(\`invalid Int: '\${s}'\`);
  return Ok(n === 0 ? 0 : n);
}

function __kd_float_parse(s: string): __KdResult<number, string> {
  const t = s.trim();
  if (!/^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?$/.test(t)) {
    return Err(\`invalid Float: '\${s}'\`);
  }
  const n = Number(t);
  if (!Number.isFinite(n)) return Err(\`invalid Float: '\${s}'\`);
  return Ok(n === 0 ? 0.0 : n);
}
`;
//# sourceMappingURL=ts_stdlib.js.map