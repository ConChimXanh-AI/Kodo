def clean_dedup(rows: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for raw in rows:
        key = raw.strip().lower()
        if len(key) > 0 and key not in seen:
            seen.add(key)
            out.append(key)
    return out


def main() -> None:
    rows = ["  An  ", "", "an", "  Binh", "BINH ", "Chau"]
    print(",".join(clean_dedup(rows)))


if __name__ == "__main__":
    main()
