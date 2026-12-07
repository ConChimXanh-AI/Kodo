type Ok<T> = { ok: true; value: T };
type Err<E> = { ok: false; error: E };
type Result<T, E> = Ok<T> | Err<E>;
interface User { name: string; age: number; email: string | null }

function validateUser(raw: string): Result<User, string> {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { ok: false, error: "invalid JSON" }; }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "expected JSON object" };
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.name !== "string") return { ok: false, error: "missing field 'name'" };
  if (typeof obj.age !== "number" || !Number.isInteger(obj.age)) return { ok: false, error: "missing field 'age'" };
  const email = obj.email === undefined || obj.email === null ? null : typeof obj.email === "string" ? obj.email : null;
  const name = obj.name.trim();
  if (name.length === 0) return { ok: false, error: "empty name" };
  if (obj.age < 0 || obj.age > 150) return { ok: false, error: "bad age" };
  return { ok: true, value: { name, age: obj.age, email } };
}

function main(): void {
  const inputs = ['{"name":"An","age":22,"email":"a@b.c"}', '{"age":18}', '{"name":"Bo","age":-1}'];
  for (const raw of inputs) {
    const r = validateUser(raw);
    console.log(r.ok ? `OK:${r.value.name}:${r.value.email ?? "none"}` : `ERR:${r.error}`);
  }
}

main();
