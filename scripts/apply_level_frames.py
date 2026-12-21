#!/usr/bin/env python3
"""Bring the offline catalog in line with docs/level-check/01-frames.md. Safe to run again.

Existing lesson slugs are kept. `export_mobile_catalog.py` calls `patch` so a fresh export keeps it.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps/mobile/content/published.json"
CONTENT = OUT.parent
EXAMPLE_WORDS = 6
LANGS = ("en", "ru", "he", "uk", "es", "fr")


def loc(*texts: str) -> dict:
    return dict(zip(LANGS, texts))


def title(first: str, last: str, he_first: str, he_last: str, ru: tuple, uk: tuple, es: tuple) -> tuple[dict, dict]:
    """Title and objective of a letter lesson."""
    he = f"{he_first}–{he_last}"
    return (
        loc(f"Letters {first}–{last}", f"Буквы {ru[0]}–{ru[1]}", f"אותיות {he}", f"Літери {uk[0]}–{uk[1]}",
            f"Letras {es[0]}–{es[1]}", f"Lettres {first.lower()}–{last.lower()}"),
        loc(f"Recognize the letters {he}.", f"Узнавать буквы {he}.", f"לזהות את האותיות {he}.",
            f"Упізнавати літери {he}.", f"Reconocer las letras {he}.", f"Reconnaître les lettres {he}."),
    )


def split_letters(lessons: list) -> None:
    """Ten new letters in one lesson are too many: five stay, five move to a new lesson after it."""
    at = next(i for i, row in enumerate(lessons) if row["slug"] == "script-mem-tav")
    first = lessons[at]
    if len(first["vocabulary"]) <= 5:
        return
    rest = first["vocabulary"][5:]
    first["vocabulary"] = first["vocabulary"][:5]
    first["title"], first["objective"] = title("Mem", "Pe", "מ", "פ", ("мем", "пе"), ("мем", "пе"), ("mem", "pe"))
    keep = [row["lemma"] for row in first["vocabulary"]]

    def names(rows: list) -> dict:
        return {
            "id": "match-names", "type": "match", "xp": 10,
            "prompt": loc("Match letter and name", "Сопоставьте букву и имя", "התאימו אות ושם",
                          "Поєднайте літеру й назву", "Une la letra con el nombre", "Associez la lettre et le nom"),
            "left": [row["lemma"] for row in rows],
            "right": [row["en"] for row in rows],
            "pairs": {row["lemma"]: row["en"] for row in rows},
            "pairs_by_lang": {lang: {row["lemma"]: row[lang] for row in rows} for lang in ("en", "ru", "uk", "es", "fr") if all(row.get(lang) for row in rows)},
        }

    first["exercises"] = [ex for ex in first["exercises"] if ex["id"].startswith(("which-", "type-"))] + [names(first["vocabulary"])]
    pool = [row["lemma"] for row in rest]
    which = []
    for n, row in enumerate(rest, 1):
        options = sorted([row["lemma"], pool[n % 5], pool[(n + 1) % 5], keep[n - 1]])
        which.append({
            "id": f"which-{n}", "type": "mc", "mode": "relaxed", "xp": 10, "accepted": [row["lemma"]],
            "prompt": loc(f"Which letter is {row['en']}?", f"Какая буква — {row['ru']}?", f"איזו אות היא {row['en']}?",
                          f"Яка літера — {row.get('uk') or row['ru']}?", f"¿Qué letra es {row.get('es') or row['en']}?",
                          f"Quelle lettre est {row.get('fr') or row['en']} ?"),
            "choices": [{"id": he, "he": he} for he in options],
        })
    name, goal = title("Tsadi", "Tav", "צ", "ת", ("цади", "тав"), ("цаді", "тав"), ("tsadi", "tav"))
    lessons.insert(at + 1, {
        **first, "slug": "script-tsadi-tav", "title": name, "objective": goal,
        "prerequisites": ["script-mem-tav"], "vocabulary": rest, "exercises": which + [names(rest)], "added": True,
    })


def move_letter_lessons(lessons: list) -> None:
    """Look-alike letters and the dagesh belong to the alphabet, not to Alef."""
    for row in lessons:
        if row["slug"] in ("script-lookalikes", "script-dagesh-ktav"):
            # `added`: a learner already past the alphabet is not sent back to it
            row.update(level="starter", cefr="pre-A1", added=True)


# Future forms met in Alef examples that no card or paradigm spells out.
FUTURE_MORE = """תחשוב תפסיק תשכח תתחיל אהיה תלכי יוכל יגיע נהיה תשכחי תסביר יהיה יתורגם אתקשר אחזור אפגוש תגלה תבדוק
תרצה שתרצה תנסה אלך תיקח תאכל תשחק נוכל תגיד תביא יבוא תוכל ותהנה תפתח תיכנעו ישולם שיחזיר יתרגמו תעבור
תבוא נצטרך תלכי ותשארי שירד אמות תביאי יקבל תזרו כשאגדל שתיקח יתרגם""".split()

# Alef examples read by hand: death, violence, insults, literary or far from everyday speech.
NOT_FOR_ALEF = [
    "או מוות", "הרגה אותו", "חם רצח", "גווע ברעב", "אידיוט", "יש דם במים", "השתגעתי", "כה טיפשה", "הוא טפש",
    "מות הכלב", "חיים או מוות", "היא מתה", "רפא אותי", "חמום מוח", "גנב את", "הקפיטליזם", "אנשים מתים",
    "דוושת", "והדרת פני", "צדק צדק", "או מיתה", "סוכן CIA", "אני שמן", "מפחיד את", "ערימת זבל", "להינשא",
    "שמחשבתה", "בעצם מעשיכם", "ימזאקי", "אנלוגי", "שוקקת", "משתפכים", "צ'אנס", "חנון", "צלופח", "נכחד",
    "אשם", "בבית סוהר", "איש!", "צייתן", "לטינית", "ĉ", "נמאס לי", "מגעיל", "זרק אבן", "אכזרי", "איום עתיד",
    "נשמתו לשטן", "כנופיה", "מת צעיר", "לעישון", "לסיגריה", "בקבוק בירה", "בקבוק יין", "מחזיק סכין",
    "שובר את", "לפרוק כעס", "זרק לכלב", "פשע נגד", "חובותיו",
]


def bare(text: str) -> str:
    return re.sub(r"[\u0591-\u05C7]", "", text or "")


def words_of(text: str) -> list[str]:
    return re.findall(r"[א-ת]+", bare(text))


def future_forms(lessons: list) -> set:
    forms = set(FUTURE_MORE)
    forms |= {bare(v["unpointed"]) for l in lessons for v in l["vocabulary"] if v.get("tense") == "future"}
    for verb in json.loads((CONTENT / "verbs.json").read_text(encoding="utf-8"))["paradigms"]:
        forms |= {f["plain"] for f in (verb.get("future") or {}).values() if isinstance(f, dict)}
    return forms - {"אוכל", "תודה"}  # "food" and "thanks" far more often than a future form


def alef_ok(sentence: str, future: set) -> bool:
    found = words_of(sentence)
    if len(found) > EXAMPLE_WORDS or any(mark in bare(sentence) for mark in NOT_FOR_ALEF):
        return False
    return not any(w in future or (w[0] in "ושכ" and w[1:] in future) for w in found)


def patch_sourced(data: dict, expected: dict) -> int:
    """Alef examples: short, no future tense, nothing harsh. A sentence already checked for the same
    word and meaning takes the place of one that is not; otherwise the card goes without an example."""
    lessons = data["lessons"]
    future = future_forms(lessons)
    donors: dict = {}
    for lesson in lessons:
        for v in lesson["vocabulary"]:
            if v.get("example_he") and alef_ok(v["example_he"], future):
                donors.setdefault((v["unpointed"], v.get("en")), {k: v[k] for k in v if k.startswith("example_")})
    changed = 0
    for lesson in lessons:
        if lesson["level"] != "beginner":
            continue
        for v in lesson["vocabulary"]:
            if not v.get("example_he") or alef_ok(v["example_he"], future):
                continue
            for key in [k for k in v if k.startswith("example_")]:
                del v[key]
            v.update(donors.get((v["unpointed"], v.get("en")), {}))
            changed += 1
            keep_locked(v, expected)
    return changed


def patch_phone(lessons: list) -> None:
    """The one future sentence of the hand-written Alef dialogues, said in the present."""
    old, new = "אני אתקשר אחר כך", "אני מתקשר אחר כך"
    lesson = next(row for row in lessons if row["slug"] == "convo-phone")
    for v in lesson["vocabulary"]:
        if v["lemma"] == old:  # the lemma stays: it is the card key
            v.update(unpointed=new, pointed=new, translit=(v.get("translit") or "").replace("etkasher", "mitkasher"))
    for ex in lesson["exercises"]:
        ex["prompt"] = {lang: text.replace(old, new) for lang, text in ex["prompt"].items()}
        if old in ex.get("accepted", []):
            ex["accepted"] = [new, old]


# Everyday verbs a first-level learner meets, and verbs tagged easier than the frames allow.
ALEF_VERBS = "להיות לעשות לבוא ללכת לראות לדעת לתת לקחת לרצות לאכל לשתות לדבר לכתוב ללמוד לקרא לשמע לאהב לקנות לשבת לקום לגור לעבד".split()
BET_VERBS = ["לטוס", "לשתק"]


def patch_verbs(data: dict) -> int:
    """Reference tags: nif'al starts at Bet, the everyday verbs at Alef."""
    changed = 0
    for verb in data["paradigms"]:
        name, level = bare(verb.get("infinitive", "")), verb.get("level")
        if level == "basic" and (verb.get("binyan") == "nifal" or name in BET_VERBS):
            verb["level"] = "elementary"
        elif level == "elementary" and name in ALEF_VERBS and verb.get("binyan") != "nifal":
            verb["level"] = "basic"
        changed += verb.get("level") != level
    return changed


