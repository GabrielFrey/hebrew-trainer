#!/usr/bin/env python3
"""Export a stratified sample of Ukrainian translations for a native reviewer.

  python3 scripts/export_uk_review.py            # writes content/review/uk/uk-review-sample.csv
  python3 scripts/export_uk_review.py --size 800 --seed 7

One row per translated text. The reviewer fills `Вердикт` (OK / Дрібниця / Помилка / Незрозуміло),
`Пропозиція` and `Коментар`. `Контрольний = так` rows are meant to go to two reviewers.
Row ids are stable (`c:<item>:<field>`, `s:<lesson>:<word>:<field>`) so a later import can find them.
Read-only: nothing in the app content is changed.
"""
from __future__ import annotations

import argparse
import csv
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "apps" / "mobile" / "content"
OUT = ROOT / "content" / "review" / "uk" / "uk-review-sample.csv"
OUT_RECHECK = OUT.with_name("uk-review-recheck.csv")

LEVEL_NAME = {"beginner": "алеф", "elementary": "бет", "intermediate": "гімель", "upper": "далет"}
HEAD = ["ID", "Рівень", "Тип", "Іврит", "Транскрипція", "English", "Русский", "Українська (зараз)", "Контрольний", "Вердикт", "Пропозиція", "Коментар"]


SKIP: set[str] = set()


def take(rows: list, n: int, rng: random.Random, risky=None) -> list:
    """n rows; at least 60 % from the `risky` subset when one is given."""
    rows = [r for r in rows if (r[0] if isinstance(r[0], str) else r[0][0]) not in SKIP]
    if n >= len(rows):
        return list(rows)
    if not risky:
        return rng.sample(rows, n)
    risky_rows = [r for r in rows if risky(r)]
    rest = [r for r in rows if not risky(r)]
    k = min(len(risky_rows), round(n * 0.6))
    return rng.sample(risky_rows, k) + rng.sample(rest, min(len(rest), n - k))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", type=int, default=1500)
    ap.add_argument("--seed", type=int, default=2026)
    ap.add_argument("--glosses-only", action="store_true", help="words and slang only, skipping rows a reviewer already saw (re-check round)")
    args = ap.parse_args()
    rng = random.Random(args.seed)
    go = args.glosses_only
    scale = args.size / (790 if go else 1500)
    seen_ids = set((OUT.parent / "reviewed-ids.txt").read_text(encoding="utf8").split()) if go else set()
    SKIP.update(seen_ids)

    cur = json.loads((CONTENT / "curriculum.json").read_text(encoding="utf8"))
    src = json.loads((CONTENT / "sourced-lessons.json").read_text(encoding="utf8"))
    stage_of: dict[str, str] = {}
    for st in cur["stages"]:
        for les in st["lessons"]:
            for iid in les["items"]:
                stage_of.setdefault(iid, st["id"])

    def row(rid, level, kind, he, tr, en, ru, uk):
        return [rid, level, kind, he, tr or "", en or "", ru or "", uk or ""]

    picked: list[list] = []

    # 1. Sourced dictionary words and example sentences, per level.
    for level, name in LEVEL_NAME.items():
        words, examples = [], []
        for les in src["lessons"]:
            if les["level"] != level:
                continue
            for r in les["vocabulary"]:
                base = f"s:{les['slug']}:{r.get('unpointed') or r.get('lemma')}"
                he = r.get("pointed") or r.get("lemma")
                if r.get("uk"):
                    words.append((row(f"{base}:gloss", name, "слово", he, r.get("translit"), r.get("en"), r.get("ru"), r["uk"]), r.get("ru_source") == "llm"))
                if r.get("example_uk"):
                    examples.append((row(f"{base}:example", name, "приклад", r.get("example_he"), "", r.get("example_en"), r.get("example_ru"), r["example_uk"]), r.get("ru_source") == "llm"))
        picked += [x[0] for x in take(words, round(130 * scale), rng, lambda x: x[1])]
        if not go:
            picked += [x[0] for x in take(examples, round(60 * scale), rng, lambda x: x[1])]

    # 2. Curriculum words, slang and idioms.
    words, w_ex, slang, s_ex, idioms, usage = [], [], [], [], [], []
    for iid, it in cur["items"].items():
        t = it["t"]
        if t not in "wsi":
            continue
        level = stage_of.get(iid, "")
        if it.get("uk"):
            r = row(f"c:{iid}:gloss", level, {"w": "слово", "s": "сленг", "i": "ідіома"}[t], it["p"], it.get("tr"), it.get("en"), it.get("ru"), it["uk"])
            {"w": words, "s": slang, "i": idioms}[t].append(r)
        ex = it.get("ex") or {}
        if ex.get("uk") and t in "ws":
            r = row(f"c:{iid}:example", level, "приклад", ex.get("p"), ex.get("tr"), ex.get("en"), ex.get("ru"), ex["uk"])
            (w_ex if t == "w" else s_ex).append(r)
        us = it.get("usage") or {}
        if us.get("uk") and t in "si":
            usage.append(row(f"c:{iid}:usage", level, "пояснення", it["he"], "", us.get("en"), us.get("ru"), us["uk"]))
    picked += take(words, round(120 * scale), rng)
    picked += take(slang, round(150 * scale), rng)
    if not go:
        picked += take(w_ex, round(80 * scale), rng)
        picked += take(s_ex, round(50 * scale), rng)
        picked += take(idioms, round(47 * scale), rng)
        picked += take(usage, round(53 * scale), rng)

    # 3. Dialogue lines and replies.
    lines = []
    for iid, it in cur["items"].items():
        if it["t"] != "d":
            continue
        level = stage_of.get(iid, "")
        title = (it.get("title") or {}).get("uk", "")
        for i, ln in enumerate(it["lines"]):
            if ln.get("uk"):
                lines.append(row(f"c:{iid}:line{i}", level, f"діалог: {title}", ln["p"], ln.get("tr"), ln.get("en"), ln.get("ru"), ln["uk"]))
        for i, rp in enumerate(it["replies"]):
            if rp.get("uk"):
                lines.append(row(f"c:{iid}:reply{i}", level, f"діалог: {title} (відповідь)", rp["p"], rp.get("tr"), rp.get("en"), rp.get("ru"), rp["uk"]))
    if not go:
        picked += take(lines, round(250 * scale), rng)

    seen, rows = set(), []
    for r in picked:
        if r[0] not in seen and r[0] not in seen_ids:
            seen.add(r[0])
            rows.append(r)
    control = {r[0] for r in rng.sample(rows, round(len(rows) * 0.05))}
    order = {"слово": 0, "приклад": 1, "сленг": 2, "ідіома": 3, "пояснення": 4}
    rows.sort(key=lambda r: (order.get(r[2], 5), r[2], r[1], r[0]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    dest = OUT_RECHECK if go else OUT
    with dest.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(HEAD)
        for r in rows:
            w.writerow(r + ["так" if r[0] in control else "ні", "", "", ""])
    kinds: dict[str, int] = {}
    for r in rows:
        kinds[r[2].split(":")[0]] = kinds.get(r[2].split(":")[0], 0) + 1
    print(f"{len(rows)} rows ({len(control)} control) -> {dest.relative_to(ROOT)}")
    print(kinds)


if __name__ == "__main__":
    main()
