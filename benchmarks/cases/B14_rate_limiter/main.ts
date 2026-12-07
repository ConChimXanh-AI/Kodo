interface Limiter {
  readonly windowMs: number;
  readonly limit: number;
  readonly stamps: readonly number[];
}

type Res<T, E> = { ok: true; value: T } | { ok: false; error: E };

function checkRate(lim: Limiter, nowMs: number): Res<Limiter, string> {
  const cutoff = nowMs - lim.windowMs;
  const active = lim.stamps.filter((t) => t > cutoff);
  if (active.length >= lim.limit) {
    return { ok: false, error: "rate_limited" };
  }
  return { ok: true, value: { ...lim, stamps: [...active, nowMs] } };
}

function main(): void {
  let lim: Limiter = { windowMs: 1000, limit: 2, stamps: [] };
  for (const ts of [100, 400, 800, 1200]) {
    const r = checkRate(lim, ts);
    if (r.ok) {
      lim = r.value;
      console.log(`${ts}:ALLOW`);
    } else {
      console.log(`${ts}:DENY:${r.error}`);
    }
  }
}

main();
