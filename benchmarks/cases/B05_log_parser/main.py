def parse_status(line: str) -> int | None:
    parts = line.split("|")
    if len(parts) < 2:
        return None
    raw = parts[1].strip()
    try:
        return int(raw)
    except ValueError:
        return None


def main() -> None:
    logs = [
        "GET|200|/home",
        "POST|500|/api/pay",
        "GET|404|/missing",
        "BAD_LINE",
        "GET|200|/items",
    ]
    total = 0
    errs = 0
    for line in logs:
        code = parse_status(line)
        if code is not None:
            total += 1
            if code >= 400:
                errs += 1
    rate = (errs * 100.0) / total
    print(f"valid={total} errs={errs} rate={rate}")


if __name__ == "__main__":
    main()
