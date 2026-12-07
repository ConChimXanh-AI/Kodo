function cleanDedup(rows: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rows) {
    const key = raw.trim().toLowerCase();
    if (key.length > 0 && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

function main(): void {
  const rows = ["  An  ", "", "an", "  Binh", "BINH ", "Chau"];
  console.log(cleanDedup(rows).join(","));
}

main();