# Step 5 pilot: the first verb block of Bet shows the infinitive instead of a past or present form.
PILOT = [f"src-beginner-{n}" for n in range(206, 219)]


def keep_locked(word: dict, expected: dict) -> None:
    """A common word keeps a reviewed entry in expected-senses.json."""
    if int(word.get("freq_rank") or 10**9) > 200:
        return
    entry = {"he": word["unpointed"], "rank": word.get("freq_rank"), "en": word.get("en"), "ru": word.get("ru"), "sense_source": word.get("sense_source")}
    if word.get("example_en"):
        entry["example_en"] = word["example_en"]
    if not any(all(e.get(k) == entry.get(k) for k in ("he", "en", "ru", "sense_source", "example_en")) for e in expected["words"]):
        expected["words"].append(entry)


def patch_infinitives(data: dict, verbs: dict, expected: dict) -> int:
    """Only verbs with a paradigm in verbs.json. `lemma` stays, so it is still the same card."""
    forms: dict = {}
    for verb in verbs["paradigms"]:
        for tense in ("present", "past"):
            for form in (verb.get(tense) or {}).values():
                if isinstance(form, dict):
                    forms.setdefault(form["pointed"], {})[verb["infinitive"]] = verb
    taught = {v["unpointed"] for l in data["lessons"] if l["level"] == "elementary" for v in l["vocabulary"]}
    changed = 0
    for lesson in data["lessons"]:
        if lesson["slug"] not in PILOT:
            continue
        for v in lesson["vocabulary"]:
            found = forms.get(v.get("pointed"), {})
            if v.get("tense") not in ("past", "present") or len(found) != 1:
                continue
            verb = next(iter(found.values()))
            gloss = verb["gloss"]
            others = [w for w in lesson["vocabulary"] if w is not v]
            # the other form of the same verb is already this card, or a neighbour has the same meaning
            if verb["infinitive"] in taught or any(w.get("en") == gloss["en"] or w.get("ru") == gloss["ru"] for w in others):
                continue
            taught.add(verb["infinitive"])
            v.update(unpointed=verb["infinitive"], pointed=verb["infinitive_pointed"], **{lang: gloss[lang] for lang in ("en", "ru", "uk", "es", "fr")})
            for key in ("tense", "translit"):
                v.pop(key, None)
            keep_locked(v, expected)
            changed += 1
    return changed


