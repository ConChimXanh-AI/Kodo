from dataclasses import dataclass, replace


@dataclass(frozen=True)
class Limiter:
    window_ms: int
    limit: int
    stamps: list[int]


def check_rate(lim: Limiter, now_ms: int) -> Limiter | str:
    cutoff = now_ms - lim.window_ms
    active = [t for t in lim.stamps if t > cutoff]
    if len(active) >= lim.limit:
        return "rate_limited"
    return replace(lim, stamps=[*active, now_ms])


def main() -> None:
    lim = Limiter(window_ms=1000, limit=2, stamps=[])
    for ts in [100, 400, 800, 1200]:
        res = check_rate(lim, ts)
        if isinstance(res, str):
            print(f"{ts}:DENY:{res}")
        else:
            lim = res
            print(f"{ts}:ALLOW")


if __name__ == "__main__":
    main()
