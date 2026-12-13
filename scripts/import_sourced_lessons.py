#!/usr/bin/env python3
"""Build level lessons from Kaikki, Tatoeba, and FrequencyWords.

Nothing in the output is written by hand. A Hebrew string is copied from Kaikki
or from a Tatoeba sentence, and an English or Russian gloss is copied from the
same sources. Dicta and MILA are not called: their terms do not grant a commercial
App Store licence.

Raw dumps are cached under content/review/imports/cache/ (gitignored). The committed
file is apps/mobile/content/sourced-lessons.json. Pins are the URLs, the byte sizes,
and the sha256 of the files this run accepted.

    python3 scripts/import_sourced_lessons.py --download
    python3 scripts/import_sourced_lessons.py --cache /path/to/files
    python3 scripts/import_sourced_lessons.py --self-test
"""
from __future__ import annotations

import argparse
import bz2
import hashlib
import json
import re
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "content" / "review" / "imports" / "cache"
OUT = ROOT / "apps" / "mobile" / "content" / "sourced-lessons.json"
PUBLISHED = ROOT / "apps" / "mobile" / "content" / "published.json"

# Files retrieved 29 November 2026. A later dump must be pinned again before it ships.
PINS = {
    "frequency": {
        "url": "https://raw.githubusercontent.com/hermitdave/FrequencyWords/bd9e23103f0a7f89b4c604ecf8638e6f62ee0211/content/2018/he/he_50k.txt",
        "file": "he_50k.txt",
        "sha256": "0069e931eb1ca0aaf638ea806b0d9d5810d787c51ada944da564a2fb213af41d",
        "bytes": 792853,
        "version": "hermitdave/FrequencyWords@bd9e231 (content/2018/he/he_50k.txt)",
        "license": "CC BY-SA 4.0",
    },
    "kaikki": {
        "url": "https://kaikki.org/dictionary/Hebrew/kaikki.org-dictionary-Hebrew.jsonl",
        "file": "kaikki.jsonl",
        "sha256": "c1c6abf161b8a7ff96922a95bb4ba098373b1e4217cad29b0ca9f002d9394204",
        "bytes": 60179927,
        "version": "kaikki.org Hebrew Wiktextract, Last-Modified 2026-10-30",
        "license": "CC BY-SA 3.0",
    },
    "tatoeba_heb": {
        "url": "https://downloads.tatoeba.org/exports/per_language/heb/heb_sentences_detailed.tsv.bz2",
        "file": "heb_sentences_detailed.tsv.bz2",
        "sha256": "446ee07c668e48e0876b79f7395fc0577adaabec8ef631d7cf9d9cd7f526a48d",
        "bytes": 3642679,
        "version": "Tatoeba per-language export 2026-11-28",
        "license": "CC BY 2.0 FR",
    },
    "tatoeba_eng": {
        "url": "https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2",
        "file": "eng_sentences.tsv.bz2",
        "sha256": "00e8f4618f4eadc799a55956af237ed70fdcbd7163151c81711971d71ef40302",
        "bytes": 24962674,
        "version": "Tatoeba per-language export 2026-11-28",
        "license": "CC BY 2.0 FR",
    },
    "tatoeba_rus": {
        "url": "https://downloads.tatoeba.org/exports/per_language/rus/rus_sentences.tsv.bz2",
        "file": "rus_sentences.tsv.bz2",
        "sha256": "15cfc4b5b3fea2d653db4cf673a69000333d51b845809cf05a6ee6021c931782",
        "bytes": 15696613,
        "version": "Tatoeba per-language export 2026-11-28",
        "license": "CC BY 2.0 FR",
    },
    "tatoeba_heb_eng": {
        "url": "https://downloads.tatoeba.org/exports/per_language/heb/heb-eng_links.tsv.bz2",
        "file": "heb-eng_links.tsv.bz2",
        "sha256": "13b5d01cb84ec6942c4be2450083bf6697e342f04858784ef75a318f8a27e2e2",
        "bytes": 1096223,
        "version": "Tatoeba per-language export 2026-11-28",
        "license": "CC BY 2.0 FR",
    },
    "tatoeba_heb_rus": {
        "url": "https://downloads.tatoeba.org/exports/per_language/heb/heb-rus_links.tsv.bz2",
        "file": "heb-rus_links.tsv.bz2",
        "sha256": "34aef55850946efd58e95afdd564b90a793cdbfb5c7310b5b8b9d094d2168899",
        "bytes": 74067,
        "version": "Tatoeba per-language export 2026-11-28",
        "license": "CC BY 2.0 FR",
    },
}

