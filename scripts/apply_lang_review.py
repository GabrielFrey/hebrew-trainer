#!/usr/bin/env python3
"""Apply a native reviewer's corrections for ru/es/fr (xlsx from export_lang_review.py) to the content.

  python3 scripts/apply_lang_review.py reviewed.xlsx --lang ru --dry-run
  python3 scripts/apply_lang_review.py reviewed.xlsx --lang ru

Rows with verdict Ошибка/Мелочь and a non-empty `Предложение` replace the gloss of that language. Ids are
`s:<lesson>:<word>:gloss` (sourced-lessons.json) and `c:<item>:gloss` (curriculum.json). Every change is logged to
content/review/langs/applied-log.tsv (lang, id, before, after).
"""
from __future__ import annotations

import argparse
import re
from pathlib import Path

import apply_uk_review as base

CYR = re.compile(r"[Ѐ-ӿ]")
APPLY = {"ошибка", "мелочь", "правка", "помилка", "дрібниця", "erreur", "error", "détail", "detalle"}
LOG = base.ROOT / "content" / "review" / "langs" / "applied-log.tsv"


def run(xlsx: Path, lang: str, dry: bool) -> None:
    import openpyxl

    rows = list(openpyxl.load_workbook(xlsx, read_only=True)["Переводы"].iter_rows(min_row=2, values_only=True))
    nl_c, cur = base.load(base.CUR)
    nl_s, src = base.load(base.SRC)
    idx: dict = {}
    for les in src["lessons"]:
        for r in les["vocabulary"]:
            idx.setdefault((les["slug"], r.get("unpointed") or r.get("lemma")), []).append(r)
    done, skipped = [], []
    for r in rows:
        rid, verdict, proposal = r[0], str(r[6] or "").strip().lower(), str(r[7] or "").strip()
        if verdict not in APPLY or not proposal:
            continue
        if (lang == "ru") != bool(CYR.search(proposal)):
            skipped.append((rid, "wrong script", proposal))
            continue
        kind, _, rest = rid.partition(":")
        if kind == "c":
            it = cur["items"].get(rest.rpartition(":")[0])
            spots = [it] if it else []
        else:
            slug, _, rest2 = rest.partition(":")
            spots = idx.get((slug, rest2.rpartition(":")[0]), [])
        if not spots:
            skipped.append((rid, "id not found", proposal))
            continue
        for box in spots:
            before = box.get(lang, "")
            if before != proposal:
                box[lang] = proposal
                done.append((rid, before, proposal))
    print(f"{len(done)} changes, {len(skipped)} skipped")
    for s in skipped:
        print("  skipped", s)
    for rid, b, a in done[:60]:
        print(f"  {rid.split(':')[-2][:14]}: {b!r} -> {a!r}")
    if dry:
        return
    base.CUR.write_text(base.dump(cur, nl_c), encoding="utf-8")
    base.SRC.write_text(base.dump(src, nl_s), encoding="utf-8")
    with LOG.open("a", encoding="utf-8") as f:
        for rid, b, a in done:
            f.write(f"{lang}\t{rid}\t{b}\t{a}\n")
    print("written")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx")
    ap.add_argument("--lang", required=True, choices=["ru", "es", "fr"])
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    run(Path(a.xlsx), a.lang, a.dry_run)
