from dataclasses import dataclass


@dataclass(frozen=True)
class Order:
    id: int
    category: str
    amount: int


@dataclass(frozen=True)
class CategoryTotal:
    category: str
    total: int


def summarize(orders: list[Order]) -> list[CategoryTotal]:
    grouped: dict[str, int] = {}
    for order in orders:
        if order.amount <= 0:
            continue
        prev = grouped.get(order.category, 0)
        grouped[order.category] = prev + order.amount

    rows = [CategoryTotal(category=cat, total=tot) for cat, tot in grouped.items()]
    rows.sort(key=lambda item: -item.total)
    return rows


def main() -> None:
    orders = [
        Order(id=1, category="Coffee", amount=45000),
        Order(id=2, category="Tea", amount=0),
        Order(id=3, category="Coffee", amount=55000),
        Order(id=4, category="Bakery", amount=120000),
        Order(id=5, category="Tea", amount=35000),
        Order(id=6, category="Bakery", amount=-10000),
    ]

    report = summarize(orders)
    for row in report:
        print(f"{row.category}: {row.total}")


if __name__ == "__main__":
    main()
