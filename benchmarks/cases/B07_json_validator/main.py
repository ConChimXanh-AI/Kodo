from dataclasses import dataclass
import json


@dataclass(frozen=True)
class User:
    name: str
    age: int
    email: str | None


def validate_user(raw: str) -> User | str:
    try:
        parsed = json.loads(raw)
    except Exception:
        return "invalid JSON"
    if not isinstance(parsed, dict):
        return "expected JSON object"
    if "name" not in parsed or not isinstance(parsed["name"], str):
        return "missing field 'name'"
    if "age" not in parsed or isinstance(parsed["age"], bool) or not isinstance(parsed["age"], int):
        return "missing field 'age'"
    raw_email = parsed.get("email")
    email = raw_email if isinstance(raw_email, str) else None
    name = parsed["name"].strip()
    if len(name) == 0:
        return "empty name"
    if parsed["age"] < 0 or parsed["age"] > 150:
        return "bad age"
    return User(name=name, age=parsed["age"], email=email)


def main() -> None:
    inputs = ['{"name":"An","age":22,"email":"a@b.c"}', '{"age":18}', '{"name":"Bo","age":-1}']
    for raw in inputs:
        res = validate_user(raw)
        if isinstance(res, User):
            print(f"OK:{res.name}:{res.email if res.email is not None else 'none'}")
        else:
            print(f"ERR:{res}")


if __name__ == "__main__":
    main()
