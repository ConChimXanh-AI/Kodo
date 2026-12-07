interface Sale {
  readonly cat: string;
  readonly amt: number;
}

interface CatSum {
  readonly cat: string;
  readonly total: number;
}

function topSales(sales: readonly Sale[]): CatSum[] {
  const grouped = new Map<string, number>();
  for (const s of sales) {
    if (s.amt <= 0) continue;
    grouped.set(s.cat, (grouped.get(s.cat) ?? 0) + s.amt);
  }
  const out: CatSum[] = [];
  for (const [cat, total] of grouped.entries()) {
    out.push({ cat, total });
  }
  out.sort((a, b) => b.total - a.total);
  return out;
}

function main(): void {
  const rows: Sale[] = [
    { cat: "Coffee", amt: 45000 },
    { cat: "Tea", amt: 0 },
    { cat: "Coffee", amt: 55000 },
    { cat: "Bakery", amt: 120000 },
    { cat: "Tea", amt: 35000 },
  ];
  for (const r of topSales(rows)) {
    console.log(`${r.cat}: ${r.total}`);
  }
}

main();
