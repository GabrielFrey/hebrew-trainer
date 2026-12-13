#!/usr/bin/env python3
"""Second review round: example sentences and interface texts for ru / es / fr, interface texts for he.

  node --experimental-strip-types <dump>.mjs   # writes the flattened UI json used below (see --ui)
  python3 scripts/export_lang_review2.py --ui ui.json --out DIR [--sentences 250]

Sheets: `Предложения` (sourced example sentences, ids `s:<lesson>:<word>:example`, not for he) and `Интерфейс`
(ids `ui:<dotted key>`). Same columns as round one. Needs openpyxl. Read-only.
"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "apps" / "mobile" / "content" / "sourced-lessons.json"
LEVEL = {"beginner": "Alef", "elementary": "Bet", "intermediate": "Gimel", "upper": "Dalet"}
NAMES = {"ru": "Русский", "es": "Español", "fr": "Français", "he": "עברית"}


def flat(d, pre=""):
    for k, v in d.items():
        if isinstance(v, dict):
            yield from flat(v, f"{pre}{k}.")
        else:
            yield f"{pre}{k}", str(v)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ui", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--sentences", type=int, default=250)
    a = ap.parse_args()
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill

    ui = json.loads(Path(a.ui).read_text(encoding="utf8"))
    ui = {k: dict(flat(v)) for k, v in ui.items()}
    src = json.loads(SRC.read_text(encoding="utf8"))
    rng = random.Random(2026)
    pool = [(les, v) for les in src["lessons"] for v in les["vocabulary"] if v.get("example_he") and v.get("example_en") and v.get("freq_rank", 10**6) < 4000]
    picked = rng.sample(pool, min(a.sentences, len(pool)))
    picked.sort(key=lambda t: (list(LEVEL).index(t[0]["level"]), t[0]["slug"]))
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    def sheet(wb, title, head, rows, widths):
        ws = wb.create_sheet(title)
        ws.append(head)
        for c in ws[1]:
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = PatternFill("solid", fgColor="2F6B5E")
        for r in rows:
            ws.append(r)
        for col, w in zip("ABCDEFGH", widths):
            ws.column_dimensions[col].width = w
        for row in ws.iter_rows(min_row=2):
            for c in row:
                c.alignment = Alignment(wrap_text=True, vertical="top")
        ws.freeze_panes = "A2"

    for lang, name in NAMES.items():
        wb = openpyxl.Workbook()
        wb.remove(wb.active)
        if lang != "he":
            rows = [[f"s:{les['slug']}:{v.get('unpointed') or v.get('lemma')}:example", LEVEL[les["level"]], v["example_he"], v["example_en"], v.get(f"example_{lang}") or "", "", "", ""] for les, v in picked]
            sheet(wb, "Предложения", ["ID", "Level", "עברית", "English", f"{name} (сейчас)", "Вердикт", "Предложение", "Комментарий"], rows, (34, 10, 40, 40, 42, 12, 42, 30))
        rows = [[f"ui:{k}", ui["en"].get(k, ""), ui[lang].get(k, ""), "", "", ""] for k in ui["en"]]
        sheet(wb, "Интерфейс", ["ID", "English (опора)", f"{name} (сейчас)", "Вердикт", "Предложение", "Комментарий"], rows, (30, 44, 48, 12, 48, 30))
        ins = wb.create_sheet("Инструкция")
        for line in ("Вердикт: OK / Мелочь / Ошибка / Не понятно.", "Если Ошибка или Мелочь, впишите исправленный вариант в «Предложение».", "Интерфейс: {что-то} в фигурных скобках — подстановки, их менять нельзя.", "Для иврита: современный разговорный иврит Израиля, не библейский; проверьте направление и орфографию."):
            ins.append([line])
        ins.column_dimensions["A"].width = 100
        wb.save(out / f"review2-{lang}.xlsx")
    print(len(picked), "sentences,", len(ui["en"]), "ui strings ->", out)


if __name__ == "__main__":
    main()
