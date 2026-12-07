from dataclasses import dataclass


@dataclass(frozen=True)
class NoneDisc:
    pass


@dataclass(frozen=True)
class Percent:
    rate: float


@dataclass(frozen=True)
class FlatMin:
    amount: float
    min_spend: float


Discount = NoneDisc | Percent | FlatMin


@dataclass(frozen=True)
class LineItem:
    qty: int
    price: float


def apply_discount(sub: float, d: Discount) -> float:
    match d:
        case NoneDisc():
            return sub
        case Percent(rate=rate) if 0.0 < rate <= 0.5:
            return sub * (1.0 - rate)
        case Percent():
            return sub
        case FlatMin(amount=amt, min_spend=min_s) if sub >= min_s:
            return sub - amt
        case FlatMin():
            return sub


def main() -> None:
    cart = [LineItem(qty=2, price=75.0), LineItem(qty=1, price=50.0)]
    sub = sum((it.qty * it.price for it in cart), 0.0)
    t1 = apply_discount(sub, Percent(rate=0.25))
    t2 = apply_discount(sub, FlatMin(amount=30.0, min_spend=150.0))
    t3 = apply_discount(sub, FlatMin(amount=30.0, min_spend=300.0))
    print(f"sub={sub} p25={t1} f150={t2} f300={t3}")


if __name__ == "__main__":
    main()
