def fib(n: int) -> int:
    if n <= 1:
        return n
    a = 0
    b = 1
    for _ in range(2, n + 1):
        nxt = a + b
        a = b
        b = nxt
    return b


def parity_tag(v: int) -> str:
    return "even" if (v % 2) == 0 else "odd"


def main() -> None:
    for i in range(0, 11):
        val = fib(i)
        tag = parity_tag(val)
        print(f"fib({i}) = {val} [{tag}]")


if __name__ == "__main__":
    main()
