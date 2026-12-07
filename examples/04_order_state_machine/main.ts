type OrderState =
  | { readonly tag: "Draft" }
  | { readonly tag: "Paid"; readonly amount: number }
  | { readonly tag: "Shipped"; readonly code: string }
  | { readonly tag: "Cancelled"; readonly reason: string };

type OrderEvent =
  | { readonly tag: "Pay"; readonly amount: number }
  | { readonly tag: "Ship"; readonly code: string }
  | { readonly tag: "Cancel"; readonly reason: string };

type Ok<T> = { readonly ok: true; readonly value: T };
type Err<E> = { readonly ok: false; readonly error: E };
type Result<T, E> = Ok<T> | Err<E>;

const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
const err = <E>(error: E): Err<E> => ({ ok: false, error });

function transition(state: OrderState, ev: OrderEvent): Result<OrderState, string> {
  switch (state.tag) {
    case "Draft":
      switch (ev.tag) {
        case "Pay":
          return ev.amount > 0
            ? ok({ tag: "Paid", amount: ev.amount })
            : err("payment amount must be positive");
        case "Cancel":
          return ok({ tag: "Cancelled", reason: ev.reason });
        case "Ship":
          return err("cannot ship unpaid draft order");
      }
    case "Paid":
      switch (ev.tag) {
        case "Ship":
          return ev.code.length > 0
            ? ok({ tag: "Shipped", code: ev.code })
            : err("tracking code cannot be empty");
        case "Cancel":
          return ok({ tag: "Cancelled", reason: ev.reason });
        case "Pay":
          return err("order is already paid");
      }
    case "Shipped":
      return err(`order already shipped (${state.code})`);
    case "Cancelled":
      return err(`order already cancelled (${state.reason})`);
  }
}

function showState(s: OrderState): string {
  switch (s.tag) {
    case "Draft":
      return "Draft";
    case "Paid":
      return `Paid(${s.amount})`;
    case "Shipped":
      return `Shipped(${s.code})`;
    case "Cancelled":
      return `Cancelled(${s.reason})`;
  }
}

function applyEvents(start: OrderState, events: readonly OrderEvent[]): Result<OrderState, string> {
  let cur = start;
  for (const ev of events) {
    const next = transition(cur, ev);
    if (!next.ok) return next;
    cur = next.value;
  }
  return ok(cur);
}

function main(): void {
  const happy: OrderEvent[] = [
    { tag: "Pay", amount: 250000 },
    { tag: "Ship", code: "VN-8801" },
  ];
  const invalid: OrderEvent[] = [{ tag: "Ship", code: "VN-9999" }];

  const res1 = applyEvents({ tag: "Draft" }, happy);
  const res2 = applyEvents({ tag: "Draft" }, invalid);

  console.log(res1.ok ? `Flow 1 OK: ${showState(res1.value)}` : `Flow 1 ERR: ${res1.error}`);
  console.log(res2.ok ? `Flow 2 OK: ${showState(res2.value)}` : `Flow 2 ERR: ${res2.error}`);
}

main();
