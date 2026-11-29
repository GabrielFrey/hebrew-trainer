#!/usr/bin/env python3
"""Second sense pass: OpenSubtitles alignments plus open dictionaries.

OpenSubtitles word alignments (OPUS v2018 he–en and he–ru) pick the everyday
sense when Kaikki's first sense is a rare homograph. No subtitle line is
stored. Russian wording comes from a dictionary when one matches the chosen
English gloss:

- wikidict-ru / wikidict-en (Wikidata sitelinks, CC0) confirm a gloss only
  when that Hebrew key has a single title and the Russian word is already it
- OpenRussian (CC BY-SA 4.0), Russian headwords with English translations.
  OpenRussian has no Hebrew lemmas.

Tanzil and TED2020 are not used. Their terms forbid redistributing the text
in this app.

Hebrew fields are not modified.

    python3 scripts/apply_opus_senses.py --dry-run
    python3 scripts/apply_opus_senses.py --write
"""
from __future__ import annotations

import argparse
import gzip
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from apply_sense_glosses import (  # noqa: E402
    OVERRIDES,
    disambiguate,
    in_kaikki,
    load_senses,
)

ROOT = Path(__file__).resolve().parents[1]
LESSONS = ROOT / "apps" / "mobile" / "content" / "sourced-lessons.json"
EXPECTED = ROOT / "apps" / "mobile" / "content" / "expected-senses.json"
DATA = Path("/tmp/dictsrc")
KAIKKI = Path("/tmp/kaikki/kaikki.jsonl")
RANK_LOCK = 200

# The attached example shows the rare sense. Corpus use is the question
# particle / purpose clause, which is what a learner meets.
FORCE = {
    "האם": ("whether", "ли", "opus"),
    "כדי": ("in order to", "чтобы", "opus"),
}

IRREG = {
    "was": "be", "were": "be", "been": "be", "is": "be", "are": "be", "am": "be",
    "said": "say", "says": "say", "saying": "say", "told": "tell",
    "went": "go", "gone": "go", "goes": "go", "going": "go",
    "came": "come", "comes": "come", "coming": "come",
    "did": "do", "does": "do", "done": "do", "doing": "do",
    "had": "have", "has": "have", "got": "have", "having": "have",
    "could": "can", "couldn": "can",
    "wanted": "want", "wants": "want",
    "asked": "ask", "knew": "know", "knows": "know", "known": "know", "knowing": "know",
    "saw": "see", "seen": "see", "sees": "see", "seeing": "see",
    "took": "take", "taken": "take", "takes": "take", "taking": "take",
    "made": "make", "makes": "make", "making": "make",
    "found": "find", "finds": "find", "finding": "find",
    "died": "die", "dies": "die", "dying": "die",
    "left": "leave", "leaves": "leave", "leaving": "leave",
    "thought": "think", "thinks": "think", "thinking": "think",
    "felt": "feel", "feels": "feel", "feeling": "feel",
    "happened": "happen", "happens": "happen", "happening": "happen",
    "loved": "love", "loves": "love", "loving": "love",
    "arrived": "arrive", "arrives": "arrive",
    "minutes": "minute", "seconds": "second", "hours": "hour",
    "children": "child", "men": "man", "women": "woman",
    "better": "good", "best": "good", "pretty": "pretty",
    "talking": "talk", "talks": "talk", "spoke": "speak", "spoken": "speak",
    "sorry": "sorry", "sure": "sure",
    "mr": "mr", "these": "these", "those": "those",
    "else": "other", "another": "other", "other": "other",
    "friends": "friend", "friend": "friend",
    "money": "money", "cash": "money",
    "beautiful": "beautiful", "nice": "nice",
    "give": "give", "let": "let",
    "there": "there", "here": "here",
    "me": "me", "any": "any", "no": "no",
    "under": "under", "against": "against",
    "should": "should", "must": "must", "worth": "worth",
    "city": "city", "town": "city",
    "night": "night", "close": "close", "near": "near",
    "except": "except", "luck": "luck", "lucky": "luck",
    "matter": "matter", "mind": "matter",
    "rifle": "rifle", "chapter": "chapter", "episode": "chapter",
    "sleeping": "sleep", "asleep": "sleep",
    "myself": "myself", "where": "where",
    "power": "power", "force": "power",
    "contact": "contact", "connection": "contact",
    "terrible": "terrible", "awful": "terrible", "horrible": "terrible",
    "honey": "honey", "baby": "honey", "babe": "honey",
    "gotta": "must", "owe": "owe",
    "divine": "divine",
    "currently": "currently",
    "about": "about", "while": "while", "during": "during",
    "ever": "ever", "world": "world", "never": "never",
    "island": "island",
    "lawyer": "lawyer", "attorney": "lawyer",
    "joseph": "joseph", "josef": "joseph",
    "man": "man", "anyone": "anyone",
    "good": "good",
    "know": "know",
    "see": "see", "watch": "see",
    "trust": "trust",
    "probably": "sure",
    "gotta": "must", "gonna": "go", "wanna": "want", "kinda": "quite",
    "different": "other",
    "buddy": "friend", "mate": "friend", "pal": "friend",
    "мистер": "mr",
}

