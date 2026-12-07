function splitBill(totalCents: number, ways: number): string {
  const share = Math.floor(totalCents / ways);
  const rem = ((totalCents % ways) + ways) % ways;
  return `${totalCents} div ${ways} = ${share} (rem ${rem})`;
}

function main(): void {
  console.log(splitBill(100000, 3));
  console.log(splitBill(-100000, 3));
  console.log(splitBill(25000, 4));
}

main();
