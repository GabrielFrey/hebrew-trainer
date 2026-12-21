#!/usr/bin/env python3
"""Hebrew lesson titles and goals that are still missing (the app shows English to Hebrew-interface users).

  python3 scripts/fill_he_titles.py --generate [--model qwen3:32b]  # ask the local Ollama for the phrases
  python3 scripts/fill_he_titles.py --apply                          # write them where `he` is missing
  python3 scripts/fill_he_titles.py --check                          # exit 1 if a title/goal still lacks `he`

Titles repeat a handful of phrases ("Core words · 12"), so only the phrase is translated and the number is
kept. Goals of the form "Learn N words: bread, milk…" are built from the lesson's own Hebrew words; only
"Learn N words" is translated. The phrases live in content/l10n/he-titles.json (status "machine" until a
native speaker signs them); --apply never overwrites Hebrew that is already there. No vowel points are written.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "apps" / "mobile" / "content"
PHRASES = ROOT / "content" / "l10n" / "he-titles.json"
TITLE = re.compile(r"^(.*?)(?: · (\d+))?$")
LEARN = re.compile(r"^Learn (\d+) words: ")
HEBREW = re.compile(r"[\u05d0-\u05ea]")
POINTS = re.compile(r"[\u0591-\u05c7]")


def load(name: str):
    raw = (CONTENT / name).read_text(encoding="utf-8")
    return raw.endswith("\n"), json.loads(raw)


def save(name: str, data, newline: bool) -> None:
    (CONTENT / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ("\n" if newline else ""), encoding="utf-8")


def curriculum_titles(cur):
    for stage in cur["stages"]:
        for lesson in stage["lessons"]:
            yield lesson["title"]


def missing(pub, cur):
    """Every (dict, field-name, lesson) where Hebrew is missing."""
    for title in curriculum_titles(cur):
        if not title.get("he"):
            yield title, "title", None
    for lesson in pub["lessons"]:
        for key in ("title", "objective", "explanation"):
            if not lesson[key].get("he"):
                yield lesson[key], key, lesson


def phrase_of(field: str, en: str) -> str:
    if field == "title":
        return TITLE.match(en).group(1)
    m = LEARN.match(en)
    return "Learn {n} words" if m else en


def examples(pub, cur) -> dict[str, list[tuple[str, str]]]:
    """Existing Hebrew, split by kind so a title is never answered with a goal."""
    titles = [(t["en"], t["he"]) for t in curriculum_titles(cur) if t.get("he")]
    goals = []
    for lesson in pub["lessons"]:
        if lesson["title"].get("he"):
            titles.append((lesson["title"]["en"], lesson["title"]["he"]))
        if lesson["objective"].get("he") and lesson["objective"]["he"] != lesson["title"]["he"]:
            goals.append((lesson["objective"]["en"], lesson["objective"]["he"]))
    return {"title": titles, "goal": goals}


def ask(model: str, phrase: str, kind: str, shots: list[tuple[str, str]]) -> str:
    what = "a short lesson title (a noun phrase, not a sentence)" if kind == "title" else "a one-line lesson goal (starts with an infinitive)"
    prompt = (
        f"Translate {what} of a Hebrew-learning app from English into modern Israeli Hebrew. Translate the meaning exactly.\n"
        "Rules: no vowel points (niqqud), no quotes, no explanation, keep {n} as is. "
        "Alef, Bet, Gimel, Dalet are course level names: write אלף, בית, גימל, דלת. Slang is סלנג.\n\n"
        + "\n".join(f"{en} => {he}" for en, he in shots)
        + f"\n{phrase} =>"
    )
    body = json.dumps({"model": model, "prompt": prompt, "stream": False, "think": False, "options": {"temperature": 0}}).encode()
    req = urllib.request.Request("http://localhost:11434/api/generate", data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        text = json.load(r)["response"]
    return text.strip().splitlines()[-1].split("=>")[-1].strip().strip('"«»')


def generate(model: str) -> None:
    _, pub = load("published.json")
    _, cur = load("curriculum.json")
    shots = examples(pub, cur)
    known = json.loads(PHRASES.read_text(encoding="utf-8")) if PHRASES.exists() else {"phrases": {}}
    phrases = sorted({(phrase_of(field, d["en"]), "title" if field == "title" else "goal") for d, field, _ in missing(pub, cur)})
    for phrase, kind in phrases:
        if phrase in known["phrases"]:
            continue
        he = POINTS.sub("", ask(model, phrase, kind, shots[kind]))
        if not HEBREW.search(he) or ("{n}" in phrase) != ("{n}" in he):
            print(f"rejected: {phrase!r} -> {he!r}", file=sys.stderr)
            continue
        known["phrases"][phrase] = {"he": he, "status": "machine", "model": model}
        print(f"{phrase} => {he}")
    known["note"] = "Hebrew for lesson-title phrases, written by scripts/fill_he_titles.py --generate (local Ollama). status machine = not yet signed by a native speaker."
    PHRASES.write_text(json.dumps(known, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def hebrew_for(d: dict, field: str, lesson, phrases: dict) -> str | None:
    en = d["en"]
    entry = phrases.get(phrase_of(field, en))
    if not entry:
        return None
    he = entry["he"]
    if field == "title":
        number = TITLE.match(en).group(2)
        return f"{he} · {number}" if number else he
    m = LEARN.match(en)
    if m:
        # The listed words are the lesson's first words; show them in Hebrew from the lesson itself.
        words = [w["unpointed"] for w in lesson["vocabulary"][:3]]
        return he.replace("{n}", m.group(1)) + ": " + ", ".join(words) + "…"
    return he


def apply(check: bool) -> int:
    pub_nl, pub = load("published.json")
    cur_nl, cur = load("curriculum.json")
    phrases = json.loads(PHRASES.read_text(encoding="utf-8"))["phrases"] if PHRASES.exists() else {}
    left = filled = 0
    for d, field, lesson in list(missing(pub, cur)):
        he = None if check else hebrew_for(d, field, lesson, phrases)
        if he:
            d["he"] = he
            filled += 1
        else:
            left += 1
    if not check:
        save("published.json", pub, pub_nl)
        save("curriculum.json", cur, cur_nl)
    print(json.dumps({"filled": filled, "missing": left}))
    return 1 if check and left else 0


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--generate", action="store_true")
    p.add_argument("--apply", action="store_true")
    p.add_argument("--check", action="store_true")
    p.add_argument("--model", default="qwen3:32b")
    a = p.parse_args()
    if a.generate:
        generate(a.model)
    if a.apply or a.check:
        sys.exit(apply(a.check))


if __name__ == "__main__":
    main()
