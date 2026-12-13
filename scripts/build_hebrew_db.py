#!/usr/bin/env python3
"""Build the open Hebrew lexicon (he + nikud + en/ru/uk + Tatoeba examples).

Sources (all cached in .cache/, which is gitignored):
  * Kaikki.org English Wiktionary, Hebrew      (CC BY-SA 3.0)
  * Kaikki.org Russian Wiktionary, Иврит       (CC BY-SA 3.0)
  * Tatoeba heb/rus/ukr sentences + links      (CC BY 2.0 FR)
  * hermitdave/FrequencyWords he_50k           (CC BY-SA 4.0) -> freqRank
  * uk translations: Tatoeba heb-ukr pairs first, then local Ollama (he+ru+en -> uk)

Usage:
  python3 scripts/build_hebrew_db.py --limit 100          # test slice -> .cache/lexicon/lexicon.sample.json
  python3 scripts/build_hebrew_db.py --full               # full build -> packages/lexicon/data/lexicon.json
  python3 scripts/build_hebrew_db.py --limit 100 --no-ollama   # skip the uk LLM step

Progress of the Ollama step is kept in .cache/lexicon/uk_progress.json, so a rerun resumes.
Prints stats only; never dumps data to stdout beyond a few sample rows (--samples N).
"""
from __future__ import annotations

import argparse
import bz2
import gzip
import json
import re
import sys
import tarfile
import urllib.parse
import urllib.request
from pathlib import Path

try:
    import requests
except ImportError:  # pragma: no cover
    requests = None

try:
    from tqdm import tqdm
except ImportError:  # tqdm is optional
    def tqdm(it=None, **_kw):
        return it

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache"
KAIKKI = CACHE / "kaikki"
TATOEBA = CACHE / "tatoeba"
WORK = CACHE / "lexicon"
FULL_OUT = ROOT / "packages" / "lexicon" / "data" / "lexicon.json"
SAMPLE_OUT = WORK / "lexicon.sample.json"
UK_PROGRESS = WORK / "uk_progress.json"

OLLAMA = "http://localhost:11434"
MODEL_PREFS = ["qwen3:32b", "qwen3-coder:30b-a3b"]

NIQQUD = re.compile(r"[֑-ׇ]")
HEB_WORD = re.compile(r"^[א-ת׳״'\"-]+$")
ARCHAIC_TAGS = {"obsolete", "archaic", "dated", "historical", "poetic", "rare", "biblical", "slang-obscure"}
ARCHAIC_RU = ("устар", "архаич", "редк", "истор", "библ")
SKIP_POS = {"name", "root", "character", "symbol", "prefix", "suffix", "punct", "contraction",
            "unknown", "article", "infix", "circumfix", "combining_form"}
POS_MAP = {"adj": "adj", "adv": "adv", "noun": "noun", "verb": "verb", "intj": "intj", "num": "num",
           "prep": "prep", "pron": "pron", "conj": "conj", "phrase": "phrase", "det": "det",
           "particle": "particle", "proverb": "phrase", "prep_phrase": "phrase", "adv_phrase": "phrase",
           "postp": "prep"}
SPECIAL = re.compile(r"[\d@#$%^&*_=+<>\\|/~`\[\]{}()]")
FORM_OF = re.compile(r"^(alternative|alternate|obsolete|archaic|misspelling|abbreviation|initialism|"
                     r"inflection|plural|feminine|masculine|construct|past|present|future|"
                     r"imperative|passive|gerund|infinitive)\b.*\bof\b", re.I)

SOURCES = {
    "en": ("https://kaikki.org/dictionary/Hebrew/kaikki.org-dictionary-Hebrew.jsonl.gz", KAIKKI / "en-Hebrew.jsonl.gz"),
    "ru": ("https://kaikki.org/ruwiktionary/" + urllib.parse.quote("Иврит") + "/kaikki.org-dictionary-"
           + urllib.parse.quote("Иврит") + ".jsonl", KAIKKI / "ru-Hebrew.jsonl"),
    "uk": ("https://kaikki.org/ukwiktionary/" + urllib.parse.quote("Іврит") + "/kaikki.org-dictionary-"
           + urllib.parse.quote("Іврит") + ".jsonl", KAIKKI / "uk-Hebrew.jsonl"),
    "freq": ("https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/he/he_50k.txt",
             KAIKKI / "he_50k.txt"),
    "heb": ("https://downloads.tatoeba.org/exports/per_language/heb/heb_sentences.tsv.bz2", TATOEBA / "heb.tsv.bz2"),
    "rus": ("https://downloads.tatoeba.org/exports/per_language/rus/rus_sentences.tsv.bz2", TATOEBA / "rus.tsv.bz2"),
    "ukr": ("https://downloads.tatoeba.org/exports/per_language/ukr/ukr_sentences.tsv.bz2", TATOEBA / "ukr.tsv.bz2"),
    "links": ("https://downloads.tatoeba.org/exports/links.tar.bz2", TATOEBA / "links.tar.bz2"),
}


