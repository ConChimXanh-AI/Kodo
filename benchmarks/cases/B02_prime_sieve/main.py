def is_prime(n: int) -> bool:
    if n < 2:
        return False
    d = 2
    while d * d <= n:
        if n % d == 0:
            return False
        d += 1
    return True


def main() -> None:
    count = 0
    total = 0
    for n in range(2, 201):
        if is_prime(n):
            count += 1
            total += n
    print(f"primes={count} sum={total}")


if __name__ == "__main__":
    main()
