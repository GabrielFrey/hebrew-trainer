#!/usr/bin/env python3
"""Plan new lessons for words used in lessons but missing from every word list.

Reads content/review/undeclared-words-ru.csv, asks the local Ollama for the
dictionary form, vowel marks, transcription and a topic of each word, and writes
content/review/undeclared-words-plan.csv. Results are cached per batch, so a
stopped run resumes. Does not touch course content.

  python3 scripts/plan_undeclared_words.py [--limit N] [--model qwen3:32b]
"""
import argparse, csv, hashlib, json, pathlib, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "content/review/undeclared-words-ru.csv"
OUT = ROOT / "content/review/undeclared-words-plan.csv"
CACHE = ROOT / "content/review/imports/cache/plan"
TOPICS = ["family", "home", "food", "body-health", "clothes", "nature-weather", "animals", "city-transport",
          "work-money", "school-learning", "time-calendar", "travel", "feelings-character", "communication-tech",
          "religion-culture", "state-society", "verbs-everyday", "adjectives", "other"]
PROMPT = """You are a Hebrew lexicographer. For each Hebrew word form below give its dictionary form.
Return ONLY a JSON array, same order, one object per word:
{{"w": word as given, "lemma": unpointed dictionary form (verb: past 3rd person masc. sg.; noun: singular without prefix/suffix; adjective: masc. sg.), "pointed": lemma with full nikud, "tr": Latin transcription of the pointed lemma with stress accent, "ru": short Russian gloss of the lemma, "pos": noun|verb|adj|adv|prep|other, "topic": one of {topics}}}
Use the given Russian translation as a hint about the sense.
Rules: "tr" is simple modern Israeli transcription as in a phrasebook (kh for ח/כ, sh, ts, ai, ei; stress marked with an acute accent), NOT academic (no macrons, no ʾ ʿ). The pointed lemma must have the correct vowels of the real word: noun גשם = גֶּשֶׁם (geshem), verb קיבל = קִבֵּל (kibél), היה = הָיָה (hayá), איש = אִישׁ (ish). Spell the lemma in modern full spelling (with yod/vav). For a form with a prefix (ה, ב, ל, מ, ש, כ, ו) give the lemma WITHOUT the prefix. A bare preposition or particle is pos "other".
Words:
{items}"""


def ask(model, batch):
    items = "\n".join(f"{i+1}. {r['Слово']} — {(r['Исправленный перевод (RU)'] or r['Перевод (RU)'])}" for i, r in enumerate(batch))
    body = json.dumps({"model": model, "stream": False, "think": False, "format": "json",
                       "options": {"temperature": 0, "num_ctx": 8192},
                       "messages": [{"role": "user", "content": PROMPT.format(topics=", ".join(TOPICS), items=items)
                                     + '\nWrap the array as {"items":[...]}.'}]}).encode()
    req = urllib.request.Request("http://localhost:11434/api/chat", body, {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        return json.loads(json.loads(r.read())["message"]["content"])["items"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--model", default="qwen3:32b")
    ap.add_argument("--batch", type=int, default=25)
    a = ap.parse_args()
    rows = list(csv.DictReader(open(SRC, encoding="utf-8-sig")))
    work = [r for r in rows if not r["Решение"].startswith("вариант написания") and "(имя)" not in r["Перевод (RU)"]
            and "(фамилия)" not in r["Перевод (RU)"]
            and "имя)" not in r["Перевод (RU)"] and "фамилия)" not in r["Перевод (RU)"]]
    if a.limit:
        work = work[: a.limit]
    CACHE.mkdir(parents=True, exist_ok=True)
    got = {}
    for i in range(0, len(work), a.batch):
        batch = work[i:i + a.batch]
        key = hashlib.sha1((a.model + "".join(r["Слово"] for r in batch)).encode()).hexdigest()[:16]
        f = CACHE / f"{key}.json"
        if f.exists():
            res = json.loads(f.read_text(encoding="utf-8"))
        else:
            try:
                res = ask(a.model, batch)
            except Exception as e:
                print("batch", i, "failed:", e, file=sys.stderr)
                continue
            f.write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
        for r, x in zip(batch, res):
            if isinstance(x, dict):
                got[r["Слово"]] = x
        print(f"{min(i + a.batch, len(work))}/{len(work)}", flush=True)
    cols = ["Слово", "Уровень", "Уроков", "Лемма", "Огласовки", "Транскрипция", "Перевод леммы (RU)", "Часть речи",
            "Тема", "Это та же лемма", "Решение", "Перевод формы (RU)"]
    with open(OUT, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(cols)
        for r in rows:
            x = got.get(r["Слово"])
            if not x:
                continue
            topic = x.get("topic") if x.get("topic") in TOPICS else "other"
            w.writerow([r["Слово"], r["Уровень (где впервые)"], r["Уроков"], x.get("lemma", ""), x.get("pointed", ""),
                        x.get("tr", ""), x.get("ru", ""), x.get("pos", ""), topic,
                        "да" if x.get("lemma") == r["Слово"] else "нет", r["Решение"],
                        r["Исправленный перевод (RU)"] or r["Перевод (RU)"]])
    print("written", OUT.relative_to(ROOT), len(got))


main()