# ---------------------------------------------------------------- helpers
def plain(s: str) -> str:
    return NIQQUD.sub("", s).replace("־", "-").strip()


def download(key: str, optional: bool = False) -> Path | None:
    url, dest = SOURCES[key]
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"download {key}: {url}", file=sys.stderr)
    tmp = dest.with_suffix(dest.suffix + ".part")
    try:
        with requests.get(url, headers={"User-Agent": "biti-lexicon-build/1.0"}, stream=True, timeout=60) as r, \
                open(tmp, "wb") as f:
            r.raise_for_status()
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
        tmp.rename(dest)
        return dest
    except Exception as e:  # noqa: BLE001
        tmp.unlink(missing_ok=True)
        if optional:
            print(f"  skipped {key}: {e}", file=sys.stderr)
            return None
        raise


def read_jsonl(path: Path):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield json.loads(line)


def uniq(items, cap):
    seen, out = set(), []
    for x in items:
        x = x.strip()
        k = x.lower()
        if x and k not in seen:
            seen.add(k)
            out.append(x)
        if len(out) >= cap:
            break
    return out


def clean_gloss(g: str) -> str:
    g = re.sub(r"\s*\([^)]*\)\s*", " ", g)  # drop parenthetical notes
    g = re.sub(r"\s+", " ", g).strip(" .;:,")
    return g


def sense_ok_en(s: dict) -> bool:
    tags = set(s.get("tags", [])) | set(s.get("raw_tags", []))
    if tags & ARCHAIC_TAGS or "form-of" in tags or "alt-of" in tags:
        return False
    g = (s.get("glosses") or [""])[0]
    return bool(g) and not FORM_OF.match(g)


def sense_ok_ru(s: dict) -> bool:
    tags = " ".join(s.get("tags", []) + s.get("raw_tags", [])).lower()
    if any(m in tags for m in ARCHAIC_RU) or "form-of" in tags or "alt-of" in tags:
        return False
    g = (s.get("glosses") or [""])[0].lower()
    return bool(g) and not g.startswith(("форма ", "множественное число", "то же, что", "см."))


def vocalized_from_en(d: dict) -> str:
    for ht in d.get("head_templates", []) or []:
        wv = (ht.get("args") or {}).get("wv")
        if wv and plain(wv) == plain(d["word"]):
            return wv
        m = re.match(r"\s*([֐-׿־]+)", ht.get("expansion", ""))
        if m and NIQQUD.search(m.group(1)) and plain(m.group(1)) == plain(d["word"]):
            return m.group(1)
    for f in d.get("forms", []) or []:
        if "canonical" in f.get("tags", []) and NIQQUD.search(f["form"]) and plain(f["form"]) == plain(d["word"]):
            return f["form"]
    return ""


def translit_from_en(d: dict) -> str:
    for f in d.get("forms", []) or []:
        if "romanization" in f.get("tags", []):
            return f["form"]
    for ht in d.get("head_templates", []) or []:
        tr = (ht.get("args") or {}).get("tr")
        if tr:
            return tr
    return ""