BROKEN = {"couldn", "wasn", "isn", "aren", "didn", "don", "won", "hasn", "haven", "wouldn", "shouldn", "mustn", "weren"}
# A bare alignment onto these is the English sentence's grammar, not the Hebrew word.
STOP = set("the a an to of and in on for is are was were be do did does i you he she it we they that this with from at as or not no yes oh so".split())
# Don't ask OpenRussian for these; the hit is a random frequent word.
SKIP_RU_KEY = {"of", "to", "for", "on", "in", "at", "by", "as", "and", "a", "an", "the"}
DISPLAY = {
    "mr": "Mr.",
    "other": "other",
    "friend": "a friend",
    "money": "money",
    "beautiful": "beautiful",
    "pretty": "pretty",
    "nice": "nice",
    "these": "these",
    "those": "those",
    "sure": "sure",
    "give": "to give",
    "let": "to let",
    "know": "to know",
    "see": "to see",
    "talk": "talking",
    "there": "there",
    "here": "here",
    "me": "me",
    "any": "any",
    "no": "no",
    "minute": "a minute",
    "sleep": "to sleep",
    "under": "under",
    "against": "against",
    "should": "should",
    "must": "must",
    "city": "a city",
    "night": "night",
    "close": "close",
    "luck": "luck",
    "matter": "matter",
    "rifle": "a rifle",
    "chapter": "a chapter",
    "myself": "myself",
    "where": "where",
    "power": "power",
    "contact": "contact",
    "terrible": "terrible",
    "honey": "honey",
    "owe": "to owe",
    "good": "good",
    "trust": "to trust",
    "man": "a man",
    "about": "about",
    "while": "while",
    "sorry": "sorry",
    "island": "an island",
    "lawyer": "a lawyer",
    "divine": "divine",
    "currently": "currently",
    "worth": "worth",
    "ever": "ever",
    "world": "world",
    "never": "never",
    "anyone": "anyone",
    "say": "to say",
    "be": "to be",
    "happen": "to happen",
    "come": "to come",
    "go": "to go",
    "have": "to have",
    "want": "to want",
    "take": "to take",
    "make": "to make",
    "find": "to find",
    "die": "to die",
    "leave": "to leave",
    "think": "to think",
    "feel": "to feel",
    "arrive": "to arrive",
    "love": "to love",
    "tell": "to tell",
    "speak": "to speak",
    "can": "can",
    "do": "to do",
}


def plain_he(value: str) -> str | None:
    text = (value or "").strip()
    if " " in text or len(text) < 2:
        return None
    token = "".join(ch for ch in text if not (0x0591 <= ord(ch) <= 0x05C7))
    if len(token) < 2 or any(not ("\u05D0" <= ch <= "\u05EA") for ch in token):
        return None
    return token


def lemma(word: str) -> str:
    text = (word or "").lower().strip("'.")
    if any("\u0400" <= ch <= "\u04FF" for ch in text):
        return text
    if text in BROKEN:
        return ""
    if text in IRREG:
        return IRREG[text]
    if len(text) > 5 and text.endswith("ing"):
        stem = text[:-3]
        if len(stem) > 3 and stem.endswith(stem[-1]):
            stem = stem[:-1]
        return IRREG.get(stem, stem)
    if len(text) > 4 and text.endswith("ed"):
        stem = text[:-2]
        if len(stem) > 3 and stem.endswith(stem[-1]):
            stem = stem[:-1]
        return IRREG.get(stem, stem)
    if len(text) > 4 and text.endswith("s") and not text.endswith(("ss", "us", "is", "ous", "ics")):
        stem = text[:-2] if text.endswith("es") and (text[-3] in "sxz" or text.endswith(("ches", "shes"))) else text[:-1]
        return IRREG.get(stem, stem)
    return text


