#!/usr/bin/env python3
"""Copy Russian glosses onto sourced lesson rows.

The map is apps/mobile/content/ru-glosses.json, keyed by the English gloss
already stored on the row. Each value was translated from that English gloss
and the Hebrew headword. ru_source is "llm". Hebrew fields are not touched.

    python3 scripts/apply_ru_glosses.py
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LESSONS = ROOT / "apps" / "mobile" / "content" / "sourced-lessons.json"
GLOSSES = ROOT / "apps" / "mobile" / "content" / "ru-glosses.json"
CYRILLIC = re.compile(r"[\u0400-\u04FF]")
HEBREW = re.compile(r"[\u0590-\u05FF]")


def main() -> None:
    gloss_of: dict[str, str] = json.loads(GLOSSES.read_text(encoding="utf-8"))
    data = json.loads(LESSONS.read_text(encoding="utf-8"))
    missing: list[str] = []
    filled = 0
    for lesson in data["lessons"]:
        seen: dict[str, list[str]] = {}
        for word in lesson["vocabulary"]:
            russian = gloss_of.get(word["en"])
            if not russian or not CYRILLIC.search(russian) or HEBREW.search(russian):
                missing.append(f"{lesson['slug']} {word['unpointed']} {word['en']!r} -> {russian!r}")
                continue
            word["ru"] = russian
            word["ru_source"] = "llm"
            filled += 1
            seen.setdefault(russian, []).append(word["unpointed"])
        collisions = {gloss: words for gloss, words in seen.items() if len(words) > 1}
        if collisions:
            raise SystemExit(f"duplicate Russian gloss in {lesson['slug']}: {collisions}")
    if missing:
        raise SystemExit("missing Russian glosses:\n" + "\n".join(missing[:20]))
    data["grammar"]["with_russian"] = filled
    gaps = []
    replaced = False
    note = (
        "Hebrew–Russian word glosses: every sourced headword has a Russian gloss in ru, "
        "marked ru_source llm. The pinned Kaikki Hebrew dump has no Russian translation table, "
        "so these are translations of the Hebrew headword plus its English Wiktionary gloss. "
        "Hebrew text is unchanged. One-word Tatoeba lines were not kept: they were sentences, "
        "and several named a different sense from the English gloss."
    )
    for gap in data["gaps"]:
        if gap.startswith("Hebrew–Russian word glosses:"):
            gaps.append(note)
            replaced = True
        else:
            gaps.append(gap)
    if not replaced:
        gaps.insert(0, note)
    data["gaps"] = gaps
    LESSONS.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"filled {filled} Russian glosses")


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.exit(0)