def patch(catalog: dict) -> dict:
    split_letters(catalog["lessons"])
    move_letter_lessons(catalog["lessons"])
    patch_phone(catalog["lessons"])
    return catalog


def write(path: Path, doc: dict, indent=None) -> None:
    raw = path.read_text(encoding="utf-8")
    text = json.dumps(doc, ensure_ascii=False, indent=indent, separators=None if indent else (",", ":"))
    if json.loads(raw) != doc:
        path.write_text(text + ("\n" if raw.endswith("\n") else ""), encoding="utf-8")


def main() -> None:
    write(OUT, patch(json.loads(OUT.read_text(encoding="utf-8"))))
    sourced = json.loads((CONTENT / "sourced-lessons.json").read_text(encoding="utf-8"))
    expected = json.loads((CONTENT / "expected-senses.json").read_text(encoding="utf-8"))
    changed = patch_sourced(sourced, expected)
    verbs = json.loads((CONTENT / "verbs.json").read_text(encoding="utf-8"))
    moved = patch_verbs(verbs)
    write(CONTENT / "verbs.json", verbs)
    pilot = patch_infinitives(sourced, verbs, expected)
    write(CONTENT / "sourced-lessons.json", sourced)
    write(CONTENT / "expected-senses.json", expected, indent=2)
    print(f"level frames applied; Alef examples replaced or removed: {changed}; verb levels changed: {moved}; forms shown as infinitives: {pilot}")


if __name__ == "__main__":
    main()