def tokens(text: str) -> list[str]:
    expanded = text or ""
    expanded = re.sub(r"(?i)\bdon't\b", "do not", expanded)
    expanded = re.sub(r"(?i)\bdoesn't\b", "does not", expanded)
    expanded = re.sub(r"(?i)\bisn't\b", "is not", expanded)
    expanded = re.sub(r"(?i)\baren't\b", "are not", expanded)
    expanded = re.sub(r"(?i)\bwasn't\b", "was not", expanded)
    expanded = re.sub(r"(?i)\bweren't\b", "were not", expanded)
    expanded = re.sub(r"(?i)\bcan't\b", "cannot", expanded)
    expanded = re.sub(r"(?i)\bcouldn't\b", "could not", expanded)
    expanded = re.sub(r"(?i)\bwon't\b", "will not", expanded)
    expanded = re.sub(r"(?i)\bdidn't\b", "did not", expanded)
    expanded = re.sub(r"(?i)n't\b", " not", expanded)
    return re.findall(r"[A-Za-z']+", expanded)


def gloss_lemmas(gloss: str) -> set[str]:
    return {lemma(tok) for tok in tokens(gloss) if lemma(tok)}


def load_alignments(path: Path, he_idx: int, tgt_idx: int, cyrillic: bool) -> dict[str, dict[str, int]]:
    """Hebrew token -> surface -> count. Title Case is kept so names can be dropped."""
    counts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    with gzip.open(path, "rt", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 4:
                continue
            try:
                count = int(float(parts[0]))
            except ValueError:
                continue
            hebrew = plain_he(parts[he_idx])
            target = parts[tgt_idx].strip()
            if not hebrew or not target or len(target.split()) > (2 if cyrillic else 1):
                continue
            if cyrillic:
                if not any("\u0400" <= ch <= "\u04FF" for ch in target):
                    continue
            elif not all(ch.isalpha() or ch in "-'" for ch in target):
                continue
            if lemma(target) in BROKEN or not lemma(target):
                continue
            counts[hebrew][target] += count
    return counts


def dominant(surfaces: dict[str, int]) -> tuple[str, int, int] | None:
    """Return (lemma, count, second_count) after dropping names and broken tokens."""
    grouped: dict[str, int] = defaultdict(int)
    lower_count: dict[str, int] = defaultdict(int)
    upper_count: dict[str, int] = defaultdict(int)
    for surface, count in surfaces.items():
        key = lemma(surface)
        if not key:
            continue
        grouped[key] += count
        if surface[:1].isupper():
            upper_count[key] += count
        else:
            lower_count[key] += count
    ranked = []
    for key, count in grouped.items():
        if upper_count[key] > lower_count[key] * 2 and key not in {"mr"}:
            continue
        ranked.append((count, key))
    ranked.sort(reverse=True)
    if not ranked:
        return None
    second = ranked[1][0] if len(ranked) > 1 else 0
    return ranked[0][1], ranked[0][0], second


def example_has(example: str, wanted: set[str]) -> bool:
    found = {lemma(tok) for tok in tokens(example) if lemma(tok)}
    for left in found:
        for right in wanted:
            if not left or not right:
                continue
            if left == right:
                return True
            if min(len(left), len(right)) >= 5 and (left.startswith(right) or right.startswith(left)):
                return True
    return False


# A negated English word aligned through a phrase such as חסר תועלת "useless".
REJECT_GLOSS = {"useless", "impossible", "unhappy", "nobody", "nothing"}


def surface_for(surfaces: dict[str, int], key: str) -> str:
    ranked = sorted(
        ((count, surface.lower()) for surface, count in surfaces.items() if lemma(surface) == key and not surface[:1].isupper()),
        reverse=True,
    )
    if not ranked:
        return DISPLAY.get(key, key)
    best_count, best = ranked[0]
    for count, surface in ranked:
        if surface == key and count >= best_count * 0.25:
            return surface
    return best


def load_openrussian(directory: Path) -> tuple[dict[str, dict[str, str]], dict[str, str], dict[str, int]]:
    """First English gloss of each Russian headword. Earlier rows win inside a file."""
    tables: dict[str, dict[str, str]] = {name: {} for name in ("other", "verb", "adj", "noun")}
    primary: dict[str, str] = {}
    rank: dict[str, int] = {}
    files = {
        "other": directory / "others.csv",
        "verb": directory / "verbs.csv",
        "adj": directory / "adjectives.csv",
        "noun": directory / "nouns.csv",
    }
    for bucket, path in files.items():
        with path.open(encoding="utf-8") as handle:
            next(handle)
            row = 0
            for line in handle:
                row += 1
                parts = line.rstrip("\n").split("\t")
                if len(parts) < 3 or not parts[0] or not parts[2]:
                    continue
                russian = parts[0].strip()
                if not any("\u0400" <= ch <= "\u04FF" for ch in russian):
                    continue
                rank.setdefault(russian, row)
                alternatives = [item.strip().lower() for item in re.split(r"\s*[,;]\s*", parts[2]) if item.strip()]
                if not alternatives:
                    continue
                primary.setdefault(russian, alternatives[0])
                for alternative in alternatives[:4]:
                    if len(alternative) < 2:
                        continue
                    tables[bucket].setdefault(alternative, russian)
    return tables, primary, rank


def lookup_openrussian(
    gloss: str, pos: str, tables: dict[str, dict[str, str]], rank: dict[str, int]
) -> str:
    raw = gloss.lower().strip()
    raw = re.sub(r"^(?:to|a|an|the)\s+", "", raw)
    raw = re.sub(r"\s*\([^)]*\)\s*", "", raw).strip(" .")
    keys = [raw]
    head = re.split(r"\s*[,;/]\s*", raw)[0].strip()
    if head and head != raw:
        keys.append(head)
    keys.extend(alias for key in list(keys) for alias in SYNONYMS.get(key, ()))
    order = {
        "verb": ("verb", "other", "adj", "noun"),
        "noun": ("noun", "other", "adj", "verb"),
        "adj": ("adj", "other", "verb", "noun"),
        "adv": ("other", "adj", "verb", "noun"),
    }.get(pos, ("other", "verb", "adj", "noun"))
    hits: list[str] = []
    for key in keys:
        if not key or key in SKIP_RU_KEY or len(key) < 2:
            continue
        for bucket in order:
            hit = tables[bucket].get(key)
            if hit:
                hits.append(hit)
                break
    if not hits:
        return ""
    return min(hits, key=lambda item: rank.get(item, 10**9))


def load_wikidict(directory: Path) -> dict[str, list[tuple[str, str]]]:
    english: dict[str, list[str]] = defaultdict(list)
    russian: dict[str, list[str]] = defaultdict(list)
    for line in (directory / "he-en_wiki.txt").read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) >= 2:
            english[parts[0]].append(parts[1])
    for line in (directory / "he-ru_wiki.txt").read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) >= 2:
            russian[parts[0]].append(parts[1])
    paired: dict[str, list[tuple[str, str]]] = {}
    for key, titles in english.items():
        ru_titles = russian.get(key) or []
        if len(titles) != 1 or len(ru_titles) != 1:
            continue
        rows = []
        for index, title in enumerate(titles):
            if re.search(r"(?i)disambiguation|\bletter\b|\balbum\b|\bfilm\b|\bsong\b|\bgenus\b", title):
                continue
            cleaned = re.sub(r"\s*\([^)]*\)", "", title).strip()
            if not cleaned or not re.search(r"[A-Za-z]", cleaned):
                continue
            ru = ""
            if index < len(ru_titles):
                ru = re.sub(r"\s*\([^)]*\)", "", ru_titles[index]).strip()
            if ru and not any("\u0400" <= ch <= "\u04FF" for ch in ru):
                ru = ""
            rows.append((cleaned, ru))
        if rows:
            paired[key] = rows
    return paired


