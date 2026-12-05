#!/usr/bin/env python3
"""Apply a native reviewer's Ukrainian corrections (the xlsx made by export_uk_review.py) to the content.

  python3 scripts/apply_uk_review.py reviewed.xlsx --dry-run   # list what would change, write nothing
  python3 scripts/apply_uk_review.py reviewed.xlsx             # apply and write the log
  python3 scripts/apply_uk_review.py --fix-translit            # drop stress accents in sourced transliterations

Needs openpyxl (pip install openpyxl). Only rows whose verdict is `правка`/`хибно` (or Помилка/Дрібниця)
with a non-empty `Пропозиція` are applied, and only to the Ukrainian field the row id points at:
  c:<item id>:<gloss|example|usage|lineN|replyN>   -> apps/mobile/content/curriculum.json
  s:<lesson slug>:<word>:<gloss|example>          -> apps/mobile/content/sourced-lessons.json
A proposal with no Cyrillic or with Russian-only letters (ы э ъ ё) is skipped and reported.
Every change is appended to content/review/uk/applied-log.tsv (id, before, after).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "apps" / "mobile" / "content"
CUR = CONTENT / "curriculum.json"
SRC = CONTENT / "sourced-lessons.json"
LOG = ROOT / "content" / "review" / "uk" / "applied-log.tsv"
CYR = re.compile(r"[Ѐ-ӿ]")
RU_ONLY = re.compile(r"[ыэъёЫЭЪЁ]")
APPLY = {"правка", "хибно", "помилка", "дрібниця", "русизм", "калька"}


def load(path: Path):
    raw = path.read_text(encoding="utf-8")
    return raw.endswith("\n"), json.loads(raw)


def dump(data, newline: bool) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ("\n" if newline else "")


def target(cur: dict, src_idx: dict, rid: str):
    """(container, key) of the Ukrainian string a row id points at, or None."""
    kind, _, rest = rid.partition(":")
    if kind == "c":
        item_id, _, field = rest.rpartition(":")
        it = cur["items"].get(item_id)
        if not it:
            return None
        if field == "gloss":
            return [(it, "uk")]
        if field == "example" and it.get("ex"):
            return [(it["ex"], "uk")]
        if field == "usage" and it.get("usage"):
            return [(it["usage"], "uk")]
        m = re.fullmatch(r"(line|reply)(\d+)", field)
        if m and it["t"] == "d":
            rows = it["lines" if m.group(1) == "line" else "replies"]
            i = int(m.group(2))
            return [(rows[i], "uk")] if i < len(rows) else None
        return None
    if kind == "s":
        slug, _, rest2 = rest.partition(":")
        word, _, field = rest2.rpartition(":")
        rows = src_idx.get((slug, word))
        if not rows:
            return None
        return [(r, "uk" if field == "gloss" else "example_uk") for r in rows]
    return None


def apply_review(xlsx: Path, dry: bool) -> None:
    import openpyxl

    rows = list(openpyxl.load_workbook(xlsx, read_only=True)["Переклади"].iter_rows(min_row=2, values_only=True))
    nl_cur, cur = load(CUR)
    nl_src, src = load(SRC)
    src_idx: dict = {}
    for les in src["lessons"]:
        for r in les["vocabulary"]:
            src_idx.setdefault((les["slug"], r.get("unpointed") or r.get("lemma")), []).append(r)
    done, skipped, same = [], [], 0
    for r in rows:
        rid, verdict, proposal = r[0], str(r[6] or "").strip().lower(), str(r[7] or "").strip()
        if verdict not in APPLY or not proposal:
            continue
        if not CYR.search(proposal) or RU_ONLY.search(proposal):
            skipped.append((rid, "bad proposal", proposal))
            continue
        spots = target(cur, src_idx, rid)
        if not spots:
            skipped.append((rid, "id not found", proposal))
            continue
        for box, key in spots:
            before = box.get(key, "")
            if before == proposal:
                same += 1
                continue
            box[key] = proposal
            done.append((rid, before, proposal))
    print(f"apply: {len(done)} changes, {same} already equal, {len(skipped)} skipped")
    for rid, why, p in skipped:
        print("  skipped", rid, why, p)
    if dry:
        for rid, b, a in done[:15]:
            print(f"  {rid}: {b!r} -> {a!r}")
        return
    CUR.write_text(dump(cur, nl_cur), encoding="utf-8")
    SRC.write_text(dump(src, nl_src), encoding="utf-8")
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        for rid, b, a in done:
            f.write(f"{rid}\t{b}\t{a}\n")
    print(f"written; log -> {LOG.relative_to(ROOT)}")


def fix_translit() -> None:
    nl, src = load(SRC)
    changed = 0
    for les in src["lessons"]:
        for r in les["vocabulary"]:
            for key in ("translit",):
                t = r.get(key)
                if not t:
                    continue
                new = "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn")
                new = unicodedata.normalize("NFC", new).replace("ch", "kh")
                if new != t:
                    r[key] = new
                    changed += 1
    SRC.write_text(dump(src, nl), encoding="utf-8")
    print(f"translit normalised in {changed} rows")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx", nargs="?")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--fix-translit", action="store_true")
    a = ap.parse_args()
    if a.fix_translit:
        fix_translit()
    elif a.xlsx:
        apply_review(Path(a.xlsx), a.dry_run)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