# ---------------------------------------------------------------- lexicon
def build_entries(want: int | None) -> list[dict]:
    en_p, ru_p = download("en"), download("ru")
    freq_p = download("freq")
    uk_p = download("uk", optional=True)

    freq: dict[str, int] = {}
    for i, line in enumerate(freq_p.read_text(encoding="utf-8").splitlines(), 1):
        w = line.split(" ")[0]
        freq.setdefault(w, i)

    ent: dict[tuple[str, str], dict] = {}

    def slot(word: str, pos: str) -> dict | None:
        p = plain(word)
        if not p or not HEB_WORD.match(p) or SPECIAL.search(p):
            return None
        return ent.setdefault((p, pos), {"he": "", "hePlain": p, "translit": "", "pos": pos,
                                         "ru": [], "uk": [], "en": [], "examples": [], "freqRank": None})

    for d in tqdm(read_jsonl(en_p), desc="en dump", unit="e"):
        pos = POS_MAP.get(d.get("pos", ""))
        if not pos or d.get("pos") in SKIP_POS:
            continue
        gl = [clean_gloss((s.get("glosses") or [""])[0]) for s in d.get("senses", []) if sense_ok_en(s)]
        gl = [g for g in gl if g]
        if not gl:
            continue
        e = slot(d["word"], pos)
        if e is None:
            continue
        e["en"] = uniq(e["en"] + gl, 4)
        e["he"] = e["he"] or vocalized_from_en(d)
        e["translit"] = e["translit"] or translit_from_en(d)

    for d in tqdm(read_jsonl(ru_p), desc="ru dump", unit="e"):
        pos = POS_MAP.get(d.get("pos", ""))
        if not pos:
            continue
        gl = []
        for s in d.get("senses", []):
            if sense_ok_ru(s):
                gl += [clean_gloss(x) for x in re.split(r"[;,]", (s.get("glosses") or [""])[0])]
        gl = [g for g in gl if g]
        if not gl:
            continue
        e = slot(d["word"], pos)
        if e is None:
            continue
        e["ru"] = uniq(e["ru"] + gl, 4)
        if not e["he"] and NIQQUD.search(d["word"]):
            e["he"] = d["word"]

    if uk_p:  # optional ukwiktionary glossary
        for d in read_jsonl(uk_p):
            pos = POS_MAP.get(d.get("pos", ""))
            e = ent.get((plain(d["word"]), pos)) if pos else None
            if e is not None:
                gl = [clean_gloss(x) for s in d.get("senses", []) for x in re.split(r"[;,]", (s.get("glosses") or [""])[0])]
                e["uk"] = uniq(e["uk"] + [g for g in gl if g], 4)

    rows = [e for e in ent.values() if e["en"] or e["ru"]]
    for e in rows:
        e["he"] = e["he"] or e["hePlain"]
        e["freqRank"] = freq.get(e["hePlain"])
    # frequency-ranked words first; unranked ones follow, vocalized first
    rows.sort(key=lambda e: (e["freqRank"] is None, e["freqRank"] or 0, not NIQQUD.search(e["he"]), e["hePlain"]))
    if want:
        rows = [e for e in rows if e["freqRank"] is not None and e["ru"] and e["en"]][:want]
    return rows


# ---------------------------------------------------------------- Tatoeba
def read_sentences(key: str, wanted: set[str] | None = None) -> dict[str, str]:
    path = download(key)
    out = {}
    with bz2.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 3 and (wanted is None or parts[0] in wanted):
                out[parts[0]] = parts[2]
    return out


def load_links(heb_ids: set[str], target_ids: dict[str, set[str]]) -> dict[str, dict[str, str]]:
    """heb id -> {'rus': id, 'ukr': id}. Streams links.tar.bz2 once, cache keeps only heb rows."""
    cache = WORK / "links_heb.tsv"
    if not cache.exists():
        WORK.mkdir(parents=True, exist_ok=True)
        path = download("links")
        with tarfile.open(path, "r|bz2") as tar, open(cache, "w") as out:
            for m in tar:
                f = tar.extractfile(m)
                if f is None:
                    continue
                for raw in f:
                    a, _, b = raw.decode().rstrip("\n").partition("\t")
                    if a in heb_ids:
                        out.write(f"{a}\t{b}\n")
    res: dict[str, dict[str, str]] = {}
    for line in cache.read_text().splitlines():
        a, b = line.split("\t")
        for lang, ids in target_ids.items():
            if b in ids:
                res.setdefault(a, {}).setdefault(lang, b)
    return res


def good_sentence(s: str) -> bool:
    n = len(s.split())
    return 3 <= n <= 12 and not SPECIAL.search(s) and "http" not in s


def attach_examples(rows: list[dict], per_word: int = 2) -> int:
    heb_all = read_sentences("heb")
    heb = {i: s for i, s in heb_all.items() if good_sentence(s)}
    rus_all, ukr_all = read_sentences("rus"), read_sentences("ukr")
    links = load_links(set(heb), {"rus": set(rus_all), "ukr": set(ukr_all)})
    index: dict[str, list[dict]] = {}
    for e in rows:
        index.setdefault(e["hePlain"], []).append(e)
    n = 0
    for sid, s in heb.items():
        l = links.get(sid)
        if not l or "rus" not in l:  # an example must at least have ru
            continue
        toks = {t.strip(".,!?;:\"'()־") for t in plain(s).split()}
        for t in toks:
            for e in index.get(t, ()):
                if len(e["examples"]) < per_word and len(s.split()) <= 12:
                    e["examples"].append({"he": s, "ru": rus_all[l["rus"]], "uk": ukr_all.get(l.get("ukr", ""), "")})
                    n += 1
    for e in rows:  # shortest examples first is a nicer lesson fit
        e["examples"].sort(key=lambda x: len(x["he"]))
    return n


# ---------------------------------------------------------------- Ollama uk
def pick_model() -> str:
    tags = requests.get(f"{OLLAMA}/api/tags", timeout=10).json()["models"]
    names = {m["name"] for m in tags}
    for m in MODEL_PREFS:
        if m in names:
            return m
    raise SystemExit(f"no preferred model in Ollama; have {sorted(names)}")


