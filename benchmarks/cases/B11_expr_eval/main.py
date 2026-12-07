from dataclasses import dataclass


@dataclass(frozen=True)
class Lit:
    v: int


@dataclass(frozen=True)
class Add:
    l: "ExprNode"
    r: "ExprNode"


@dataclass(frozen=True)
class Mul:
    l: "ExprNode"
    r: "ExprNode"


@dataclass(frozen=True)
class Div:
    l: "ExprNode"
    r: "ExprNode"


ExprNode = Lit | Add | Mul | Div


def eval_node(n: ExprNode) -> int | str:
    match n:
        case Lit(v=v):
            return v
        case Add(l=l, r=r):
            lv = eval_node(l)
            if isinstance(lv, str): return lv
            rv = eval_node(r)
            if isinstance(rv, str): return rv
            return lv + rv
        case Mul(l=l, r=r):
            lv = eval_node(l)
            if isinstance(lv, str): return lv
            rv = eval_node(r)
            if isinstance(rv, str): return rv
            return lv * rv
        case Div(l=l, r=r):
            lv = eval_node(l)
            if isinstance(lv, str): return lv
            rv = eval_node(r)
            if isinstance(rv, str): return rv
            if rv == 0: return "div by zero"
            return lv // rv


def fmt_res(r: int | str) -> str:
    return f"ERR:{r}" if isinstance(r, str) else f"OK:{r}"


def main() -> None:
    e1 = Div(l=Mul(l=Add(l=Lit(v=4), r=Lit(v=6)), r=Lit(v=3)), r=Lit(v=5))
    e2 = Div(l=Lit(v=10), r=Lit(v=0))
    print(f"{fmt_res(eval_node(e1))}|{fmt_res(eval_node(e2))}")


if __name__ == "__main__":
    main()
