type Res<T, E> = { ok: true; value: T } | { ok: false; error: E };

async function sleepMs(ms: number): Promise<void> {
  if (ms > 0) await new Promise<void>((r) => setTimeout(r, ms));
}

async function mockCall(attempt: number): Promise<Res<string, string>> {
  console.log(`call:${attempt}`);
  if (attempt < 3) return { ok: false, error: "503" };
  return { ok: true, value: "200:OK" };
}

async function callWithRetry(maxTries: number): Promise<Res<string, string>> {
  let fails = 0;
  for (let i = 1; i <= maxTries; i++) {
    const res = await mockCall(i);
    if (res.ok) return res;
    fails += 1;
    if (fails >= 2 && i === maxTries) return { ok: false, error: `circuit_open:${res.error}` };
    await sleepMs(0);
  }
  return { ok: false, error: "exhausted" };
}

async function main(): Promise<void> {
  const a = await callWithRetry(3);
  const b = await callWithRetry(2);
  const r1 = a.ok ? a.value : a.error;
  const r2 = b.ok ? b.value : b.error;
  console.log(`R1=${r1}|R2=${r2}`);
}

await main();