def ollama_batch(model: str, items: list[dict], what: str) -> dict[str, list[str]]:
    sys_msg = ("You translate Hebrew learner-dictionary entries into Ukrainian. Input: JSON list of "
               "{i,he,pos,ru,en}. Use pos to pick the right sense. Reply ONLY JSON: "
               '{"r":[{"i":<same id>,"uk":["..."]}]}. ' +
               ("Each uk is 1-3 short natural Ukrainian glosses (lowercase, no explanations)."
                if what == "word" else
                "Each uk is one natural Ukrainian sentence translating the Hebrew; use ru as a meaning check."))
    r = requests.post(f"{OLLAMA}/api/chat", timeout=900, json={
        "model": model, "stream": False, "format": "json", "think": False,
        "options": {"temperature": 0.1},
        "messages": [{"role": "system", "content": sys_msg},
                     {"role": "user", "content": json.dumps(items, ensure_ascii=False, separators=(",", ":"))}]})
    r.raise_for_status()
    data = json.loads(r.json()["message"]["content"])
    out = {}
    for it in data.get("r", []):
        v = it.get("uk")
        v = [v] if isinstance(v, str) else v
        if isinstance(v, list) and v:
            out[str(it.get("i"))] = [str(x).strip() for x in v if str(x).strip()][:3]
    return out


def translate_uk(rows: list[dict], batch: int = 40) -> tuple[int, int]:
    if requests is None:
        raise SystemExit("pip install requests")
    model = pick_model()
    prog = json.loads(UK_PROGRESS.read_text()) if UK_PROGRESS.exists() else {}

    def save():
        WORK.mkdir(parents=True, exist_ok=True)
        UK_PROGRESS.write_text(json.dumps(prog, ensure_ascii=False, separators=(",", ":")))

    # words
    todo = [e for e in rows if not e["uk"]]
    for e in todo:
        k = f"w:{e['hePlain']}:{e['pos']}"
        if k in prog:
            e["uk"] = prog[k]
    todo = [e for e in todo if not e["uk"]]
    for b in tqdm(range(0, len(todo), batch), desc="uk words", unit="batch"):
        chunk = todo[b:b + batch]
        items = [{"i": str(j), "he": e["he"], "pos": e["pos"], "ru": e["ru"][:3], "en": e["en"][:3]}
                 for j, e in enumerate(chunk)]
        res = ollama_batch(model, items, "word")
        for j, e in enumerate(chunk):
            if str(j) in res:
                e["uk"] = prog[f"w:{e['hePlain']}:{e['pos']}"] = res[str(j)]
        save()
    # examples lacking uk
    ex = [x for e in rows for x in e["examples"]]
    for x in ex:
        k = f"s:{x['he']}"
        if not x["uk"] and k in prog:
            x["uk"] = prog[k]
    ex = [x for x in ex if not x["uk"]]
    for b in tqdm(range(0, len(ex), batch), desc="uk examples", unit="batch"):
        chunk = ex[b:b + batch]
        items = [{"i": str(j), "he": x["he"], "pos": "sentence", "ru": [x["ru"]], "en": []} for j, x in enumerate(chunk)]
        res = ollama_batch(model, items, "sentence")
        for j, x in enumerate(chunk):
            if str(j) in res:
                x["uk"] = prog[f"s:{x['he']}"] = res[str(j)][0]
        save()
    miss_w = sum(1 for e in rows if not e["uk"])
    miss_x = sum(1 for e in rows for x in e["examples"] if not x["uk"])
    return miss_w, miss_x


# ---------------------------------------------------------------- main
def main() -> None:
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--limit", type=int, help="test slice: top N frequent words with ru+en")
    g.add_argument("--full", action="store_true")
    ap.add_argument("--no-ollama", action="store_true")
    ap.add_argument("--samples", type=int, default=0, help="print N sample rows")
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()

    rows = build_entries(a.limit)
    n_ex = attach_examples(rows)
    miss = (None, None)
    if not a.no_ollama:
        miss = translate_uk(rows)
    out = a.out or (SAMPLE_OUT if a.limit else FULL_OUT)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"words={len(rows)} vocalized={sum(1 for e in rows if NIQQUD.search(e['he']))} "
          f"with_translit={sum(1 for e in rows if e['translit'])} with_freq={sum(1 for e in rows if e['freqRank'])} "
          f"examples={n_ex} uk_words={sum(1 for e in rows if e['uk'])} uk_missing={miss} "
          f"-> {out.relative_to(ROOT)} ({out.stat().st_size // 1024} KiB)")
    for e in rows[: a.samples]:
        print(json.dumps({**e, "examples": e["examples"][:1]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
