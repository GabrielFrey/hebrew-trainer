#!/usr/bin/env python3
"""Re-spread the sourced dictionary words over Alef..Dalet by difficulty, keeping every lesson slug, title and size.

  python3 scripts/rebalance_levels.py --stats    # difficulty profile per level, nothing written
  python3 scripts/rebalance_levels.py            # rewrite apps/mobile/content/sourced-lessons.json

Run after scripts/apply_lesson_review.py, which tags every row with its review key (`rk`).
The main key is the reviewed difficulty (1 Alef .. 4 Dalet, 5 rare or literary), from
docs/lesson-review/data/level-ratings-*.tsv, corrected by level-overrides.tsv. A future-tense card counts a step
harder and, like a construct form, never goes below Gimel. Frequency, length, example length and binyan order words inside one step.
The easy words do not fill 300 Alef lessons, so the last 200 Alef slugs are taught at the start of Bet; no slug changes.
Lessons keep exactly 4 words with distinct English and Russian glosses; a spelling is taught once per level.
Row content is never edited.
"""
from __future__ import annotations

import argparse
import collections
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "apps" / "mobile" / "content" / "sourced-lessons.json"
DATA = ROOT / "docs" / "lesson-review" / "data"
LEVELS = ["beginner", "elementary", "intermediate", "upper"]
ALEF_LESSONS = 100
TITLES = {
    "beginner": {"en": "Alef", "ru": "Алеф", "he": "אלף", "uk": "Алеф", "es": "Álef", "fr": "Alef"},
    "elementary": {"en": "Bet", "ru": "Бет", "he": "בית", "uk": "Бет", "es": "Bet", "fr": "Bet"},
}
BINYAN = {"paal": 0.0, "nifal": 0.4, "piel": 0.35, "hifil": 0.45, "hitpael": 0.45, "pual": 0.8, "hufal": 0.8}


def ratings() -> dict[str, int]:
    out: dict[str, int] = {}
    for code, letter in zip("abcd", "ABGD"):
        for item in (DATA / f"level-ratings-{code}.tsv").read_text().split():
            lesson, digits = item.split(":")
            for i, ch in enumerate(digits, 1):
                out[f"{letter}{lesson}.{i}"] = int(ch)
    for line in (DATA / "level-overrides.tsv").read_text().split("\n"):
        if line and not line.startswith("#"):
            level, *keys = line.split()
            out.update({key: int(level) for key in keys})
    return out


def within(v: dict) -> float:
    """Order inside one difficulty step."""
    rank = min(int(v.get("freq_rank") or 100000), 100000)
    s = math.log10(max(rank, 1))
    s += 0.12 * len(v.get("unpointed") or v.get("lemma") or "")
    s += 0.05 * min(len((v.get("example_he") or "").split()), 14)
    s += BINYAN.get(v.get("binyan") or "", 0.0)
    if v.get("construction"):
        s += 0.3
    return s


def step(v: dict, rated: dict[str, int]) -> float:
    level = rated[v["rk"]]
    if v.get("tense") == "future":
        level = max(level + 1, 3)
    if v.get("construction"):  # construct forms are not for Alef
        level = max(level, 3)
    # Alef cards are dictionary forms in the four everyday binyanim (docs/level-check/01-frames.md)
    if v.get("binyan") in ("nifal", "pual", "hufal"):
        level = max(level, 3)
    elif v.get("tense") in ("past", "present"):
        level = max(level, 2.5)  # only fills the end of Alef once the easy dictionary words run out
    return level


def glosses(v: dict) -> tuple[str, str]:
    return str(v.get("en", "")).strip().lower(), str(v.get("ru", "")).strip().lower()


def clash(v: dict, others: list[dict]) -> bool:
    en, ru = glosses(v)
    return any(glosses(o)[0] == en or glosses(o)[1] == ru for o in others)


