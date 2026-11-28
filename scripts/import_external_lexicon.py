#!/usr/bin/env python3
"""Clean external Hebrew sources into a pending review queue.

Nothing this script writes is part of the shipping course. Rows are marked
review_status=pending and land under content/review/imports/out/, which is gitignored.

The script does not invent Hebrew. It copies fields from the source row and drops
the row when a required field is missing. It does not call Dicta or MILA.

Run `python3 scripts/import_external_lexicon.py --self-test` with no network.
Downloads happen only with `--download`, and only for sources this file marks commercial-ok.
"""
from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "content" / "review" / "imports" / "out"

# Commercial use is allowed. Share-alike means a shipped copy of this data must stay CC BY-SA.
COMMERCIAL_OK = {
    "wiktionary": "CC BY-SA 3.0",
    "frequency": "CC BY-SA 4.0",
    "tatoeba-text": "CC BY 2.0 FR",
}

# Empty or non-commercial audio licenses. These recordings are never copied.
AUDIO_BLOCKED = {"", "cc-by-nc", "cc-by-nc-sa", "cc-by-nc-nd", "no-license"}
AUDIO_ALLOWED = {"cc-by", "cc-by-sa", "cc0", "cc-by-4.0", "cc-by-sa-4.0", "cc-by-2.0", "cc-by-3.0"}

EXCLUDED = {
    "dicta": "Dicta's site terms forbid access other than the provided interface, and no contract allows storing vocalized output in a commercial app.",
    "mila": "MILA corpora need a separate licence. No commercial App Store grant is on file.",
}


def audio_reusable(license_name: str) -> bool:
    key = (license_name or "").strip().lower().replace(" ", "-")
    if not key or "nc" in key or key in AUDIO_BLOCKED:
        return False
    return key in AUDIO_ALLOWED or key.startswith("cc-by") and "nc" not in key and "nd" not in key


def kaikki_row(raw: dict) -> dict | None:
    """One Kaikki / Wiktextract JSON object. Hebrew headword only. No gloss is invented."""
    word = raw.get("word")
    if not isinstance(word, str) or not word.strip():
        return None
    lang = raw.get("lang_code") or raw.get("lang")
    if lang not in {"he", "Hebrew"}:
        return None
    senses = raw.get("senses") or []
    gloss_en = ""
    for sense in senses:
        glosses = sense.get("glosses") or []
        if glosses and isinstance(glosses[0], str):
            gloss_en = glosses[0]
            break
    if not gloss_en:
        return None
    return {
        "id": f"kaikki:{word}",
        "hebrew_clean": word,
        "hebrew_nikud": None,
        "transliteration": None,
        "translation_en": gloss_en,
        "translation_ru": None,
        "pos": raw.get("pos"),
        "review_status": "pending",
        "source": "wiktionary",
        "license": COMMERCIAL_OK["wiktionary"],
    }


def tatoeba_row(sentence_id: str, text: str, translation: str, lang: str) -> dict | None:
    if not text.strip() or not translation.strip():
        return None
    if lang not in {"eng", "rus"}:
        return None
    row = {
        "id": f"tatoeba:{sentence_id}",
        "hebrew_clean": text,
        "hebrew_nikud": None,
        "review_status": "pending",
        "source": "tatoeba-text",
        "license": COMMERCIAL_OK["tatoeba-text"],
        "audio_url": None,
    }
    if lang == "eng":
        row["translation_en"] = translation
        row["translation_ru"] = None
    else:
        row["translation_ru"] = translation
        row["translation_en"] = None
    return row


def frequency_row(line: str, rank: int) -> dict | None:
    parts = line.split()
    if len(parts) < 2 or not parts[0].strip():
        return None
    return {
        "id": f"freq:{rank}",
        "hebrew_clean": parts[0],
        "frequency_rank": rank,
        "review_status": "pending",
        "source": "frequency",
        "license": COMMERCIAL_OK["frequency"],
    }


def attach_audio(row: dict, license_name: str, url: str) -> dict:
    """Keep a recording only when its own licence allows commercial reuse."""
    if audio_reusable(license_name) and url:
        row["audio_url"] = url
        row["audio_license"] = license_name
    else:
        row["audio_url"] = None
    return row


def self_test() -> None:
    assert kaikki_row({"word": "שלום", "lang_code": "he", "senses": [{"glosses": ["peace"]}]})["translation_en"] == "peace"
    assert kaikki_row({"word": "peace", "lang_code": "en", "senses": [{"glosses": ["peace"]}]}) is None
    assert kaikki_row({"word": "שלום", "lang_code": "he", "senses": []}) is None
    row = tatoeba_row("1", "שלום", "hello", "eng")
    assert row and row["audio_url"] is None
    assert attach_audio(dict(row), "CC BY 4.0", "https://tatoeba.org/audio/1")["audio_url"]
    assert attach_audio(dict(row), "CC BY-NC 4.0", "https://tatoeba.org/audio/1")["audio_url"] is None
    assert attach_audio(dict(row), "", "https://tatoeba.org/audio/1")["audio_url"] is None
    freq = frequency_row("שלום 100", 1)
    assert freq and freq["frequency_rank"] == 1 and freq["review_status"] == "pending"
    assert "dicta" in EXCLUDED and "mila" in EXCLUDED
    print("import_external_lexicon self-test ok")


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(url, dest)


def main() -> None:
    parser = argparse.ArgumentParser(description="Queue external Hebrew for native review. Does not ship it.")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--download", action="store_true", help="Fetch source files into the gitignored out directory.")
    parser.add_argument("--kaikki", type=Path, help="Local Kaikki Hebrew JSONL. Not downloaded (multi-gigabyte dump).")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if not args.download and not args.kaikki:
        print("Refusing to fetch. Pass --download to fetch allow-listed files, or --kaikki PATH to clean a local dump.")
        print("Excluded:", json.dumps(EXCLUDED, ensure_ascii=False))
        return
    OUT.mkdir(parents=True, exist_ok=True)
    written = 0
    if args.kaikki:
        rows = []
        for line in args.kaikki.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            parsed = kaikki_row(json.loads(line))
            if parsed:
                rows.append(parsed)
        (OUT / "kaikki-pending.json").write_text(json.dumps({"review_status": "pending", "license": COMMERCIAL_OK["wiktionary"], "items": rows}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        written += len(rows)
    if args.download:
        # Frequency list is small. Tatoeba sentence dumps are large; the URL is recorded and not pulled here.
        freq_url = "https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/he/he_50k.txt"
        dest = OUT / "he_50k.txt"
        download(freq_url, dest)
        rows = []
        for rank, line in enumerate(dest.read_text(encoding="utf-8").splitlines(), 1):
            parsed = frequency_row(line, rank)
            if parsed:
                rows.append(parsed)
        (OUT / "frequency-pending.json").write_text(
            json.dumps({"review_status": "pending", "license": COMMERCIAL_OK["frequency"], "items": rows[:5000]}, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        written += min(5000, len(rows))
        print("Tatoeba sentences are CC BY 2.0 FR. Download them yourself from https://tatoeba.org/en/downloads and pass a file later. Audio is copied only when audio_reusable() is true.")
    print(f"pending rows written under {OUT}: {written}. Not part of the course.")


if __name__ == "__main__":
    sys.exit(main())
