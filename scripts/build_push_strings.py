#!/usr/bin/env python3
"""Copy the push texts (social.push, league names, day plurals) from content/l10n/ui/social.<lang>.json
into supabase/functions/push-send/strings.json, which the Edge Function bundles.

    python3 scripts/build_push_strings.py           # write
    python3 scripts/build_push_strings.py --check   # exit 1 if the file is out of date
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UI = ROOT / "content" / "l10n" / "ui"
OUT = ROOT / "supabase" / "functions" / "push-send" / "strings.json"
LANGS = ["en", "ru", "he", "uk", "es", "fr"]


def build() -> str:
    out = {}
    for lang in LANGS:
        d = json.loads((UI / f"social.{lang}.json").read_text(encoding="utf-8"))
        out[lang] = {"push": d["push"], "league": d["league"], "days": d["challenge"]["days"]}
    return json.dumps(out, ensure_ascii=False, indent=2) + "\n"


def main() -> int:
    text = build()
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            print("push strings are out of date: run python3 scripts/build_push_strings.py", file=sys.stderr)
            return 1
        print("push strings up to date")
        return 0
    OUT.write_text(text, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
