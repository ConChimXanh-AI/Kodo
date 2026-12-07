import { JS_STDLIB_BODY, TS_STDLIB_BODY } from "../stdlib/ts_stdlib.js";
const JS_CORE_BODY = `
const Ok = (value) => ({ __tag: "Ok", value });
const Err = (error) => ({ __tag: "Err", error });
const Some = (value) => ({ __tag: "Some", value });
const None = Object.freeze({ __tag: "None" });

function __kd_idiv(a, b) {
  if (b === 0) throw new Error("Division by zero");
  return Math.floor(a / b);
}

function __kd_imod(a, b) {
  if (b === 0) throw new Error("Modulo by zero");
  return ((a % b) + b) % b;
}

function __kd_fdiv(a, b) {
  if (b === 0) throw new Error("Division by zero");
  return a / b;
}

function __kd_fmt_float(x) {
  if (Object.is(x, -0)) return "0.0";
  return Number.isInteger(x) ? x.toFixed(1) : String(x);
}

function __kd_fmt(v, isFloat = false) {
  if (typeof v === "boolean") return v ? "true" : "false";
  if (isFloat && typeof v === "number") return __kd_fmt_float(v);
  if (typeof v === "number") return String(Object.is(v, -0) ? 0 : v);
  if (typeof v === "string") return v;
  if (v === undefined) return "()";
  return JSON.stringify(v);
}

function __kd_eq(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== "object") return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!__kd_eq(a[i], b[i])) return false;
    }
    return true;
  }
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a.entries()) {
      if (!b.has(k) || !__kd_eq(v, b.get(k))) return false;
    }
    return true;
  }
  if (Array.isArray(a) !== Array.isArray(b) || (a instanceof Map) !== (b instanceof Map)) {
    return false;
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || !__kd_eq(a[k], b[k])) return false;
  }
  return true;
}
`;
const TS_CORE_BODY = `
type __KdResult<T, E> = { readonly __tag: "Ok"; readonly value: T } | { readonly __tag: "Err"; readonly error: E };
type __KdOption<T> = { readonly __tag: "Some"; readonly value: T } | { readonly __tag: "None" };
interface __KdEntry<K, V> { readonly key: K; readonly val: V }

const Ok = <T>(value: T): { readonly __tag: "Ok"; readonly value: T } => ({ __tag: "Ok", value });
const Err = <E>(error: E): { readonly __tag: "Err"; readonly error: E } => ({ __tag: "Err", error });
const Some = <T>(value: T): { readonly __tag: "Some"; readonly value: T } => ({ __tag: "Some", value });
const None: { readonly __tag: "None" } = Object.freeze({ __tag: "None" });

function __kd_idiv(a: number, b: number): number {
  if (b === 0) throw new Error("Division by zero");
  return Math.floor(a / b);
}

function __kd_imod(a: number, b: number): number {
  if (b === 0) throw new Error("Modulo by zero");
  return ((a % b) + b) % b;
}

function __kd_fdiv(a: number, b: number): number {
  if (b === 0) throw new Error("Division by zero");
  return a / b;
}

function __kd_fmt_float(x: number): string {
  if (Object.is(x, -0)) return "0.0";
  return Number.isInteger(x) ? x.toFixed(1) : String(x);
}

function __kd_fmt(v: unknown, isFloat = false): string {
  if (typeof v === "boolean") return v ? "true" : "false";
  if (isFloat && typeof v === "number") return __kd_fmt_float(v);
  if (typeof v === "number") return String(Object.is(v, -0) ? 0 : v);
  if (typeof v === "string") return v;
  if (v === undefined) return "()";
  return JSON.stringify(v);
}

function __kd_eq(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== "object") return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!__kd_eq(a[i], b[i])) return false;
    }
    return true;
  }
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a.entries()) {
      if (!b.has(k) || !__kd_eq(v, b.get(k))) return false;
    }
    return true;
  }
  if (Array.isArray(a) !== Array.isArray(b) || (a instanceof Map) !== (b instanceof Map)) {
    return false;
  }
  const oa = a as Record<string, unknown>;
  const ob = b as Record<string, unknown>;
  const ka = Object.keys(oa);
  const kb = Object.keys(ob);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(ob, k) || !__kd_eq(oa[k], ob[k])) return false;
  }
  return true;
}
`;
export const JS_RUNTIME_PRELUDE = `// Kodo v0.1 ES2022 Runtime Prelude (Zero OS/Node dependencies)${JS_CORE_BODY}${JS_STDLIB_BODY}`;
export const TS_RUNTIME_PRELUDE = `// Kodo v0.1 TypeScript/JS Runtime Prelude (Zero OS/Node dependencies)${TS_CORE_BODY}${TS_STDLIB_BODY}`;
//# sourceMappingURL=runtime.js.map