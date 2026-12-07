function isPrime(n: number): boolean {
  if (n < 2) return false;
  let d = 2;
  while (d * d <= n) {
    if (n % d === 0) return false;
    d += 1;
  }
  return true;
}

function main(): void {
  let count = 0;
  let total = 0;
  for (let n = 2; n <= 200; n++) {
    if (isPrime(n)) {
      count += 1;
      total += n;
    }
  }
  console.log(`primes=${count} sum=${total}`);
}

main();