LEVELS = ["beginner", "elementary", "intermediate", "upper"]
LEVEL_NAME = {
    "beginner": {"en": "Alef", "ru": "Алеф", "he": "אלף", "uk": "Алеф", "es": "Álef", "fr": "Alef"},
    "elementary": {"en": "Bet", "ru": "Бет", "he": "בית", "uk": "Бет", "es": "Bet", "fr": "Bet"},
    "intermediate": {"en": "Gimel", "ru": "Гимель", "he": "גימל", "uk": "Ґімель", "es": "Guímel", "fr": "Guimel"},
    "upper": {"en": "Dalet", "ru": "Далет", "he": "דלת", "uk": "Далет", "es": "Dálet", "fr": "Dalet"},
}
CONTENT_POS = {"noun", "verb", "adj", "adv", "name", "num"}
POS_RANK = {"noun": 0, "verb": 1, "adj": 2, "name": 3, "num": 4, "adv": 5, "pron": 6, "prep": 7, "conj": 8, "intj": 9}
BINYAN = {"pa": "paal", "nif": "nifal", "pi": "piel", "pu": "pual", "hif": "hifil", "hof": "hofal", "huf": "hufal", "hit": "hitpael"}
NIKUD = re.compile(r"[\u0591-\u05C7]")
HEB = re.compile(r"[\u05D0-\u05EA]")
ROOT_RE = re.compile(r"Hebrew terms belonging to the root (\S+)")
EDGE = ".,!?;:\"'()[]«»״׳־–—"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def plain(value: str) -> str:
    return NIKUD.sub("", value or "")


def hebrew_tokens(text: str) -> list[str]:
    out = []
    for piece in (text or "").replace("־", " ").split():
        token = piece.strip(EDGE)
        token = plain(token)
        if HEB.search(token):
            out.append(token)
    return out


META_GLOSS = re.compile(
    r"\b(form of|spelling of|infinitive of|imperative of|plural of|singular of|definite of|construct of|alternative form|misspelling|participle of)\b",
    re.I,
)


def short_gloss(senses: list[dict]) -> str | None:
    """First English gloss from the entry, cut at a parenthetical. No new wording."""
    for sense in senses or []:
        glosses = sense.get("glosses") or []
        if not glosses or not isinstance(glosses[0], str):
            continue
        gloss = glosses[0].strip()
        gloss = re.sub(r"\s*\([^)]*\)", "", gloss).strip()
        if ":" in gloss:
            left = gloss.split(":", 1)[0].strip()
            if left and len(left) <= 40 and not re.match(r"(?i)^to \w+$", left):
                gloss = left
        gloss = re.sub(r";?\s*see usage notes below\.?$", "", gloss, flags=re.I).strip(" .;:")
        if len(gloss) > 48 and ";" in gloss:
            gloss = gloss.split(";", 1)[0].strip(" .;:")
        if len(gloss) > 48 and "," in gloss:
            gloss = gloss.split(",", 1)[0].strip(" .;:")
        if not gloss or len(gloss) > 48 or len(gloss) < 3:
            continue
        if HEB.search(gloss) or not re.search(r"[A-Za-z]", gloss):
            continue
        if gloss.lower() in {"a", "an", "the", "to", "bare infinitive", "infinitive", "imperative", "participle"}:
            continue
        if META_GLOSS.search(gloss) or re.search(r"(?i)(first|second|third)[-\s]person|\b(singular|plural)\s+(future|past|present)\b", gloss):
            continue
        return gloss
    return None


