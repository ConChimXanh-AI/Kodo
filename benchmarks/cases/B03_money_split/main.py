def split_bill(total_cents: int, ways: int) -> str:
    share = total_cents // ways
    rem = total_cents % ways
    return f"{total_cents} div {ways} = {share} (rem {rem})"


def main() -> None:
    print(split_bill(100000, 3))
    print(split_bill(-100000, 3))
    print(split_bill(25000, 4))


if __name__ == "__main__":
    main()
