#!/usr/bin/env python3
"""Export the complete translation of one language for a native reviewer: every text the app ships.

  python3 scripts/export_full_review.py --lang fr --ui ui.json --translit translit-fr.json --out DIR

Sheets: Слова (sourced), Примеры (sourced), Курс (words/slang/idioms), Курс примеры и пояснения, Диалоги,
Глаголы, Алфавит, Интерфейс. For he only the interface sheet. Transcription is the language-specific spelling the
app shows (`adaptTranslit`), precomputed in --translit ({latin: adapted}). Ids: `s:`/`c:` as in the earlier
rounds, `v:<verb id>`, `a:<letter id>:sound|example`, `ui:<key>`. Needs openpyxl. Read-only.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
C = ROOT / "apps" / "mobile" / "content"
LEVEL = {"beginner": "Alef", "elementary": "Bet", "intermediate": "Gimel", "upper": "Dalet"}
NAMES = {"en": "English", "ru": "Русский", "es": "Español", "fr": "Français", "he": "עברית"}


def flat(d, pre=""):
    for k, v in d.items():
        if isinstance(v, dict):
            yield from flat(v, f"{pre}{k}.")
        else:
            yield f"{pre}{k}", str(v)


def collect(lang: str, tr) -> dict[str, list]:
    src = json.loads((C / "sourced-lessons.json").read_text("utf8"))
    cur = json.loads((C / "curriculum.json").read_text("utf8"))
    verbs = json.loads((C / "verbs.json").read_text("utf8"))
    alpha = json.loads((C / "alphabet.json").read_text("utf8"))
    stage = {}
    for st in cur["stages"]:
        for les in st["lessons"]:
            for i in les["items"]:
                stage.setdefault(i, st["id"])
    S = {k: [] for k in ("Слова", "Примеры", "Курс слова", "Курс примеры", "Диалоги", "Глаголы", "Алфавит")}
    seen = set()
    for les in src["lessons"]:
        for v in les["vocabulary"]:
            key = v.get("unpointed") or v.get("lemma")
            S["Слова"].append([f"s:{les['slug']}:{key}:gloss", LEVEL.get(les["level"], ""), v.get("pointed") or v.get("lemma"), tr(v.get("translit")), v.get("en"), v.get(lang)])
            if v.get("example_he"):
                S["Примеры"].append([f"s:{les['slug']}:{key}:example", LEVEL.get(les["level"], ""), v["example_he"], "", v.get("example_en"), v.get(f"example_{lang}")])
    for iid, it in cur["items"].items():
        t, lv = it["t"], stage.get(iid, "")
        if t in "wsi":
            S["Курс слова"].append([f"c:{iid}:gloss", lv, it.get("p"), tr(it.get("tr")), it.get("en"), it.get(lang)])
            ex = it.get("ex") or {}
            if ex.get("en"):
                S["Курс примеры"].append([f"c:{iid}:example", lv, ex.get("p"), tr(ex.get("tr")), ex["en"], ex.get(lang)])
            for k in ("usage", "lit"):
                if isinstance(it.get(k), dict) and it[k].get("en"):
                    S["Курс примеры"].append([f"c:{iid}:{k}", lv, it.get("p"), "", it[k]["en"], it[k].get(lang)])
        elif t == "d":
            title = it.get("title") or {}
            S["Диалоги"].append([f"c:{iid}:title", lv, "", "", title.get("en"), title.get(lang)])
            for i, ln in enumerate(it["lines"]):
                S["Диалоги"].append([f"c:{iid}:line{i}", lv, ln.get("p"), tr(ln.get("tr")), ln.get("en"), ln.get(lang)])
            for i, rp in enumerate(it["replies"]):
                S["Диалоги"].append([f"c:{iid}:reply{i}", lv, rp.get("p"), tr(rp.get("tr")), rp.get("en"), rp.get(lang)])
    for n, p in enumerate(verbs["paradigms"]):
        g = p.get("gloss") or {}
        S["Глаголы"].append([f"v:{p.get('id') or p.get('infinitive') or n}:gloss", p.get("level") or "", p.get("infinitive_pointed") or g.get("he"), "", g.get("en"), g.get(lang)])
    for l in alpha["letters"]:
        S["Алфавит"].append([f"a:{l['id']}:sound", "", l["glyph"] + " " + l.get("name_he", ""), tr(l.get("translit")), l["sound"].get("en"), l["sound"].get(lang)])
        ex = l.get("example") or {}
        if ex:
            S["Алфавит"].append([f"a:{l['id']}:example", "", ex.get("he"), tr(ex.get("translit")), ex["gloss"].get("en"), ex["gloss"].get(lang)])
    return S


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", required=True, choices=list(NAMES))
    ap.add_argument("--ui", required=True)
    ap.add_argument("--translit")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill

    adapted = json.loads(Path(a.translit).read_text("utf8")) if a.translit else {}
    tr = lambda s: adapted.get(s, s) if s else ""  # noqa: E731
    name = NAMES[a.lang]
    ui = {k: dict(flat(v)) for k, v in json.loads(Path(a.ui).read_text("utf8")).items()}
    sheets = {} if a.lang == "he" else collect(a.lang, tr)
    if a.lang == "en":  # English is the source language: no separate reference column, transcription as stored
        for rows in sheets.values():
            for r in rows:
                r[4] = ""
    sheets["Интерфейс"] = [[f"ui:{k}", "", "", "", "" if a.lang == "en" else ui["en"].get(k, ""), ui[a.lang].get(k, "")] for k in ui["en"]]
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    head = ["ID", "Level", "עברית", "Транскрипция" if a.lang != "he" else "—", "English (опора)" if a.lang != "en" else "—", f"{name} (сейчас)", "Вердикт", "Предложение", "Комментарий"]
    for title, rows in sheets.items():
        ws = wb.create_sheet(title)
        ws.append(head)
        for c in ws[1]:
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = PatternFill("solid", fgColor="2F6B5E")
        for r in rows:
            ws.append([("" if x is None else x) for x in r] + ["", "", ""])
        for col, w in zip("ABCDEFGHI", (30, 10, 30, 20, 40, 44, 12, 44, 30)):
            ws.column_dimensions[col].width = w
        ws.freeze_panes = "A2"
    ins = wb.create_sheet("Инструкция")
    for line in ("Вердикт: OK / Мелочь / Ошибка / Не понятно. Исправление впишите в «Предложение».", "Переводите по ивриту (колонка C); English дан как опора и может быть неточен.", "Глосса: одна часть речи и одна форма на статью, как в словаре.", "Транскрипция показана так, как её увидит ученик; проверьте, читается ли она верно.", "В тексте интерфейса {что-то} в фигурных скобках менять нельзя."):
        ins.append([line])
    ins.column_dimensions["A"].width = 110
    Path(a.out).mkdir(parents=True, exist_ok=True)
    wb.save(Path(a.out) / f"full-{a.lang}.xlsx")
    print(a.lang, {k: len(v) for k, v in sheets.items()})


if __name__ == "__main__":
    main()