def pointed_of(entry: dict) -> str | None:
    for form in entry.get("forms") or []:
        tags = form.get("tags") or []
        text = form.get("form") or ""
        if "canonical" in tags and HEB.search(text) and NIKUD.search(text):
            return text
    for head in entry.get("head_templates") or []:
        text = (head.get("args") or {}).get("wv") or ""
        if HEB.search(text):
            return text
    return None


def pos_of(entry: dict) -> str:
    pos = entry.get("pos") or ""
    if pos in {"adjective", "adj"}:
        return "adj"
    if pos in {"adverb", "adv"}:
        return "adv"
    if pos in {"numeral", "num"}:
        return "num"
    if pos in {"pronoun", "pron"}:
        return "pron"
    if pos in {"preposition", "prep"}:
        return "prep"
    if pos in {"conjunction", "conj"}:
        return "conj"
    if pos in {"interjection", "intj"}:
        return "intj"
    if pos in {"noun", "verb", "name", "particle", "det", "adv", "prep", "conj", "intj", "pron"}:
        return pos
    return pos or "other"


FUNCTION_POS = {"prep", "conj", "pron", "adv", "intj", "particle", "det"}
EVERYDAY_ORDER = ["adv", "adj", "prep", "conj", "pron", "intj", "particle", "det", "verb", "noun", "num"]
CONTENT_ORDER = ["noun", "verb", "adj", "num", "adv"]


def choose_entry(entries: list[dict], rank: int) -> dict | None:
    """Frequent tokens keep the everyday part of speech. Rarer tokens keep a content word."""
    order = EVERYDAY_ORDER if rank <= 1500 else CONTENT_ORDER
    for pos in order:
        if rank <= 100 and pos == "noun":
            continue
        hits = [entry for entry in entries if entry["pos"] == pos]
        if not hits:
            continue
        hits.sort(key=lambda entry: (len(entry["en"]), entry["en"].lower()))
        return hits[0]
    return None


def meta_of(entry: dict) -> dict:
    gender = None
    binyan = None
    feminine = None
    translit = None
    for head in entry.get("head_templates") or []:
        args = head.get("args") or {}
        if head.get("name") == "he-noun":
            gender = {"m": "m", "f": "f"}.get(args.get("g") or "")
            if args.get("f") and HEB.search(args["f"]):
                feminine = args["f"]
        if head.get("name") == "he-verb":
            binyan = BINYAN.get(args.get("1") or "")
        if args.get("tr") and not translit:
            translit = str(args["tr"]).split(",")[0].strip() or None
    root = None
    pools = list(entry.get("categories") or [])
    for sense in entry.get("senses") or []:
        pools.extend(sense.get("categories") or [])
    for cat in pools:
        name = cat.get("name") if isinstance(cat, dict) else str(cat)
        match = ROOT_RE.search(name or "")
        if match:
            root = match.group(1)
            break
    return {"gender": gender, "binyan": binyan, "feminine": feminine, "translit": translit, "root": root}


def download(cache: Path) -> None:
    cache.mkdir(parents=True, exist_ok=True)
    for pin in PINS.values():
        dest = cache / pin["file"]
        if dest.exists() and sha256_file(dest) == pin["sha256"]:
            continue
        urllib.request.urlretrieve(pin["url"], dest)


def require_pins(cache: Path) -> None:
    for name, pin in PINS.items():
        path = cache / pin["file"]
        if not path.exists():
            raise SystemExit(f"missing {name}: {path}. Run with --download.")
        digest = sha256_file(path)
        if digest != pin["sha256"] or path.stat().st_size != pin["bytes"]:
            raise SystemExit(f"pin mismatch for {name}: {digest} {path.stat().st_size}")


def load_frequency(path: Path) -> dict[str, int]:
    ranks: dict[str, int] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        token = plain(line.split()[0]) if line.strip() else ""
        if len(token) < 2 or not HEB.search(token) or token in ranks:
            continue
        ranks[token] = len(ranks) + 1
    return ranks


