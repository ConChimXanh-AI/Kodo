type Res<T, E> = { ok: true; value: T } | { ok: false; error: E };

function parseStatus(line: string): Res<number, string> {
  const parts = line.split("|");
  if (parts.length < 2) return { ok: false, error: "missing status" };
  const raw = (parts[1] ?? "").trim();
  if (!/^[+-]?\d+$/.test(raw)) return { ok: false, error: "bad int" };
  return { ok: true, value: Number(raw) };
}

function main(): void {
  const logs = [
    "GET|200|/home",
    "POST|500|/api/pay",
    "GET|404|/missing",
    "BAD_LINE",
    "GET|200|/items",
  ];
  let total = 0;
  let errs = 0;
  for (const line of logs) {
    const r = parseStatus(line);
    if (r.ok) {
      total += 1;
      if (r.value >= 400) errs += 1;
    }
  }
  const rate = (errs * 100.0) / total;
  const rateStr = Number.isInteger(rate) ? rate.toFixed(1) : String(rate);
  console.log(`valid=${total} errs=${errs} rate=${rateStr}`);
}

main();
