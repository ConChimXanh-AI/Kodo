type ExprNode =
  | { tag: "Lit"; v: number }
  | { tag: "Add"; l: ExprNode; r: ExprNode }
  | { tag: "Mul"; l: ExprNode; r: ExprNode }
  | { tag: "Div"; l: ExprNode; r: ExprNode };

type Res<T, E> = { ok: true; value: T } | { ok: false; error: E };

function evalNode(n: ExprNode): Res<number, string> {
  switch (n.tag) {
    case "Lit": return { ok: true, value: n.v };
    case "Add": {
      const l = evalNode(n.l); if (!l.ok) return l;
      const r = evalNode(n.r); if (!r.ok) return r;
      return { ok: true, value: l.value + r.value };
    }
    case "Mul": {
      const l = evalNode(n.l); if (!l.ok) return l;
      const r = evalNode(n.r); if (!r.ok) return r;
      return { ok: true, value: l.value * r.value };
    }
    case "Div": {
      const l = evalNode(n.l); if (!l.ok) return l;
      const r = evalNode(n.r); if (!r.ok) return r;
      if (r.value === 0) return { ok: false, error: "div by zero" };
      return { ok: true, value: Math.floor(l.value / r.value) };
    }
  }
}

function fmtRes(r: Res<number, string>): string {
  return r.ok ? `OK:${r.value}` : `ERR:${r.error}`;
}

function main(): void {
  const e1: ExprNode = {
    tag: "Div",
    l: { tag: "Mul", l: { tag: "Add", l: { tag: "Lit", v: 4 }, r: { tag: "Lit", v: 6 } }, r: { tag: "Lit", v: 3 } },
    r: { tag: "Lit", v: 5 },
  };
  const e2: ExprNode = { tag: "Div", l: { tag: "Lit", v: 10 }, r: { tag: "Lit", v: 0 } };
  console.log(`${fmtRes(evalNode(e1))}|${fmtRes(evalNode(e2))}`);
}

main();