def load_kaikki(path: Path, ranks: dict[str, int]) -> dict[str, dict]:
    grouped: dict[str, list[dict]] = defaultdict(list)
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            entry = json.loads(line)
            if entry.get("lang_code") != "he":
                continue
            key = plain(entry.get("word") or "")
            if key not in ranks or len(key) < 2:
                continue
            gloss = short_gloss(entry.get("senses") or [])
            pointed = pointed_of(entry)
            if not gloss or not pointed or pos_of(entry) == "name":
                continue
            meta = meta_of(entry)
            grouped[key].append(
                {
                    "he": key,
                    "p": pointed,
                    "en": gloss,
                    "pos": pos_of(entry),
                    "rank": ranks[key],
                    "source": f"kaikki:{key}",
                    **meta,
                }
            )
    found: dict[str, dict] = {}
    for key, entries in grouped.items():
        chosen = choose_entry(entries, ranks[key])
        if chosen:
            found[key] = chosen
    return found


def read_links(path: Path) -> dict[str, str]:
    pairs: dict[str, str] = {}
    with bz2.open(path, "rt", encoding="utf-8") as handle:
        for line in handle:
            left, right = line.rstrip("\n").split("\t")[:2]
            pairs.setdefault(left, right)
    return pairs


def load_sentences(cache: Path, words: dict[str, dict]) -> list[dict]:
    eng_of = read_links(cache / PINS["tatoeba_heb_eng"]["file"])
    rus_of = read_links(cache / PINS["tatoeba_heb_rus"]["file"])
    need_eng = set(eng_of.values())
    need_rus = set(rus_of.values())
    eng: dict[str, str] = {}
    rus: dict[str, str] = {}
    with bz2.open(cache / PINS["tatoeba_eng"]["file"], "rt", encoding="utf-8") as handle:
        for line in handle:
            sid, _lang, text = line.rstrip("\n").split("\t", 2)
            if sid in need_eng:
                eng[sid] = text
    with bz2.open(cache / PINS["tatoeba_rus"]["file"], "rt", encoding="utf-8") as handle:
        for line in handle:
            sid, _lang, text = line.rstrip("\n").split("\t", 2)
            if sid in need_rus:
                rus[sid] = text
    sentences = []
    with bz2.open(cache / PINS["tatoeba_heb"]["file"], "rt", encoding="utf-8") as handle:
        for line in handle:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 4:
                continue
            sid, _lang, text, author = parts[0], parts[1], parts[2], parts[3]
            tokens = hebrew_tokens(text)
            russian = rus.get(rus_of.get(sid, ""))
            if len(tokens) == 1 and tokens[0] in words and russian and not words[tokens[0]].get("ru"):
                words[tokens[0]]["ru"] = russian
                words[tokens[0]]["ru_source"] = f"tatoeba:{sid}"
            english = eng.get(eng_of.get(sid, ""))
            if not english or not 3 <= len(tokens) <= 12:
                continue
            if not any(token in words for token in tokens):
                continue
            row = {
                "id": sid,
                "he": text,
                "en": english,
                "ru": russian,
                "author": author if author and author != r"\N" else None,
                "tokens": tokens,
                "source": f"tatoeba:{sid}",
            }
            sentences.append(row)
    return sentences


def attach_examples(words: dict[str, dict], sentences: list[dict]) -> None:
    by_word: dict[str, list[dict]] = defaultdict(list)
    for row in sentences:
        seen = set()
        for token in row["tokens"]:
            if token in words and token not in seen:
                by_word[token].append(row)
                seen.add(token)
    for key, word in words.items():
        pool = by_word.get(key) or []
        early = [row for row in pool if 3 <= len(row["tokens"]) <= 7]
        hard = [row for row in pool if 4 <= len(row["tokens"]) <= 12]
        early.sort(key=lambda row: (0 if row["ru"] else 1, len(row["tokens"])))
        hard.sort(key=lambda row: (0 if row["ru"] else 1, -len(row["tokens"])))
        if early:
            word["early"] = early[0]
        if hard:
            word["hard"] = hard[0]


def taught_words() -> set[str]:
    published = json.loads(PUBLISHED.read_text(encoding="utf-8"))
    out = set()
    for lesson in published["lessons"]:
        for row in lesson.get("vocabulary") or []:
            for field in ("unpointed", "lemma", "pointed"):
                token = plain(row.get(field) or "")
                if token:
                    out.add(token)
    return out


