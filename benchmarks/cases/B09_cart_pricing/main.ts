type Discount =
  | { tag: "NoneDisc" }
  | { tag: "Percent"; rate: number }
  | { tag: "FlatMin"; amount: number; minSpend: number };

interface LineItem { readonly qty: number; readonly price: number }

function applyDiscount(sub: number, d: Discount): number {
  switch (d.tag) {
    case "NoneDisc": return sub;
    case "Percent": return d.rate > 0.0 && d.rate <= 0.5 ? sub * (1.0 - d.rate) : sub;
    case "FlatMin": return sub >= d.minSpend ? sub - d.amount : sub;
  }
}

function fmtFloat(x: number): string {
  return Number.isInteger(x) ? x.toFixed(1) : String(x);
}

function main(): void {
  const cart: LineItem[] = [{ qty: 2, price: 75.0 }, { qty: 1, price: 50.0 }];
  const sub = cart.reduce((acc, it) => acc + it.qty * it.price, 0.0);
  const t1 = applyDiscount(sub, { tag: "Percent", rate: 0.25 });
  const t2 = applyDiscount(sub, { tag: "FlatMin", amount: 30.0, minSpend: 150.0 });
  const t3 = applyDiscount(sub, { tag: "FlatMin", amount: 30.0, minSpend: 300.0 });
  console.log(`sub=${fmtFloat(sub)} p25=${fmtFloat(t1)} f150=${fmtFloat(t2)} f300=${fmtFloat(t3)}`);
}

main();
