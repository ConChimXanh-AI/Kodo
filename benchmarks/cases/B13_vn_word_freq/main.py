from dataclasses import dataclass


@dataclass(frozen=True)
class WordFreq:
    word: str
    count: int


def word_freq(text: str) -> list[WordFreq]:
    counts: dict[str, int] = {}
    for w in text.strip().lower().split(" "):
        if len(w) == 0:
            continue
        counts[w] = counts.get(w, 0) + 1
    out = [WordFreq(word=k, count=v) for k, v in counts.items()]
    out.sort(key=lambda wf: -wf.count)
    return out


def main() -> None:
    text = "  Việt  Nam  Việt   Nam Việt  Kodo "
    res = ",".join(f"{wf.word}:{wf.count}" for wf in word_freq(text))
    print(res)


if __name__ == "__main__":
    main()