def pack(words: list[dict]) -> tuple[list[list[dict]], list[dict]]:
    """Lessons of exactly 4 words, in frequency order, with distinct English glosses."""
    lessons: list[list[dict]] = []
    bucket: list[dict] = []
    glosses: set[str] = set()
    deferred: list[dict] = []

    def take(seq: list[dict]) -> list[dict]:
        nonlocal bucket, glosses
        unused_local: list[dict] = []
        for word in seq:
            gloss = word["en"].lower()
            if gloss in glosses:
                unused_local.append(word)
                continue
            bucket.append(word)
            glosses.add(gloss)
            if len(bucket) == 4:
                lessons.append(bucket)
                bucket = []
                glosses = set()
        return unused_local

    deferred = take(words)
    # A gloss that collided inside a lesson can still open a later lesson.
    while deferred:
        again = take(deferred)
        if len(again) == len(deferred):
            break
        deferred = again
    unused = bucket + deferred
    bucket = []
    return lessons, unused


def vocab_row(word: dict, late: bool) -> dict:
    example = word.get("hard") if late else word.get("early")
    row = {
        "lemma": word["he"],
        "pointed": word["p"],
        "unpointed": word["he"],
        "en": word["en"],
        "pos": word["pos"],
        "translit": word.get("translit"),
        "gender": word.get("gender"),
        "source": word["source"],
        "freq_rank": word["rank"],
    }
    if word.get("ru"):
        row["ru"] = word["ru"]
        row["ru_source"] = word.get("ru_source")
    if word.get("root"):
        row["root"] = word["root"]
    if word.get("binyan"):
        row["binyan"] = word["binyan"]
    if word.get("tense"):
        row["tense"] = word["tense"]
    if word.get("construction"):
        row["construction"] = word["construction"]
    if late and word.get("feminine") and plain(word["feminine"]) != word["he"]:
        row["feminine"] = word["feminine"]
    if example:
        row["example_he"] = example["he"]
        row["example_en"] = example["en"]
        row["example_source"] = example["source"]
        if example.get("author"):
            row["example_author"] = example["author"]
        if example.get("ru"):
            row["example_ru"] = example["ru"]
    return row


def past_forbidden(level: str, tense: str | None) -> bool:
    """Past-tense forms belong to Alef only. Later levels teach future, present, or other constructions."""
    return level != "beginner" and tense == "past"


def _tags(form: dict) -> set[str]:
    return set(form.get("tags") or [])


def _future_3ms(tags: set[str]) -> bool:
    if "future" not in tags or "masculine" not in tags or "singular" not in tags:
        return False
    return "feminine" not in tags and "plural" not in tags and "first-person" not in tags and "second-person" not in tags


def _present_ms(tags: set[str]) -> bool:
    if "present" not in tags or "masculine" not in tags or "singular" not in tags:
        return False
    return "feminine" not in tags and "plural" not in tags


def _construct_sg(tags: set[str]) -> bool:
    return "construct" in tags and "singular" in tags and "plural" not in tags


