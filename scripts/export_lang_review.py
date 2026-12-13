#!/usr/bin/env python3
"""Export the core vocabulary with its ru / es / fr translation for a native reviewer (one xlsx per language).

  python3 scripts/export_lang_review.py --out DIR [--sourced 400] [--curriculum 100]

Rows are the most frequent sourced words (lowest freq_rank, one row per spelling) plus a slice of curriculum words.
Ids match export_uk_review.py (`s:<lesson>:<word>:gloss`, `c:<item>:gloss`) so corrections can be applied the same way.
Needs openpyxl. Read-only: nothing in the app content changes.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "apps" / "mobile" / "content"
NAMES = {"ru": "Русский", "es": "Español", "fr": "Français"}
LEVEL = {"beginner": "Alef", "elementary": "Bet", "intermediate": "Gimel", "upper": "Dalet"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--sourced", type=int, default=400)
    ap.add_argument("--curriculum", type=int, default=100)
    a = ap.parse_args()
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill

    src = json.loads((CONTENT / "sourced-lessons.json").read_text(encoding="utf8"))
    cur = json.loads((CONTENT / "curriculum.json").read_text(encoding="utf8"))
    rows, seen = [], set()
    ranked = []
    for les in src["lessons"]:
        for v in les["vocabulary"]:
            ranked.append((int(v.get("freq_rank") or 10**6), les, v))
    ranked.sort(key=lambda t: t[0])
    for rank, les, v in ranked:
        key = v.get("unpointed") or v.get("lemma")
        if key in seen:
            continue
        seen.add(key)
        rows.append((f"s:{les['slug']}:{key}:gloss", LEVEL.get(les["level"], ""), v.get("pointed") or v.get("lemma"), v.get("translit") or "", v.get("en"), v))
        if len([r for r in rows if r[0].startswith("s:")]) >= a.sourced:
            break
    n = 0
    for iid, it in cur["items"].items():
        if it["t"] == "w" and it.get("en") and it.get("p") and it["p"] not in seen:
            seen.add(it["p"])
            rows.append((f"c:{iid}:gloss", "curriculum", it["p"], it.get("tr") or "", it["en"], it))
            n += 1
            if n >= a.curriculum:
                break
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    head = ["ID", "Рівень / Level", "עברית", "Транскрипция", "English", "Перевод (сейчас)", "Вердикт", "Предложение", "Комментарий"]
    for lang, name in NAMES.items():
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Переводы"
        ws.append(head)
        for c in ws[1]:
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = PatternFill("solid", fgColor="2F6B5E")
        for rid, level, he, tr, en, rec in rows:
            ws.append([rid, level, he, tr, en, rec.get(lang) or "", "", "", ""])
        for col, w in zip("ABCDEFGHI", (30, 12, 16, 16, 30, 34, 12, 34, 30)):
            ws.column_dimensions[col].width = w
        for row in ws.iter_rows(min_row=2):
            for c in row:
                c.alignment = Alignment(wrap_text=True, vertical="top")
            row[2].font = Font(size=16)
        ws.freeze_panes = "A2"
        ws2 = wb.create_sheet("Инструкция")
        for line in ("Вердикт: OK / Мелочь / Ошибка / Не понятно.", "Если Ошибка или Мелочь, впишите исправленный вариант в «Предложение».", "Проверяйте: точность смысла, естественность, род, регистр, орфографию.", "Смысл ориентир: ивритское слово; English дан как опорный перевод и может быть неточным."):
            ws2.append([line])
        ws2.column_dimensions["A"].width = 100
        wb.save(out / f"review-{lang}.xlsx")
    print(len(rows), "rows ->", out)


if __name__ == "__main__":
    main()
