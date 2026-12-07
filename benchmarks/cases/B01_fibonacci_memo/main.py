def fib_memo(n: int, memo: dict[int, int]) -> int:
    m = dict(memo)
    for i in range(2, n + 1):
        a = m.get(i - 1, 0)
        b = m.get(i - 2, 0)
        m[i] = a + b
    return m.get(n, 0)


def main() -> None:
    base: dict[int, int] = {0: 0, 1: 1}
    total = 0
    for i in range(0, 16):
        total += fib_memo(i, base)
    print(f"fib15={fib_memo(15, base)} sum={total}")


if __name__ == "__main__":
    main()