def harvest(path: Path, ranks: dict[str, int]) -> list[dict]:
    """Real Kaikki forms only: citation past, future 3ms, pa'al present, and construct singular."""
    best: dict[tuple, dict] = {}
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            entry = json.loads(line)
            if entry.get("lang_code") != "he":
                continue
            gloss = short_gloss(entry.get("senses") or [])
            if not gloss:
                continue
            pos = pos_of(entry)
            if pos == "name":
                continue
            meta = meta_of(entry)
            lemma = plain(entry.get("word") or "")
            if len(lemma) < 2 or not HEB.search(lemma):
                continue
            rank = ranks.get(lemma, 100000)

            def consider(pointed: str | None, tense: str | None, construction: str | None, word_pos: str = pos) -> None:
                if not pointed or not HEB.search(pointed):
                    return
                shown = pointed.rstrip("־").strip()
                he = plain(shown)
                if len(he) < 2 or not HEB.search(he):
                    return
                source = f"kaikki:{lemma}"
                if tense == "future":
                    source += "#future"
                elif tense == "present":
                    source += "#present"
                elif construction:
                    source += "#construct"
                row = {
                    "he": he,
                    "p": shown,
                    "en": gloss,
                    "pos": word_pos,
                    "rank": rank,
                    "source": source,
                    "tense": tense,
                    "construction": construction,
                    "gender": meta.get("gender"),
                    "binyan": meta.get("binyan"),
                    "root": meta.get("root"),
                    "feminine": meta.get("feminine") if tense is None and not construction else None,
                    "translit": meta.get("translit") if tense in {None, "past"} and not construction else None,
                }
                key = (he, tense or "", construction or "")
                prev = best.get(key)
                if prev is None or (row["rank"], len(row["en"]), 0 if NIKUD.search(shown) else 1) < (
                    prev["rank"],
                    len(prev["en"]),
                    0 if NIKUD.search(prev["p"]) else 1,
                ):
                    best[key] = row

            if pos == "verb":
                past = pointed_of(entry)
                if past:
                    consider(past, "past", None)
                future = None
                present = None
                for form in entry.get("forms") or []:
                    tags = _tags(form)
                    text = form.get("form") or ""
                    if _future_3ms(tags):
                        future = text if future is None or (NIKUD.search(text) and not NIKUD.search(future)) else future
                    if _present_ms(tags) and meta.get("binyan") == "paal":
                        present = text if present is None or (NIKUD.search(text) and not NIKUD.search(present)) else present
                if future:
                    consider(future, "future", None)
                if present:
                    consider(present, "present", None)
            elif pos in CONTENT_POS | FUNCTION_POS:
                consider(pointed_of(entry), None, None)
                if pos == "noun":
                    for form in entry.get("forms") or []:
                        if _construct_sg(_tags(form)) and HEB.search(form.get("form") or ""):
                            consider(form.get("form"), None, "smichut", "noun")
                            break
    return list(best.values())


def _claim(seq: list[dict], used: set[str], limit: int) -> list[dict]:
    out: list[dict] = []
    for item in seq:
        if len(out) >= limit:
            break
        if item["he"] in used:
            continue
        used.add(item["he"])
        out.append(item)
    return out


