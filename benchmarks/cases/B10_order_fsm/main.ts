type State =
  | { tag: "Draft" }
  | { tag: "Paid"; amt: number }
  | { tag: "Shipped"; code: string }
  | { tag: "Cancelled"; why: string };

type Event =
  | { tag: "Pay"; amt: number }
  | { tag: "Ship"; code: string }
  | { tag: "Cancel"; why: string };

type Res<T, E> = { ok: true; value: T } | { ok: false; error: E };

function step(st: State, ev: Event): Res<State, string> {
  switch (st.tag) {
    case "Draft":
      switch (ev.tag) {
        case "Pay": return ev.amt > 0 ? { ok: true, value: { tag: "Paid", amt: ev.amt } } : { ok: false, error: "bad amount" };
        case "Cancel": return { ok: true, value: { tag: "Cancelled", why: ev.why } };
        case "Ship": return { ok: false, error: "unpaid" };
      }
    case "Paid":
      switch (ev.tag) {
        case "Ship": return ev.code.length > 0 ? { ok: true, value: { tag: "Shipped", code: ev.code } } : { ok: false, error: "empty code" };
        case "Cancel": return { ok: true, value: { tag: "Cancelled", why: ev.why } };
        case "Pay": return { ok: false, error: "already paid" };
      }
    case "Shipped": return { ok: false, error: "already shipped" };
    case "Cancelled": return { ok: false, error: "already cancelled" };
  }
}

function runFlow(evs: readonly Event[]): string {
  let cur: State = { tag: "Draft" };
  for (const ev of evs) {
    const r = step(cur, ev);
    if (!r.ok) return `ERR:${r.error}`;
    cur = r.value;
  }
  switch (cur.tag) {
    case "Draft": return "Draft";
    case "Paid": return `Paid(${cur.amt})`;
    case "Shipped": return `Shipped(${cur.code})`;
    case "Cancelled": return `Cancelled(${cur.why})`;
  }
}

function main(): void {
  console.log(runFlow([{ tag: "Pay", amt: 100 }, { tag: "Ship", code: "VN-1" }]));
  console.log(runFlow([{ tag: "Ship", code: "VN-2" }]));
}

main();
