interface WordFreq { readonly word: string; readonly count: number }

function wordFreq(text: string): WordFreq[] {
  const counts = new Map<string, number>();
  for (const w of text.trim().toLowerCase().split(" ")) {
    if (w.length === 0) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const out: WordFreq[] = [];
  for (const [word, count] of counts.entries()) {
    out.push({ word, count });
  }
  out.sort((a, b) => b.count - a.count);
  return out;
}

function main(): void {
  const text = "  Việt  Nam  Việt   Nam Việt  Kodo ";
  const res = wordFreq(text).map((wf) => `${wf.word}:${wf.count}`).join(",");
  console.log(res);
}

main();