def build(cache: Path) -> dict:
    require_pins(cache)
    ranks = load_frequency(cache / PINS["frequency"]["file"])
    items = harvest(cache / PINS["kaikki"]["file"], ranks)
    by_he: dict[str, list[dict]] = defaultdict(list)
    for item in items:
        by_he[item["he"]].append(item)
    words = {he: group[0] for he, group in by_he.items()}
    sentences = load_sentences(cache, words)
    attach_examples(words, sentences)
    for group in by_he.values():
        src = group[0]
        for item in group[1:]:
            for field in ("early", "hard", "ru", "ru_source"):
                if src.get(field) and not item.get(field):
                    item[field] = src[field]
    skip = taught_words()
    used = set(skip)
    # Leave headroom for gloss collisions inside pack(); 200 lessons need 800 words.
    cap = 1200
    past = sorted((row for row in items if row.get("tense") == "past"), key=lambda row: (0 if row.get("binyan") == "paal" else 1, row["rank"], row["en"]))
    basic = sorted(
        (
            row
            for row in items
            if not row.get("tense") and not row.get("construction") and row["pos"] != "verb" and row["pos"] in CONTENT_POS | FUNCTION_POS and row["rank"] <= 8000
        ),
        key=lambda row: (row["rank"], row["en"]),
    )
    alef_seq: list[dict] = []
    i = j = 0
    while len(alef_seq) < cap * 2 and (i < len(past) or j < len(basic)):
        if i < len(past):
            alef_seq.append(past[i])
            i += 1
        if j < len(basic):
            alef_seq.append(basic[j])
            j += 1
    paal_future = sorted((row for row in items if row.get("tense") == "future" and row.get("binyan") == "paal"), key=lambda row: row["rank"])
    paal_present = sorted((row for row in items if row.get("tense") == "present" and row.get("binyan") == "paal"), key=lambda row: row["rank"])
    conversational = sorted(
        (
            row
            for row in items
            if not row.get("tense") and not row.get("construction") and row["pos"] in {"noun", "adj", "adv"} and row.get("early") and row["rank"] >= 800
        ),
        key=lambda row: row["rank"],
    )
    gimel_bin = {"nifal", "piel", "hifil", "hitpael"}
    dalet_bin = {"pual", "hufal", "hofal"}
    gimel_pool = sorted((row for row in items if row.get("tense") == "future" and row.get("binyan") in gimel_bin), key=lambda row: row["rank"])
    dalet_pool = sorted((row for row in items if row.get("tense") == "future" and row.get("binyan") in dalet_bin), key=lambda row: row["rank"])
    smichut_pool = sorted((row for row in items if row.get("construction") == "smichut"), key=lambda row: (row["rank"], row["en"]))
    alef = _claim(alef_seq, used, cap)
    bet = _claim(paal_future, used, cap)
    if len(bet) < cap:
        bet += _claim(paal_present, used, cap - len(bet))
    if len(bet) < cap:
        bet += _claim(conversational, used, cap - len(bet))
    gimel_avail = [row for row in gimel_pool if row["he"] not in used]
    dalet_fut = [row for row in dalet_pool if row["he"] not in used]
    if len(dalet_fut) + len(smichut_pool) < 900 and len(gimel_avail) > 900:
        move = min(len(gimel_avail) - 900, max(0, 900 - len(dalet_fut) - len(smichut_pool)))
        if move:
            dalet_fut = dalet_fut + gimel_avail[-move:]
            gimel_avail = gimel_avail[:-move]
    gimel = _claim(gimel_avail, used, cap)
    dalet = _claim(dalet_fut, used, cap)
    taken_dalet = {row["he"] for row in dalet}
    for row in smichut_pool:
        if len(dalet) >= cap or row["he"] in taken_dalet:
            continue
        taken_dalet.add(row["he"])
        dalet.append(row)
    bands = {"beginner": alef, "elementary": bet, "intermediate": gimel, "upper": dalet}
    lessons_out = []
    counts = {}
    unused_counts = {}
    grammar = {
        "with_root": 0,
        "with_binyan": 0,
        "with_feminine": 0,
        "with_sentence": 0,
        "with_russian": 0,
        "with_past": 0,
        "with_future": 0,
        "with_present": 0,
        "with_smichut": 0,
    }
    for level in LEVELS:
        band = bands[level]
        if any(past_forbidden(level, row.get("tense")) for row in band):
            raise SystemExit(f"{level} still contains a past-tense form")
        late = level in {"intermediate", "upper"}
        packed, unused = pack(band)
        counts[level] = len(packed)
        unused_counts[level] = len(unused)
        for index, group in enumerate(packed, start=1):
            name = LEVEL_NAME[level]
            title = {lang: f"{label} · {index}" for lang, label in name.items()}
            vocabulary = []
            for word in group:
                row = vocab_row(word, late)
                vocabulary.append(row)
                if row.get("root"):
                    grammar["with_root"] += 1
                if row.get("binyan"):
                    grammar["with_binyan"] += 1
                if row.get("feminine"):
                    grammar["with_feminine"] += 1
                if row.get("example_he"):
                    grammar["with_sentence"] += 1
                if row.get("ru"):
                    grammar["with_russian"] += 1
                if row.get("tense") == "past":
                    grammar["with_past"] += 1
                if row.get("tense") == "future":
                    grammar["with_future"] += 1
                if row.get("tense") == "present":
                    grammar["with_present"] += 1
                if row.get("construction") == "smichut":
                    grammar["with_smichut"] += 1
            lessons_out.append(
                {
                    "slug": f"src-{level}-{index}",
                    "level": level,
                    "track": "vocabulary",
                    "kind": "lesson",
                    "title": title,
                    "vocabulary": vocabulary,
                }
            )
    gaps = []
    pool_note = {
        "beginner": "Alef keeps frequent words and past-tense citation forms",
        "elementary": "Bet keeps pa'al future, then pa'al present, then short Tatoeba sentences",
        "intermediate": "Gimel keeps nif'al, pi'el, hif'il, and hitpa'el future forms",
        "upper": "Dalet keeps the remaining derived-binyan futures plus construct nouns",
    }
    for level in LEVELS:
        if counts[level] < 200:
            gaps.append(
                f"{LEVEL_NAME[level]['en']}: {counts[level]} lessons. {pool_note[level]}. "
                f"{unused_counts[level]} words were left over because a lesson needs four distinct English glosses. "
                "The shortfall is not padded with past tense or invented Hebrew."
            )
    russian_words = sum(1 for row in words.values() if row.get("ru"))
    if russian_words < len(words) // 2:
        gaps.append(
            f"Hebrew–Russian word glosses: {russian_words} of {len(words)} harvested forms have a one-word Tatoeba Russian pair. "
            "The other meaning questions use the English Wiktionary gloss. Sentence pairs with Russian are kept wherever Tatoeba has them."
        )
    gaps.append("Tatoeba audio was not imported. Clip licences are chosen per recording and are often non-commercial, so listening stays off.")
    gaps.append("Dicta Nakdan and MILA were not used. Their terms do not grant storing the output in a commercial app.")
    gaps.append("No LLM wrote Hebrew. Distractors are other entries from the same lesson.")
    return {
        "version": 1,
        "target_per_level": 200,
        "counts": counts,
        "unused_words": unused_counts,
        "pool": {
            "frequency_ranks": len(ranks),
            "kaikki_matches": len(words),
            "content_words_not_already_taught": sum(len(bands[level]) for level in LEVELS),
            "tatoeba_sentences": len(sentences),
        },
        "grammar": grammar,
        "gaps": gaps,
        "sources": {name: {"version": pin["version"], "license": pin["license"], "sha256": pin["sha256"], "url": pin["url"]} for name, pin in PINS.items()},
        "lessons": lessons_out,
    }


