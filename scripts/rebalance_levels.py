#!/usr/bin/env python3
"""Re-spread the sourced dictionary words over Alef..Dalet by difficulty, keeping every lesson slug, title and size.

  python3 scripts/rebalance_levels.py --stats    # difficulty profile per level, nothing written
  python3 scripts/rebalance_levels.py            # rewrite apps/mobile/content/sourced-lessons.json

The importer cut levels by grammatical form (Alef past, Bet pa'al, Gimel rare derived futures, Dalet construct nouns),
so Gimel ended up with the rarest words and Dalet with common nouns. Here the level follows one score:
log10(frequency rank) + length + example length + binyan and tense penalties + construct state.
Lessons keep exactly 4 words with distinct English glosses. Row content (translations, examples) is never edited.
"""
from __future__ import annotations

import argparse
import json
import math
import statistics as st
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "apps" / "mobile" / "content" / "sourced-lessons.json"
LEVELS = ["beginner", "elementary", "intermediate", "upper"]
BINYAN = {"paal": 0.0, "nifal": 0.4, "piel": 0.35, "hifil": 0.45, "hitpael": 0.45, "pual": 0.8, "hufal": 0.8}
TENSE = {"past": 0.0, "present": 0.1, "future": 0.3}


def score(v: dict) -> float:
    rank = min(int(v.get("freq_rank") or 100000), 100000)
    ex = len((v.get("example_he") or "").split())
    s = math.log10(max(rank, 1))
    s += 0.12 * len(v.get("unpointed") or v.get("lemma") or "")
    s += 0.05 * min(ex, 14)
    s += BINYAN.get(v.get("binyan") or "", 0.0)
    s += TENSE.get(v.get("tense") or "", 0.0)
    if v.get("construction"):
        s += 0.3
    if v.get("tense") == "past":
        s -= 100  # the course teaches past-tense forms first and only in Alef (see lesson-engine.test.ts)
    return s


def profile(lessons: list[dict]) -> None:
    for lv in LEVELS:
        vs = [v for l in lessons if l["level"] == lv for v in l["vocabulary"]]
        r = sorted(min(int(v.get("freq_rank") or 100000), 100000) for v in vs)
        score_of = lambda v: score(v) + (100 if v.get("tense") == "past" else 0)  # noqa: E731
        ex = [len((v.get("example_he") or "").split()) for v in vs]
        print(f"{lv:12} n={len(vs):4} score={st.mean(map(score_of, vs)):.2f} median rank={r[len(r) // 2]:6} avg len={st.mean(len(v.get('unpointed') or '') for v in vs):.1f} ex words={st.mean(ex):.1f}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stats", action="store_true")
    a = ap.parse_args()
    raw = SRC.read_text(encoding="utf-8")
    data = json.loads(raw)
    lessons = data["lessons"]
    profile(lessons)
    if a.stats:
        return
    pool = [(score(v), i, v) for i, v in enumerate(v for l in lessons for v in l["vocabulary"])]
    pool.sort(key=lambda t: (t[0], t[1]))
    rest = [v for _, _, v in pool]
    for lv in LEVELS:
        shells = [l for l in lessons if l["level"] == lv]
        level_words: set[str] = set()
        for les in shells:
            pick: list[dict] = []
            seen: set[str] = set()
            for v in list(rest):
                g = str(v.get("en", "")).lower()
                u = str(v.get("unpointed"))
                if u in level_words and lv != LEVELS[-1]:
                    continue  # one spelling is taught once per level
                if g in seen and len(rest) > 4 - len(pick):
                    continue
                pick.append(v)
                seen.add(g)
                level_words.add(u)
                rest.remove(v)
                if len(pick) == 4:
                    break
            les["vocabulary"] = pick
    assert not rest, len(rest)
    print("--- after")
    profile(lessons)
    SRC.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ("\n" if raw.endswith("\n") else ""), encoding="utf-8")
    print("written")


if __name__ == "__main__":
    main()
