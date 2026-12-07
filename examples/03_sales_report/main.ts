interface Order {
  readonly id: number;
  readonly category: string;
  readonly amount: number;
}

interface CategoryTotal {
  readonly category: string;
  readonly total: number;
}

function summarize(orders: readonly Order[]): CategoryTotal[] {
  const grouped = new Map<string, number>();
  for (const order of orders) {
    if (order.amount <= 0) {
      continue;
    }
    const prev = grouped.get(order.category) ?? 0;
    grouped.set(order.category, prev + order.amount);
  }

  const rows: CategoryTotal[] = [];
  for (const [category, total] of grouped.entries()) {
    rows.push({ category, total });
  }
  rows.sort((a, b) => b.total - a.total);
  return rows;
}

function main(): void {
  const orders: Order[] = [
    { id: 1, category: "Coffee", amount: 45000 },
    { id: 2, category: "Tea", amount: 0 },
    { id: 3, category: "Coffee", amount: 55000 },
    { id: 4, category: "Bakery", amount: 120000 },
    { id: 5, category: "Tea", amount: 35000 },
    { id: 6, category: "Bakery", amount: -10000 },
  ];

  const report = summarize(orders);
  for (const row of report) {
    console.log(`${row.category}: ${row.total}`);
  }
}

main();
