from dataclasses import dataclass


@dataclass(frozen=True)
class Draft:
    pass


@dataclass(frozen=True)
class Paid:
    amt: int


@dataclass(frozen=True)
class Shipped:
    code: str


@dataclass(frozen=True)
class Cancelled:
    why: str


State = Draft | Paid | Shipped | Cancelled


@dataclass(frozen=True)
class Pay:
    amt: int


@dataclass(frozen=True)
class Ship:
    code: str


@dataclass(frozen=True)
class Cancel:
    why: str


Event = Pay | Ship | Cancel


def step(st: State, ev: Event) -> State | str:
    match st:
        case Draft():
            match ev:
                case Pay(amt=a) if a > 0:
                    return Paid(amt=a)
                case Pay():
                    return "bad amount"
                case Cancel(why=w):
                    return Cancelled(why=w)
                case Ship():
                    return "unpaid"
        case Paid():
            match ev:
                case Ship(code=c) if len(c) > 0:
                    return Shipped(code=c)
                case Ship():
                    return "empty code"
                case Cancel(why=w):
                    return Cancelled(why=w)
                case Pay():
                    return "already paid"
        case Shipped():
            return "already shipped"
        case Cancelled():
            return "already cancelled"


def run_flow(evs: list[Event]) -> str:
    cur: State = Draft()
    for ev in evs:
        nxt = step(cur, ev)
        if isinstance(nxt, str):
            return f"ERR:{nxt}"
        cur = nxt
    match cur:
        case Draft():
            return "Draft"
        case Paid(amt=a):
            return f"Paid({a})"
        case Shipped(code=c):
            return f"Shipped({c})"
        case Cancelled(why=w):
            return f"Cancelled({w})"


def main() -> None:
    print(run_flow([Pay(amt=100), Ship(code="VN-1")]))
    print(run_flow([Ship(code="VN-2")]))


if __name__ == "__main__":
    main()
