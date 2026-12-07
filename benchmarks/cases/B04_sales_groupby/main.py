from dataclasses import dataclass


@dataclass(frozen=True)
class Sale:
    cat: str
    amt: int


@dataclass(frozen=True)
class CatSum:
    cat: str
    total: int


def top_sales(sales: list[Sale]) -> list[CatSum]:
    grouped: dict[str, int] = {}
    for s in sales:
        if s.amt <= 0:
            continue
        grouped[s.cat] = grouped.get(s.cat, 0) + s.amt
    out = [CatSum(cat=k, total=v) for k, v in grouped.items()]
    out.sort(key=lambda r: -r.total)
    return out


def main() -> None:
    rows = [
        Sale(cat="Coffee", amt=45000),
        Sale(cat="Tea", amt=0),
        Sale(cat="Coffee", amt=55000),
        Sale(cat="Bakery", amt=120000),
        Sale(cat="Tea", amt=35000),
    ]
    for r in top_sales(rows):
        print(f"{r.cat}: {r.total}")


if __name__ == "__main__":
    main()
