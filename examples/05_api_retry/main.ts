type Ok<T> = { readonly ok: true; readonly value: T };
type Err<E> = { readonly ok: false; readonly error: E };
type Result<T, E> = Ok<T> | Err<E>;

const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
const err = <E>(error: E): Err<E> => ({ ok: false, error });

async function sleepMs(ms: number): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function mockHttpGet(url: string, attempt: number): Promise<Result<string, string>> {
  console.log(`GET ${url} (attempt ${attempt})`);
  if (attempt === 1) {
    return err("timeout");
  }
  if (attempt === 2) {
    return err("503 service unavailable");
  }
  return ok('{"status":"ok","items":3}');
}

async function fetchWithRetry(url: string, maxAttempts: number): Promise<Result<string, string>> {
  let attempt = 1;
  let lastErr = "unknown";
  while (attempt <= maxAttempts) {
    const res = await mockHttpGet(url, attempt);
    if (res.ok) {
      return ok(res.value);
    }
    lastErr = res.error;
    if (attempt < maxAttempts) {
      const delayMs = attempt * 0;
      console.log(`Retry after error '${res.error}' (sleep ${delayMs}ms)`);
      await sleepMs(delayMs);
    }
    attempt += 1;
  }
  return err(`exhausted ${maxAttempts} attempts: ${lastErr}`);
}

async function main(): Promise<void> {
  const url = "https://api.kodo.dev/v1/orders";
  const res = await fetchWithRetry(url, 3);
  const outcome = res.ok ? `SUCCESS: ${res.value}` : `FAILED: ${res.error}`;
  console.log(outcome);
}

await main();
