function fibMemo(n: number, memo: ReadonlyMap<number, number>): number {
  const m = new Map(memo);
  for (let i = 2; i <= n; i++) {
    const a = m.get(i - 1) ?? 0;
    const b = m.get(i - 2) ?? 0;
    m.set(i, a + b);
  }
  return m.get(n) ?? 0;
}

function main(): void {
  const base = new Map<number, number>([[0, 0], [1, 1]]);
  let sum = 0;
  for (let i = 0; i <= 15; i++) {
    sum += fibMemo(i, base);
  }
  console.log(`fib15=${fibMemo(15, base)} sum=${sum}`);
}

main();
