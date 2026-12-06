#!/usr/bin/env python3
"""Apply the corrections of a full-translation review (xlsx from export_full_review.py) for one language.

  python3 scripts/apply_full_review.py full-fr-reviewed.xlsx --lang fr --dry-run
  python3 scripts/apply_full_review.py full-fr-reviewed.xlsx --lang fr

Rows with verdict Ошибка/Мелочь and a non-empty `Предложение` are written to the field their id points at:
  s:<lesson>:<word>:gloss|example  sourced-lessons.json      c:<item>:gloss|example|usage|lit|title|lineN|replyN  curriculum.json
  v:<verb id>:gloss  verbs.json     a:<letter>:sound|example  alphabet.json     ui:<dotted key>  packages/i18n/src/<lang>.ts
Proposals are checked first: script of the language, same {placeholders} for ui texts. Changes are logged to
content/review/langs/applied-log.tsv (lang, id, before, after).
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
C = ROOT / "apps" / "mobile" / "content"
I18N = ROOT / "packages" / "i18n" / "src"
LOG = ROOT / "content" / "review" / "langs" / "applied-log.tsv"
CYR = re.compile(r"[Ѐ-ӿ]")
HEB = re.compile(r"[א-ת]")
APPLY = {"ошибка", "мелочь"}
PH = re.compile(r"\{[^}]+\}")


def load(p: Path):
    raw = p.read_text(encoding="utf-8")
    return raw.endswith("\n"), json.loads(raw)


def dump(d, nl: bool) -> str:
    return json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ("\n" if nl else "")


def ui_lines(lines: list[str]):
    """Yield (dotted key, line index, indent, last key) for every `key: "string",` leaf."""
    stack: list[str] = []
    for i, line in enumerate(lines):
        s = line.strip()
        m = re.match(r"^([A-Za-z0-9_]+): \{$", s)
        if m:
            stack.append(m.group(1))
        elif s.startswith("export const"):
            stack = []
        elif s in ("},", "}"):
            if stack:
                stack.pop()
        else:
            leaf = re.match(r'^([A-Za-z0-9_]+): ".*",?$', s)
            if leaf:
                yield ".".join(stack + [leaf.group(1)]), i, line[: len(line) - len(line.lstrip())], leaf.group(1)


def run(xlsx: Path, lang: str, dry: bool) -> None:
    import openpyxl

    wb = openpyxl.load_workbook(xlsx, read_only=True)
    rows = [r for n in wb.sheetnames if n not in ("Инструкция", "Сводка") for r in wb[n].iter_rows(min_row=2, values_only=True)]
    nl_s, src = load(C / "sourced-lessons.json")
    nl_c, cur = load(C / "curriculum.json")
    nl_v, verbs = load(C / "verbs.json")
    nl_a, alpha = load(C / "alphabet.json")
    s_idx: dict = {}
    for les in src["lessons"]:
        for r in les["vocabulary"]:
            s_idx.setdefault((les["slug"], r.get("unpointed") or r.get("lemma")), []).append(r)
    v_idx = {str(p.get("id") or p.get("infinitive") or n): p for n, p in enumerate(verbs["paradigms"])}
    a_idx = {l["id"]: l for l in alpha["letters"]}
    ui_path = I18N / f"{lang}.ts"
    ui_text = ui_path.read_text(encoding="utf-8")
    ui_src = ui_text.split("\n")
    ui_map = {k: (i, ind, key) for k, i, ind, key in ui_lines(ui_src)}
    ui_cur = {}
    for k, (i, ind, key) in ui_map.items():
        ui_cur[k] = json.loads(re.match(r'^[A-Za-z0-9_]+: (".*?"),?$', ui_src[i].strip()).group(1)) if True else ""
    done, skipped = [], []

    def put(box, key, rid, text):
        before = box.get(key, "")
        if before != text:
            box[key] = text
            done.append((rid, before, text))

    for r in rows:
        rid, verdict = r[0], str(r[6] or "").strip().lower()
        text = str(r[7] or "").strip()
        if verdict not in APPLY or not text:
            continue
        bad = None
        if lang == "ru" and not CYR.search(text) and not re.search(r"[A-Za-z]{3}", text):
            bad = "script"
        if lang in ("es", "fr", "en") and CYR.search(text):
            bad = "cyrillic"
        if lang == "he" and not HEB.search(text) and "Biti" not in text:
            bad = "script"
        kind, _, rest = rid.partition(":")
        if bad:
            skipped.append((rid, bad, text))
            continue
        if kind == "ui":
            if rest not in ui_map:
                skipped.append((rid, "ui key not found", text))
            elif sorted(PH.findall(text)) != sorted(PH.findall(ui_cur[rest])):
                skipped.append((rid, "placeholders differ", text))
            elif ui_cur[rest] != text:
                i, ind, key = ui_map[rest]
                done.append((rid, ui_cur[rest], text))
                ui_src[i] = f'{ind}{key}: {json.dumps(text, ensure_ascii=False)},'
            continue
        field = rest.rpartition(":")[2]
        head = rest.rpartition(":")[0]
        if kind == "s":
            slug, _, word = head.partition(":")
            for box in s_idx.get((slug, word), []) or []:
                put(box, lang if field == "gloss" else f"example_{lang}", rid, text)
            if not s_idx.get((slug, word)):
                skipped.append((rid, "not found", text))
        elif kind == "c":
            it = cur["items"].get(head)
            if not it:
                skipped.append((rid, "not found", text))
                continue
            m = re.fullmatch(r"(line|reply)(\d+)", field)
            if field == "gloss":
                put(it, lang, rid, text)
            elif field == "example" and it.get("ex"):
                put(it["ex"], lang, rid, text)
            elif field in ("usage", "lit", "title") and isinstance(it.get(field), dict):
                put(it[field], lang, rid, text)
            elif m and it["t"] == "d":
                seq = it["lines" if m.group(1) == "line" else "replies"]
                put(seq[int(m.group(2))], lang, rid, text)
            else:
                skipped.append((rid, "field not found", text))
        elif kind == "v":
            p = v_idx.get(head)
            if p:
                put(p["gloss"], lang, rid, text)
            else:
                skipped.append((rid, "not found", text))
        elif kind == "a":
            l = a_idx.get(head)
            if l and field == "sound":
                put(l["sound"], lang, rid, text)
            elif l and field == "example":
                put(l["example"]["gloss"], lang, rid, text)
            else:
                skipped.append((rid, "not found", text))
        else:
            skipped.append((rid, "unknown id", text))
    by_kind: dict = {}
    for rid, _, _ in done:
        by_kind[rid.split(":")[0]] = by_kind.get(rid.split(":")[0], 0) + 1
    print(f"{lang}: {len(done)} changes {by_kind}, {len(skipped)} skipped")
    for s in skipped:
        print("  skipped", s)
    if dry:
        return
    (C / "sourced-lessons.json").write_text(dump(src, nl_s), encoding="utf-8")
    (C / "curriculum.json").write_text(dump(cur, nl_c), encoding="utf-8")
    (C / "verbs.json").write_text(dump(verbs, nl_v), encoding="utf-8")
    (C / "alphabet.json").write_text(dump(alpha, nl_a), encoding="utf-8")
    ui_path.write_text("\n".join(ui_src), encoding="utf-8")
    with LOG.open("a", encoding="utf-8") as f:
        for rid, b, a in done:
            f.write(f"{lang}\t{rid}\t{b}\t{a}\n")
    print("written")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx")
    ap.add_argument("--lang", required=True, choices=["en", "ru", "es", "fr", "he"])
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    run(Path(a.xlsx), a.lang, a.dry_run)