def profile(lessons: list[dict], rated: dict[str, int]) -> None:
    for lv in LEVELS:
        vs = [v for l in lessons if l["level"] == lv for v in l["vocabulary"]]
        c = collections.Counter(rated[v["rk"]] for v in vs)
        ranks = sorted(min(int(v.get("freq_rank") or 100000), 100000) for v in vs)
        print(f"{lv:12} n={len(vs):4} by difficulty {dict(sorted(c.items()))} median rank={ranks[len(ranks) // 2]}")


def resize(data: dict) -> None:
    """Keep ALEF_LESSONS lessons in Alef, hand the rest to the head of Bet, renumber both titles."""
    lessons = data["lessons"]
    alef = [l for l in lessons if l["level"] == "beginner"]
    for lesson in alef[ALEF_LESSONS:]:
        lesson["level"] = "elementary"
    # removed cards leave fewer words: the last Dalet lessons go, a remainder rides along as a fifth word
    words = sum(len(l["vocabulary"]) for l in lessons)
    for lesson in reversed([l for l in lessons if l["level"] == LEVELS[-1]][words // 4 - sum(l["level"] != LEVELS[-1] for l in lessons):]):
        lesson_words = lesson["vocabulary"]
        lessons.remove(lesson)
        lessons[0]["vocabulary"] = lessons[0]["vocabulary"] + lesson_words  # respread below
    for level, name in TITLES.items():
        for n, lesson in enumerate((l for l in lessons if l["level"] == level), 1):
            lesson["title"] = {lang: f"{label} · {n}" for lang, label in name.items()}
    data["counts"] = {lv: sum(1 for l in lessons if l["level"] == lv) for lv in LEVELS}


def rich(v: dict) -> bool:
    return v.get("tense") in ("future", "present") or bool(v.get("example_he"))


def enrich(groups: list[list[dict]]) -> None:
    """Every Bet lesson needs a word with an example or a verb form: trade with the nearest lesson that has two."""
    for n, group in enumerate(groups):
        if any(map(rich, group)):
            continue
        for m in sorted(range(len(groups)), key=lambda m: abs(m - n)):
            other = groups[m]
            if sum(map(rich, other)) < 2:
                continue
            swap = next(((i, k) for k, w in enumerate(other) if rich(w)
                         for i, v in enumerate(group)
                         if not clash(w, group[:i] + group[i + 1:]) and not clash(v, other[:k] + other[k + 1:])), None)
            if swap:
                i, k = swap
                group[i], other[k] = other[k], group[i]
                break
        else:
            raise SystemExit(f"Bet lesson {n + 1} has no example")


def spread(lessons: list[dict], rated: dict[str, int]) -> None:
    rest = sorted((v for l in lessons for v in l["vocabulary"]), key=lambda v: (step(v, rated), within(v), v["rk"]))
    levels = []
    for lv in LEVELS:
        shells = [l for l in lessons if l["level"] == lv]
        size = len(rest) if lv == LEVELS[-1] else 4 * len(shells)
        words: list[dict] = []
        seen: set[str] = set()
        for v in list(rest):
            if len(words) == size:
                break
            if v["unpointed"] not in seen or lv == LEVELS[-1]:
                words.append(v)
                seen.add(v["unpointed"])
                rest.remove(v)
        levels.append((shells, words))
    assert not rest, len(rest)

    # the last level takes what is left: trade a repeated spelling for the hardest word of the level below
    (_, low), (_, top) = levels[-2], levels[-1]
    spellings = collections.Counter(v["unpointed"] for v in top)
    for i, v in enumerate(top):
        if spellings[v["unpointed"]] < 2:
            continue
        for j in range(len(low) - 1, -1, -1):
            w = low[j]
            if w["unpointed"] not in spellings and all(x["unpointed"] != v["unpointed"] for x in low):
                spellings[v["unpointed"]] -= 1
                spellings[w["unpointed"]] += 1
                top[i], low[j] = w, v
                break
        else:
            raise SystemExit(f"cannot place {v['unpointed']} once")

    for shells, words in levels:
        queue = list(words)
        groups: list[list[dict]] = []
        for _ in shells:
            group: list[dict] = []
            for v in list(queue):
                if not clash(v, group):
                    group.append(v)
                    queue.remove(v)
                    if len(group) == 4:
                        break
            groups.append(group)
        # words whose gloss met its twin: swap them into an earlier lesson
        for group in groups:
            while len(group) < 4:
                v = queue.pop(0)
                if not clash(v, group):
                    group.append(v)
                    continue
                for other in reversed(groups):
                    k = next((k for k, w in enumerate(other)
                              if other is not group and not clash(w, group)
                              and not clash(v, other[:k] + other[k + 1:])), None)
                    if k is not None:
                        group.append(other[k])
                        other[k] = v
                        break
                else:
                    raise SystemExit(f"cannot place {v['unpointed']}")
        for v in queue:  # the remainder of a total that does not divide by four
            group = next(g for g in reversed(groups) if len(g) == 4 and not clash(v, g))
            group.append(v)
        if shells[0]["level"] == "elementary":
            enrich(groups)
        for shell, group in zip(shells, groups):
            shell["vocabulary"] = group


def spread_curriculum(write: bool) -> None:
    """Same idea for the three vocabulary stages: easiest words first. Themed lessons and dialogues stay."""
    path = ROOT / "apps" / "mobile" / "content" / "curriculum.json"
    raw = path.read_text(encoding="utf-8")
    data = json.loads(raw)
    items = data["items"]
    flags = json.loads((DATA / "level-curriculum.json").read_text(encoding="utf-8"))
    rated = {row[1]: int(row[5]) for stage in ("upper", "advanced", "fluent") for row in flags[stage][0]}
    default = {"upper": 2, "advanced": 3, "fluent": 4}
    saved = DATA / "curriculum-order.json"  # the order before the first run keeps re-runs stable
    lessons = [(st["id"], l) for st in data["stages"] if st["id"] in default for l in st["lessons"]
               if l["kind"] == "words" and l["title"]["en"].startswith("Core words")]
    if saved.exists():
        order = json.loads(saved.read_text(encoding="utf-8"))
    else:
        order = [[i, rated.get(i, default[stage])] for stage, l in lessons for i in l["items"]]
        if write:
            saved.write_text(json.dumps(order, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    queue = [i for i, _ in sorted(order, key=lambda pair: pair[1])]
    assert len(queue) == sum(len(l["items"]) for _, l in lessons)
    groups: list[list[str]] = []
    pool = list(queue)
    for _, lesson in lessons:
        group: list[str] = []
        for i in list(pool):
            if len(group) == len(lesson["items"]):
                break
            if not clash(as_row(items[i]), [as_row(items[j]) for j in group]):
                group.append(i)
                pool.remove(i)
        groups.append(group)
    for (_, lesson), group in zip(lessons, groups):
        while len(group) < len(lesson["items"]):
            group.append(pool.pop(0))
        lesson["items"] = group
    for stage in default:
        c = collections.Counter(dict(order)[i] for s, l in lessons if s == stage for i in l["items"])
        print(f"{stage:10} words in lessons by difficulty {dict(sorted(c.items()))}")
    if write:
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ("\n" if raw.endswith("\n") else ""), encoding="utf-8")


def as_row(item: dict) -> dict:
    return {"en": item.get("en"), "ru": item.get("ru")}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stats", action="store_true")
    a = ap.parse_args()
    raw = SRC.read_text(encoding="utf-8")
    data = json.loads(raw)
    lessons = data["lessons"]
    rated = ratings()
    profile(lessons, rated)
    if a.stats:
        spread_curriculum(write=False)
        return
    resize(data)
    spread(lessons, rated)
    print("--- after")
    profile(lessons, rated)
    SRC.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ("\n" if raw.endswith("\n") else ""), encoding="utf-8")
    spread_curriculum(write=True)
    print("written")


if __name__ == "__main__":
    main()
