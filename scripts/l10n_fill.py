#!/usr/bin/env python3
"""Find and fill missing translations in the bundled content (es, fr, uk, ru) without touching the schema.

  python3 scripts/l10n_fill.py --stats                       # coverage gaps per file and language
  python3 scripts/l10n_fill.py --export DIR [--batch 100]    # DIR/in-NNN.json for translators
  python3 scripts/l10n_fill.py --import DIR [--dry-run]      # validate DIR/out-NNN.json, write the missing keys
  python3 scripts/l10n_fill.py --check                       # exit 1 if any slot is still missing/empty

in-NNN.json:  [{"id", "kind": "g|s|n", "he", "en", "pos", "langs": ["es","fr"]}]
out-NNN.json: {"<id>": {"es": "...", "fr": "..."}}

Only missing keys are added; existing text is never overwritten. Slots (all optional keys next to en/ru):
  curriculum.json  item gloss, ex, usage, lit, dialogue title/lines/replies, verse note
  sourced-lessons.json  vocabulary es/fr/ru, example_es/example_fr/example_ru
  verbs.json  paradigms[].gloss;  alphabet.json  sound, example.gloss
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "apps" / "mobile" / "content"
FILES = {n: CONTENT / f"{n}.json" for n in ("curriculum", "sourced-lessons", "verbs", "alphabet", "published")}
CYR = re.compile(r"[Ѐ-ӿ]")
RU_ONLY = re.compile(r"[ыэъёЫЭЪЁ]")
# which languages each file must carry. ru/uk are filled where they already exist for the same record kind.
TARGETS = {"curriculum": ("uk", "es", "fr"), "sourced-lessons": ("ru", "es", "fr"), "verbs": ("uk", "es", "fr"), "alphabet": ("uk", "es", "fr"), "published": ("ru",)}


def load(p: Path):
    raw = p.read_text(encoding="utf-8")
    return raw.endswith("\n"), json.loads(raw)


def dump(d, nl: bool) -> str:
    return json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ("\n" if nl else "")


def slots(file: str, data: dict):
    """Yield (container, key_for_lang, kind, he, en, pos) for every translatable text."""
    flat = lambda lang: lang  # noqa: E731
    if file == "curriculum":
        for it in data["items"].values():
            t = it["t"]
            if t in "wsi" and it.get("en"):
                yield it, flat, "g", it.get("p", ""), it["en"], it.get("pos") or ""
            if t in "wsi" and it.get("ex") and it["ex"].get("en"):
                yield it["ex"], flat, "s", it["ex"].get("p", ""), it["ex"]["en"], ""
            for k in ("usage", "lit"):
                if isinstance(it.get(k), dict) and it[k].get("en"):
                    yield it[k], flat, "n", it.get("he", ""), it[k]["en"], ""
            if t == "d":
                if isinstance(it.get("title"), dict) and it["title"].get("en"):
                    yield it["title"], flat, "n", "", it["title"]["en"], ""
                for row in it["lines"] + it["replies"]:
                    if row.get("en"):
                        yield row, flat, "s", row.get("p", ""), row["en"], ""
            if t == "v" and isinstance(it.get("note"), dict) and it["note"].get("en"):
                yield it["note"], flat, "n", "", it["note"]["en"], ""
    elif file == "sourced-lessons":
        for les in data["lessons"]:
            for v in les["vocabulary"]:
                if v.get("en"):
                    yield v, flat, "g", v.get("pointed") or v.get("lemma", ""), v["en"], f"{v.get('pos') or ''} {v.get('tense') or ''}".strip()
                if v.get("example_he") and v.get("example_en"):
                    yield v, (lambda lang: f"example_{lang}"), "s", v["example_he"], v["example_en"], ""
    elif file == "verbs":
        for p in data["paradigms"]:
            g = p.get("gloss") or {}
            if g.get("en"):
                yield g, flat, "g", g.get("he", ""), g["en"], "verb"
    elif file == "alphabet":
        for letter in data["letters"]:
            if letter.get("sound", {}).get("en"):
                yield letter["sound"], flat, "n", letter.get("glyph", ""), letter["sound"]["en"], ""
            ex = letter.get("example") or {}
            if ex.get("gloss", {}).get("en"):
                yield ex["gloss"], flat, "g", ex.get("he", ""), ex["gloss"]["en"], ""
        for var in data.get("variants", []):
            if var.get("sound", {}).get("en"):
                yield var["sound"], flat, "n", "", var["sound"]["en"], ""
    elif file == "published":
        for les in data["lessons"]:
            for ex in les["exercises"]:
                for c in ex.get("choices") or []:
                    if isinstance(c, dict) and c.get("en"):
                        yield c, flat, "g", "", c["en"], "term"


def empty(v) -> bool:
    return not (isinstance(v, str) and v.strip())


DATAS: dict = {}


def datas() -> dict:
    if not DATAS:
        DATAS.update({n: load(FILES[n]) for n in FILES})
    return DATAS


def missing_tasks():
    """{(file, id): task} plus the writers to apply a result."""
    tasks: dict[str, dict] = {}
    writers: dict[str, list] = {}
    for file in TARGETS:
        nl, data = datas()[file]
        for box, key, kind, he, en, pos in slots(file, data):
            need = [lang for lang in TARGETS[file] if empty(box.get(key(lang)))]
            if file == "curriculum" and kind != "g" and "uk" in need and not box.get("ru"):
                need.remove("uk")
            if not need:
                continue
            tid = hashlib.sha1(f"{kind}|{he}|{en}|{pos}|{','.join(need)}".encode()).hexdigest()[:12]
            tasks.setdefault(tid, {"id": tid, "kind": kind, "he": he, "en": en, "pos": pos, "langs": need})
            writers.setdefault(tid, []).append((file, box, key))
    return tasks, writers


def stats() -> None:
    tasks, writers = missing_tasks()
    per: dict = {}
    for tid, ws in writers.items():
        for file, _, _ in ws:
            for lang in tasks[tid]["langs"]:
                per.setdefault(file, {}).setdefault(lang, 0)
                per[file][lang] += 1
    for file, langs in per.items():
        print(file, langs)
    print(f"unique tasks: {len(tasks)} of {sum(len(w) for w in writers.values())} slots")
    by_kind: dict = {}
    for t in tasks.values():
        by_kind[t['kind']] = by_kind.get(t['kind'], 0) + 1
    print("by kind:", by_kind)


def validate(lang: str, text: str, task: dict) -> str | None:
    if empty(text):
        return "empty"
    if lang in ("es", "fr") and (CYR.search(text) or len(text) > 400):
        return "cyrillic/too long"
    if lang in ("ru", "uk") and (not CYR.search(text) or (lang == "uk" and RU_ONLY.search(text))):
        return "script"
    if lang in ("es", "fr") and task["kind"] == "s" and text.strip().lower() == task["en"].strip().lower():
        return "same as english"
    return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stats", action="store_true")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--export")
    ap.add_argument("--import", dest="imp")
    ap.add_argument("--batch", type=int, default=100)
    ap.add_argument("--langs", help="only tasks that need one of these languages, e.g. es,fr")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    if a.stats:
        return stats()
    if a.check:
        tasks, writers = missing_tasks()
        n = sum(len(w) for w in writers.values())
        print("missing slots:", n)
        raise SystemExit(1 if n else 0)
    tasks, writers = missing_tasks()
    if a.export:
        out = Path(a.export)
        out.mkdir(parents=True, exist_ok=True)
        pick = [t for t in tasks.values() if not a.langs or set(t["langs"]) & set(a.langs.split(","))]
        pick.sort(key=lambda t: (t["kind"], t["langs"], t["en"]))
        for i in range(0, len(pick), a.batch):
            (out / f"in-{i // a.batch + 1:03d}.json").write_text(json.dumps(pick[i : i + a.batch], ensure_ascii=False), encoding="utf-8")
        print(f"{len(pick)} unique texts in {-(-len(pick) // a.batch)} batches -> {out}")
        return
    if a.imp:
        done = bad = 0
        problems = []
        results: dict[str, dict] = {}
        for f in sorted(Path(a.imp).glob("out-*.json")):
            for tid, langs in json.loads(f.read_text(encoding="utf-8")).items():
                if tid not in tasks:
                    continue
                task = tasks[tid]
                ok = {}
                for lang in task["langs"]:
                    why = validate(lang, str(langs.get(lang, "")), task) if isinstance(langs, dict) else "shape"
                    if why:
                        problems.append((tid, lang, why, str(langs.get(lang, ""))[:60] if isinstance(langs, dict) else ""))
                        bad += 1
                    else:
                        ok[lang] = str(langs[lang]).strip()
                results[tid] = ok
        for tid, ok in results.items():
            for file, box, key in writers[tid]:
                for lang, text in ok.items():
                    k = key(lang)
                    if empty(box.get(k)):
                        box[k] = text
                        done += 1
        print(f"filled {done} slots; rejected {bad} texts")
        for p in problems[:15]:
            print("  ", p)
        if not a.dry_run:
            for n, (nl, d) in datas().items():
                FILES[n].write_text(dump(d, nl), encoding="utf-8")
            print("written")


if __name__ == "__main__":
    main()