def self_test() -> None:
    assert short_gloss([{"glosses": ["dog (the species Canis)"]}]) == "dog"
    assert short_gloss([{"glosses": ["to make (something) disappear, vanish; to hide, conceal (something)"]}]) == "to make disappear, vanish; to hide, conceal"
    assert short_gloss([{"glosses": ["form of כלב"]}]) is None
    assert short_gloss([{"glosses": ["masculine singular imperative of נָשַׁל"]}]) is None
    assert short_gloss([{"glosses": ["but"]}]) == "but"
    chosen = choose_entry(
        [
            {"pos": "noun", "en": "mourning"},
            {"pos": "conj", "en": "but"},
        ],
        13,
    )
    assert chosen["en"] == "but"
    assert past_forbidden("elementary", "past")
    assert past_forbidden("intermediate", "past")
    assert past_forbidden("upper", "past")
    assert not past_forbidden("beginner", "past")
    assert not past_forbidden("elementary", "future")
    assert hebrew_tokens("בֹּקֶר טוֹב.") == ["בקר", "טוב"]
    words = [{"he": f"w{i}", "en": f"g{i}", "pos": "noun", "rank": i, "p": f"p{i}", "source": f"kaikki:w{i}"} for i in range(10)]
    lessons, unused = pack(words)
    assert len(lessons) == 2
    assert len(unused) == 2
    assert all(len(lesson) == 4 for lesson in lessons)
    clash = [{"he": "a", "en": "same", "pos": "noun"}, {"he": "b", "en": "same", "pos": "noun"}, {"he": "c", "en": "other", "pos": "noun"}, {"he": "d", "en": "third", "pos": "noun"}, {"he": "e", "en": "fourth", "pos": "noun"}]
    packed, left = pack(clash)
    assert packed and all(len({row["en"] for row in lesson}) == len(lesson) for lesson in packed)
    assert any(row["he"] == "b" for row in left) or any(row["he"] == "b" for lesson in packed for row in lesson)
    print("self-test ok")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--cache", type=Path, default=CACHE)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if args.download:
        download(args.cache)
    data = build(args.cache)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps({"counts": data["counts"], "pool": data["pool"], "grammar": data["grammar"], "gaps": data["gaps"]}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