def wiki_russian(key: str, gloss: str, wiki: dict[str, list[tuple[str, str]]]) -> str:
    wanted = gloss_lemmas(gloss)
    if not wanted:
        return ""
    for title, russian in wiki.get(key, []):
        if gloss_lemmas(title) & wanted and russian and len(russian.split()) <= 3:
            return russian
    return ""


def openrussian_heads(tables: dict[str, dict[str, str]]) -> set[str]:
    heads: set[str] = set()
    for table in tables.values():
        heads.update(table.values())
    return heads


# Learner synonyms that OpenRussian splits across the first gloss.
SYNONYMS = {
    "city": ("town",),
    "town": ("city",),
    "lawyer": ("attorney", "advocate"),
    "attorney": ("lawyer",),
    "mr": ("mister",),
    "out": ("outside", "outwards"),
    "outside": ("out",),
}
# One-letter and pronoun alignments are subtitle noise for a content gloss.
RU_NOISE = {"о", "в", "и", "а", "к", "с", "у", "я", "ты", "он", "мы", "вы", "их", "ее", "её", "сих"}


def load_enru(path: Path) -> dict[str, dict[str, int]]:
    """Russian surface -> English surface -> count, from the OpenSubtitles en-ru dictionary."""
    table: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    with gzip.open(path, "rt", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 4:
                continue
            english, russian = parts[2].strip().lower(), parts[3].strip().lower()
            if not english or not russian or len(english.split()) > 4 or len(russian.split()) > 3:
                continue
            if not any("\u0400" <= ch <= "\u04FF" for ch in russian):
                continue
            try:
                count = int(float(parts[0]))
            except ValueError:
                continue
            table[russian][english] += count
    return table


def enru_score(table: dict[str, dict[str, int]], russian: str, wanted: set[str]) -> int:
    def once(surface: str) -> int:
        total = 0
        for english, count in (table.get(surface) or {}).items():
            raw = {tok.lower() for tok in tokens(english)}
            if raw & wanted or gloss_lemmas(english) & wanted:
                total += count
        return total

    direct = once(russian)
    if direct or " " not in russian:
        return direct
    return max(once(part) for part in russian.split())


def wanted_lemmas(gloss: str) -> set[str]:
    raw = {tok.lower() for tok in tokens(gloss)}
    # "times" must not collapse to "time" (время). Keep a shorter lemma only when
    # it is not merely the plural or -ing of a gloss token.
    folded = set()
    for item in gloss_lemmas(gloss):
        if any(tok != item and tok.startswith(item) and len(tok) - len(item) <= 3 for tok in raw):
            continue
        folded.add(item)
    wanted = {item for item in (raw | folded) if item not in STOP}
    if not wanted:
        wanted = raw or gloss_lemmas(gloss)
    extra = {alias for item in wanted for alias in SYNONYMS.get(item, ())}
    return wanted | extra


def choose_russian(
    key: str,
    gloss: str,
    changed: bool,
    alignments: dict[str, dict[str, int]],
    primary: dict[str, str],
    wiki: dict[str, list[tuple[str, str]]],
    enru: dict[str, dict[str, int]],
    tables: dict[str, dict[str, str]],
    rank: dict[str, int],
    pos: str,
) -> tuple[str, str]:
    """Russian from a dictionary headword the corpora agree on, else the aligned surface."""
    wanted = wanted_lemmas(gloss)
    surfaces = alignments.get(key) or {}
    best: tuple[int, str, str] | None = None
    for surface, count in sorted(surfaces.items(), key=lambda item: -item[1])[:12]:
        if count < 15:
            break
        bare = surface.lower()
        if bare in RU_NOISE or len(bare) < 2:
            continue
        if surface[:1].isupper() and surfaces.get(bare, 0) * 2 < count and bare not in {"мистер"}:
            continue
        score = enru_score(enru, bare, wanted)
        if gloss_lemmas(primary.get(bare, "")) & wanted:
            score = max(score, count)
        if score <= 0:
            continue
        origin = "dictionary:openrussian" if bare in primary else "opus:opensubtitles"
        if best is None or score > best[0]:
            best = (score, bare, origin)
    cited = lookup_openrussian(gloss, pos, tables, rank)
    if cited and cited not in RU_NOISE:
        cite_score = enru_score(enru, cited, wanted)
        if gloss_lemmas(primary.get(cited, "")) & wanted:
            cite_score = max(cite_score, 1)
        # A headword that never aligns with this Hebrew word does not outvote one that does.
        aligned = {surface.lower() for surface in surfaces}
        if cite_score >= 40 and (best is None or (cited in aligned and cite_score >= best[0])):
            best = (cite_score, cited, "dictionary:openrussian")
    if best and best[0] >= 20:
        return best[1], best[2]
    titles = wiki.get(key) or []
    if len(titles) == 1:
        title, russian = titles[0]
        russian = russian[:1].lower() + russian[1:] if russian else ""
        if russian and len(russian.split()) <= 3 and gloss_lemmas(title) & wanted and russian not in RU_NOISE:
            return russian, "dictionary:wikidict-ru"
    return "", ""


def dictionary_confirms(russian: str, gloss: str, primary: dict[str, str]) -> bool:
    """The Russian already on the row is an OpenRussian headword for this gloss."""
    head = re.split(r"[\s,;/]+", (russian or "").strip())[0].strip(".").lower()
    if not head:
        return False
    return bool(gloss_lemmas(primary.get(head, "")) & wanted_lemmas(gloss))


def choose_english(word: dict, english_align: dict[str, dict[str, int]]) -> tuple[str, str] | None:
    """Return (gloss, sense_source) when OpenSubtitles should replace the gloss."""
    key = word["unpointed"]
    if key in FORCE:
        return FORCE[key][0], "opus"
    if key in OVERRIDES:
        return None
    if word.get("sense_source") not in {"kaikki_first", "frequency"} and not word.get("sense_flag"):
        return None
    found = dominant(english_align.get(key) or {})
    if not found:
        return None
    key_lemma, count, second = found
    if count < 800 or count < second * 2.5:
        return None
    if key_lemma in STOP and not example_has(word.get("example_en") or "", {key_lemma}):
        return None
    if key_lemma in REJECT_GLOSS:
        return None
    current = gloss_lemmas(word.get("en") or "")
    if key_lemma in current:
        return None
    example = word.get("example_en") or ""
    supports_new = example_has(example, {key_lemma})
    supports_old = example_has(example, current)
    if supports_old and not supports_new:
        return None
    if not supports_new and not (count >= 3000 and count >= second * 3 and not supports_old):
        return None
    return surface_for(english_align.get(key) or {}, key_lemma), "opus"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if not args.write and not args.dry_run:
        args.dry_run = True

    english_align = load_alignments(DATA / "en-he.dic.gz", 3, 2, False)
    russian_align = load_alignments(DATA / "he-ru.dic.gz", 2, 3, True)
    enru = load_enru(DATA / "en-ru.dic.gz")
    openrussian, primary, rank = load_openrussian(DATA)
    wiki = load_wikidict(DATA)
    senses = load_senses(KAIKKI) if KAIKKI.exists() else {}
    data = json.loads(LESSONS.read_text(encoding="utf-8"))

    en_changes = []
    ru_dictionary = defaultdict(int)
    ru_kept_llm = 0
    for lesson in data["lessons"]:
        for word in lesson["vocabulary"]:
            key = word["unpointed"]
            before_en = word["en"]
            before_ru = word.get("ru") or ""
            chosen = choose_english(word, english_align)
            if key in FORCE:
                word["en"] = FORCE[key][0]
                word["ru"] = FORCE[key][1]
                word["sense_source"] = "opus"
                word["ru_source"] = "dictionary:openrussian"
                if not in_kaikki(word["en"], senses.get(key, [])):
                    word["sense_flag"] = "missing"
                elif "sense_flag" in word:
                    del word["sense_flag"]
            elif chosen:
                gloss, source = chosen
                russian, origin = choose_russian(
                    key, gloss, True, russian_align, primary, wiki, enru, openrussian, rank, str(word.get("pos") or "")
                )
                if russian or dictionary_confirms(word.get("ru") or "", gloss, primary):
                    word["en"] = gloss
                    word["sense_source"] = source
                    if russian:
                        word["ru"] = russian
                        word["ru_source"] = origin
                    if senses and not in_kaikki(gloss, senses.get(key, [])):
                        word["sense_flag"] = "missing"
                    elif "sense_flag" in word and in_kaikki(gloss, senses.get(key, [])):
                        del word["sense_flag"]
                    chosen = (gloss, source)
                else:
                    chosen = None
            if key in FORCE:
                russian, origin = FORCE[key][1], "dictionary:openrussian"
            elif chosen:
                russian, origin = "", ""
            else:
                # Keep the Russian wording. A dictionary may only confirm it, or fill a
                # unique Wikidata pair when the current gloss is not already a headword.
                russian, origin = "", ""
                if dictionary_confirms(word.get("ru") or "", word["en"], primary):
                    origin = "dictionary:openrussian"
                else:
                    # A Wikipedia title may confirm the gloss already written. It does
                    # not replace it: the titles are articles (Хоум, Плечо), not lexemes.
                    listed = wiki_russian(key, word["en"], wiki)
                    head = re.split(r"[\s,;/]+", (word.get("ru") or "").strip())[0].strip(".").lower()
                    if listed and head == listed.lower():
                        origin = "dictionary:wikidict-ru"
            if not chosen:
                if origin == "dictionary:openrussian" and not russian:
                    word["ru_source"] = origin
                    ru_dictionary[origin] += 1
                elif russian and origin:
                    word["ru"] = russian[:1].lower() + russian[1:]
                    word["ru_source"] = origin
                    ru_dictionary[origin] += 1
                else:
                    word["ru_source"] = "llm"
                    ru_kept_llm += 1
            if word["en"] != before_en or word.get("ru") != before_ru:
                en_changes.append(
                    (
                        word.get("freq_rank") or 99999,
                        key,
                        before_en,
                        word["en"],
                        before_ru,
                        word.get("ru"),
                        word.get("sense_source"),
                        word.get("ru_source"),
                        (word.get("example_en") or "")[:70],
                    )
                )

    expected: dict[tuple, dict] = {}
    for lesson in data["lessons"]:
        for word in lesson["vocabulary"]:
            rank = word.get("freq_rank") or 99999
            if rank > RANK_LOCK:
                continue
            # One spelling can have two real senses (דרך "through" and "a way").
            # Each row is locked with its own sentence, not copied from the first row.
            ident = (word["unpointed"], word.get("example_en") or "", word["en"], word["ru"], word["sense_source"])
            if ident not in expected:
                expected[ident] = {
                    "he": word["unpointed"],
                    "rank": rank,
                    "en": word["en"],
                    "ru": word["ru"],
                    "sense_source": word["sense_source"],
                    "example_en": word.get("example_en") or "",
                }
    protected = {row["he"] for row in expected.values()}
    for lesson in data["lessons"]:
        disambiguate(lesson, protected)

    sources = defaultdict(int)
    ru_sources = defaultdict(int)
    flagged = 0
    for lesson in data["lessons"]:
        for word in lesson["vocabulary"]:
            sources[word.get("sense_source")] += 1
            ru_sources[word.get("ru_source")] += 1
            if word.get("sense_flag"):
                flagged += 1
    english_changed = sum(1 for row in en_changes if row[2] != row[3])
    print(
        f"english changed {english_changed}; rows touched {len(en_changes)}; "
        f"sense {dict(sources)}; ru {dict(ru_sources)}; flagged {flagged}; locked {len(expected)}"
    )
    for row in sorted(en_changes, key=lambda item: (item[0], item[1])):
        if row[2] == row[3]:
            continue
        print(f"{row[0]:6} {row[1]} | {row[2][:36]} => {row[3]} | {row[4]} => {row[5]} | {row[6]} {row[7]} | {row[8]}")

    if not args.write:
        return

    note = (
        "Hebrew–Russian word glosses: sense_source is tatoeba, opus, dictionary, "
        "frequency, kaikki_first, or llm. ru_source is dictionary:<dataset> when a "
        "Wikidata sitelink or OpenRussian entry matches the gloss, opus:opensubtitles "
        "when the Russian word is the dominant OpenSubtitles alignment, otherwise llm. "
        "sense_flag missing means that wording is not in the Kaikki entry. "
        "Subtitle text is not stored. Hebrew text is unchanged."
    )
    data["gaps"] = [note if str(gap).startswith("Hebrew–Russian word glosses:") else gap for gap in data["gaps"]]
    expected_rows = sorted(expected.values(), key=lambda row: (row["rank"], row["he"]))
    EXPECTED.write_text(
        json.dumps(
            {
                "n": RANK_LOCK,
                "note": "Everyday sense of each sourced spelling with frequency rank 1–200. The lesson test requires these glosses.",
                "words": expected_rows,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    LESSONS.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
