function kdImod(a: number, b: number): number {
  if (b === 0) throw new Error("Division by zero");
  return ((a % b) + b) % b;
}

function fib(n: number): number {
  if (n <= 1) {
    return n;
  }
  let a = 0;
  let b = 1;
  for (let i = 2; i <= n; i++) {
    const next = a + b;
    a = b;
    b = next;
  }
  return b;
}

function parityTag(v: number): string {
  return kdImod(v, 2) === 0 ? "even" : "odd";
}

function main(): void {
  for (let i = 0; i <= 10; i++) {
    const val = fib(i);
    const tag = parityTag(val);
    console.log(`fib(${i}) = ${val} [${tag}]`);
  }
}

main();
