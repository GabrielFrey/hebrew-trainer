#!/usr/bin/env python3
"""Add the word-milestone strings (engine.milestoneTitle / engine.milestoneBody) to every UI language.

  python3 scripts/add_engine_milestone_strings.py

Idempotent: a language that already has the keys is skipped. The Hebrew wording is short and plain;
it still goes to the native reviewer list in content/review/NATIVE_REVIEW.md.
"""
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "packages" / "i18n" / "src"
TEXT = {
    "en": ("{count} words in memory!", "Biti is proud of you. Keep going!"),
    "ru": ("{count} слов в памяти!", "Biti вами гордится. Так держать!"),
    "uk": ("{count} слів у пам’яті!", "Biti пишається вами. Так тримати!"),
    "es": ("¡{count} palabras en la memoria!", "Biti está orgulloso de ti. ¡Sigue así!"),
    "fr": ("{count} mots en mémoire !", "Biti est fier de vous. Continuez !"),
    "he": ("{count} מילים בזיכרון!", "Biti גאה בכם. המשיכו כך!"),
}

for lang, (title, body) in TEXT.items():
    path = SRC / f"{lang}.ts"
    text = path.read_text(encoding="utf-8")
    if "milestoneTitle" in text:
        print(lang, "already has the keys")
        continue
    lines = text.split("\n")
    at = next(i for i, ln in enumerate(lines) if ln.startswith("    needPass:"))
    lines[at + 1 : at + 1] = [f'    milestoneTitle: "{title}",', f'    milestoneBody: "{body}",']
    path.write_text("\n".join(lines), encoding="utf-8")
    print(lang, "added")
