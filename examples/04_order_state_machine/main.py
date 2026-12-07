from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class Ok:
    value: Any


@dataclass(frozen=True)
class Err:
    error: str


Result = Ok | Err


@dataclass(frozen=True)
class Draft:
    pass


@dataclass(frozen=True)
class Paid:
    amount: int


@dataclass(frozen=True)
class Shipped:
    code: str


@dataclass(frozen=True)
class Cancelled:
    reason: str


OrderState = Draft | Paid | Shipped | Cancelled


@dataclass(frozen=True)
class Pay:
    amount: int


@dataclass(frozen=True)
class Ship:
    code: str


@dataclass(frozen=True)
class Cancel:
    reason: str


OrderEvent = Pay | Ship | Cancel


def transition(state: OrderState, ev: OrderEvent) -> Result:
    match state:
        case Draft():
            match ev:
                case Pay(amount=amount) if amount > 0:
                    return Ok(Paid(amount=amount))
                case Pay():
                    return Err("payment amount must be positive")
                case Cancel(reason=reason):
                    return Ok(Cancelled(reason=reason))
                case Ship():
                    return Err("cannot ship unpaid draft order")
        case Paid():
            match ev:
                case Ship(code=code) if len(code) > 0:
                    return Ok(Shipped(code=code))
                case Ship():
                    return Err("tracking code cannot be empty")
                case Cancel(reason=reason):
                    return Ok(Cancelled(reason=reason))
                case Pay():
                    return Err("order is already paid")
        case Shipped(code=code):
            return Err(f"order already shipped ({code})")
        case Cancelled(reason=reason):
            return Err(f"order already cancelled ({reason})")


def show_state(s: OrderState) -> str:
    match s:
        case Draft():
            return "Draft"
        case Paid(amount=amount):
            return f"Paid({amount})"
        case Shipped(code=code):
            return f"Shipped({code})"
        case Cancelled(reason=reason):
            return f"Cancelled({reason})"


def apply_events(start: OrderState, events: list[OrderEvent]) -> Result:
    cur = start
    for ev in events:
        nxt = transition(cur, ev)
        if isinstance(nxt, Err):
            return nxt
        cur = nxt.value
    return Ok(cur)


def main() -> None:
    happy: list[OrderEvent] = [Pay(amount=250000), Ship(code="VN-8801")]
    invalid: list[OrderEvent] = [Ship(code="VN-9999")]

    res1 = apply_events(Draft(), happy)
    res2 = apply_events(Draft(), invalid)

    print(f"Flow 1 OK: {show_state(res1.value)}" if isinstance(res1, Ok) else f"Flow 1 ERR: {res1.error}")
    print(f"Flow 2 OK: {show_state(res2.value)}" if isinstance(res2, Ok) else f"Flow 2 ERR: {res2.error}")


if __name__ == "__main__":
    main()
