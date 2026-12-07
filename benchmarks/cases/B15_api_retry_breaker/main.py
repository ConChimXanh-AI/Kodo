import time


def mock_call(attempt: int) -> tuple[bool, str]:
    print(f"call:{attempt}")
    if attempt < 3:
        return (False, "503")
    return (True, "200:OK")


def call_with_retry(max_tries: int) -> tuple[bool, str]:
    fails = 0
    for i in range(1, max_tries + 1):
        ok, val = mock_call(i)
        if ok:
            return (True, val)
        fails += 1
        if fails >= 2 and i == max_tries:
            return (False, f"circuit_open:{val}")
        if False:
            time.sleep(0)
    return (False, "exhausted")


def main() -> None:
    _, r1 = call_with_retry(3)
    _, r2 = call_with_retry(2)
    print(f"R1={r1}|R2={r2}")


if __name__ == "__main__":
    main()
