type Ok<T> = { readonly ok: true; readonly value: T };
type Err<E> = { readonly ok: false; readonly error: E };
type Result<T, E> = Ok<T> | Err<E>;

const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
const err = <E>(error: E): Err<E> => ({ ok: false, error });

interface User {
  readonly name: string;
  readonly age: number;
  readonly email: string | null;
}

function parseJsonObject(raw: string): Result<Record<string, unknown>, string> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return err("expected JSON object");
    }
    return ok(parsed as Record<string, unknown>);
  } catch (e) {
    return err(`invalid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
}

function getStr(obj: Record<string, unknown>, key: string): Result<string, string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    return err(`missing field '${key}'`);
  }
  const val = obj[key];
  if (typeof val !== "string") {
    return err(`field '${key}' must be Str`);
  }
  return ok(val);
}

function getInt(obj: Record<string, unknown>, key: string): Result<number, string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    return err(`missing field '${key}'`);
  }
  const val = obj[key];
  if (typeof val !== "number" || !Number.isInteger(val)) {
    return err(`field '${key}' must be Int`);
  }
  return ok(val);
}

function getOptStr(obj: Record<string, unknown>, key: string): Result<string | null, string> {
  if (!Object.prototype.hasOwnProperty.call(obj, key) || obj[key] === null) {
    return ok(null);
  }
  const val = obj[key];
  if (typeof val !== "string") {
    return err(`field '${key}' must be Str`);
  }
  return ok(val);
}

function validateUser(raw: string): Result<User, string> {
  const docRes = parseJsonObject(raw);
  if (!docRes.ok) return docRes;
  const doc = docRes.value;

  const nameRes = getStr(doc, "name");
  if (!nameRes.ok) return nameRes;

  const ageRes = getInt(doc, "age");
  if (!ageRes.ok) return ageRes;

  const emailRes = getOptStr(doc, "email");
  if (!emailRes.ok) return emailRes;

  const trimmed = nameRes.value.trim();
  if (trimmed.length === 0) {
    return err("name must not be empty");
  }
  if (ageRes.value < 0 || ageRes.value > 150) {
    return err(`age out of range: ${ageRes.value}`);
  }
  return ok({ name: trimmed, age: ageRes.value, email: emailRes.value });
}

function formatUser(u: User): string {
  const mail = u.email !== null ? u.email : "none";
  return `OK -> ${u.name} (age=${u.age}, email=${mail})`;
}

function main(): void {
  const payloads = [
    '{"name":"An Nguyen","age":24,"email":"an@kodo.dev"}',
    '{"age":30}',
    '{"name":"Binh","age":-3}',
  ];
  for (const raw of payloads) {
    const res = validateUser(raw);
    const line = res.ok ? formatUser(res.value) : `ERR -> ${res.error}`;
    console.log(line);
  }
}

main();
