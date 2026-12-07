from dataclasses import dataclass
import json
from typing import Any


@dataclass(frozen=True)
class Ok:
    value: Any


@dataclass(frozen=True)
class Err:
    error: str


Result = Ok | Err


@dataclass(frozen=True)
class User:
    name: str
    age: int
    email: str | None


def parse_json_object(raw: str) -> Result:
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        return Err(f"invalid JSON: {exc}")
    if not isinstance(parsed, dict):
        return Err("expected JSON object")
    return Ok(parsed)


def get_str(obj: dict[str, Any], key: str) -> Result:
    if key not in obj:
        return Err(f"missing field '{key}'")
    val = obj[key]
    if not isinstance(val, str):
        return Err(f"field '{key}' must be Str")
    return Ok(val)


def get_int(obj: dict[str, Any], key: str) -> Result:
    if key not in obj:
        return Err(f"missing field '{key}'")
    val = obj[key]
    if isinstance(val, bool) or not isinstance(val, int):
        return Err(f"field '{key}' must be Int")
    return Ok(val)


def get_opt_str(obj: dict[str, Any], key: str) -> Result:
    if key not in obj or obj[key] is None:
        return Ok(None)
    val = obj[key]
    if not isinstance(val, str):
        return Err(f"field '{key}' must be Str")
    return Ok(val)


def validate_user(raw: str) -> Result:
    doc_res = parse_json_object(raw)
    if isinstance(doc_res, Err):
        return doc_res
    doc = doc_res.value

    name_res = get_str(doc, "name")
    if isinstance(name_res, Err):
        return name_res

    age_res = get_int(doc, "age")
    if isinstance(age_res, Err):
        return age_res

    email_res = get_opt_str(doc, "email")
    if isinstance(email_res, Err):
        return email_res

    trimmed = name_res.value.strip()
    if len(trimmed) == 0:
        return Err("name must not be empty")
    if age_res.value < 0 or age_res.value > 150:
        return Err(f"age out of range: {age_res.value}")
    return Ok(User(name=trimmed, age=age_res.value, email=email_res.value))


def format_user(u: User) -> str:
    mail = u.email if u.email is not None else "none"
    return f"OK -> {u.name} (age={u.age}, email={mail})"


def main() -> None:
    payloads = [
        '{"name":"An Nguyen","age":24,"email":"an@kodo.dev"}',
        '{"age":30}',
        '{"name":"Binh","age":-3}',
    ]
    for raw in payloads:
        res = validate_user(raw)
        line = format_user(res.value) if isinstance(res, Ok) else f"ERR -> {res.error}"
        print(line)


if __name__ == "__main__":
    main()
