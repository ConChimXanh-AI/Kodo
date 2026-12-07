from dataclasses import dataclass
import time
from typing import Any


@dataclass(frozen=True)
class Ok:
    value: Any


@dataclass(frozen=True)
class Err:
    error: str


Result = Ok | Err


def sleep_ms(ms: int) -> None:
    if ms > 0:
        time.sleep(ms / 1000.0)


def mock_http_get(url: str, attempt: int) -> Result:
    print(f"GET {url} (attempt {attempt})")
    if attempt == 1:
        return Err("timeout")
    if attempt == 2:
        return Err("503 service unavailable")
    return Ok('{"status":"ok","items":3}')


def fetch_with_retry(url: str, max_attempts: int) -> Result:
    attempt = 1
    last_err = "unknown"
    while attempt <= max_attempts:
        res = mock_http_get(url, attempt)
        if isinstance(res, Ok):
            return Ok(res.value)
        last_err = res.error
        if attempt < max_attempts:
            delay_ms = attempt * 0
            print(f"Retry after error '{res.error}' (sleep {delay_ms}ms)")
            sleep_ms(delay_ms)
        attempt += 1
    return Err(f"exhausted {max_attempts} attempts: {last_err}")


def main() -> None:
    url = "https://api.kodo.dev/v1/orders"
    res = fetch_with_retry(url, 3)
    outcome = f"SUCCESS: {res.value}" if isinstance(res, Ok) else f"FAILED: {res.error}"
    print(outcome)


if __name__ == "__main__":
    main()
