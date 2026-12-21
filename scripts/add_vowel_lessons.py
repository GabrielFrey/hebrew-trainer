#!/usr/bin/env python3
"""Two pre-Alef lessons on the vowel signs, added to the offline catalog. Safe to run again.

They are new slugs after `script-sofiyot`; nothing depends on them, so nobody gets locked out.
`export_mobile_catalog.py` calls `patch` so a fresh export keeps them.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps/mobile/content/published.json"
LANGS = ("en", "ru", "he", "uk", "es", "fr")


def loc(en: str, ru: str, he: str, uk: str, es: str, fr: str) -> dict:
    return dict(zip(LANGS, (en, ru, he, uk, es, fr)))


# A syllable and how it sounds: Latin letters (en, es, fr differ only where noted), Russian, Ukrainian.
A_E = [
    ("דַּ", "da", "да", "да"), ("מָ", "ma", "ма", "ма"), ("לַ", "la", "ла", "ла"), ("בָּ", "ba", "ба", "ба"),
    ("נַ", "na", "на", "на"), ("רָ", "ra", "ра", "ра"), ("דֶּ", "de", "дэ", "де"), ("מֵ", "me", "мэ", "ме"),
    ("לֶ", "le", "лэ", "ле"), ("בֵּ", "be", "бэ", "бе"), ("סֶ", "se", "сэ", "се"), ("נֵ", "ne", "нэ", "не"),
]
I_O_U = [
    ("מִ", "mi", "ми", "мі"), ("לִ", "li", "ли", "лі"), ("דִּ", "di", "ди", "ді"), ("שִׁ", "shi", "ши", "ші"),
    ("לֹ", "lo", "ло", "ло"), ("מוֹ", "mo", "мо", "мо"), ("בּוֹ", "bo", "бо", "бо"), ("רֹ", "ro", "ро", "ро"),
    ("נוּ", "nu", "ну", "ну"), ("מוּ", "mu", "му", "му"), ("סוּ", "su", "су", "су"), ("דֻּ", "du", "ду", "ду"),
]
FRENCH = {"shi": "chi", "nu": "nou", "mu": "mou", "su": "sou", "du": "dou"}


def sound(row: tuple) -> dict:
    _, latin, ru, uk = row
    return {"en": latin, "ru": ru, "uk": uk, "es": latin, "fr": FRENCH.get(latin, latin)}


def read(slug: str, n: int, rows: list, at: int) -> dict:
    """How does this syllable sound? The wrong answers change the consonant or the vowel."""
    he = rows[at][0]
    others = [rows[(at + step) % len(rows)] for step in (1, 5, 8)]
    options = sorted([rows[at], *others], key=lambda row: row[1])
    return {
        "id": f"{slug}-read-{n}",
        "type": "mc",
        "show": he,
        "prompt": loc(
            "How is this syllable read?",
            "Как читается этот слог?",
            "איך קוראים את ההברה?",
            "Як читається цей склад?",
            "¿Cómo se lee esta sílaba?",
            "Comment se lit cette syllabe ?",
        ),
        "choices": [{"id": row[1], **sound(row)} for row in options],
        "accepted": [rows[at][1]],
        "mode": "relaxed",
        "xp": 10,
    }


def find(slug: str, n: int, rows: list, at: int) -> dict:
    """Which syllable was named?"""
    said = sound(rows[at])
    options = sorted([rows[(at + step) % len(rows)] for step in (0, 2, 7)])
    return {
        "id": f"{slug}-find-{n}",
        "type": "mc",
        "prompt": loc(
            f"Which one reads “{said['en']}”?",
            f"Где написано «{said['ru']}»?",
            f"איפה כתוב {rows[at][1]}?",
            f"Де написано «{said['uk']}»?",
            f"¿Dónde dice «{said['es']}»?",
            f"Où est écrit « {said['fr']} » ?",
        ),
        "choices": [{"id": row[0], "he": row[0]} for row in options],
        "accepted": [rows[at][0]],
        "mode": "relaxed",
        "xp": 10,
    }


def pairs(slug: str, n: int, rows: list) -> dict:
    by_lang = {lang: {row[0]: sound(row)[lang] for row in rows} for lang in ("en", "ru", "uk", "es", "fr")}
    return {
        "id": f"{slug}-pairs-{n}",
        "type": "match_tap",
        "prompt": loc("Match the pairs", "Сопоставьте пары", "התאימו זוגות", "Зіставте пари", "Une las parejas", "Associez les paires"),
        "left": [row[0] for row in rows],
        "right": [row[1] for row in rows],
        "pairs": by_lang["en"],
        "pairs_by_lang": by_lang,
        "xp": 10,
    }


def drills(slug: str, rows: list) -> list:
    out = [read(slug, at + 1, rows, at) for at in range(len(rows))]
    out += [find(slug, n + 1, rows, at) for n, at in enumerate((0, 3, 6, 9))]
    out += [pairs(slug, 1, rows[:4]), pairs(slug, 2, rows[4:8])]
    return out


def lesson(slug: str, after: str, sort: int, title: dict, objective: dict, explanation: dict, vocabulary: list, exercises: list) -> dict:
    return {
        "slug": slug, "track": "script", "level": "starter", "cefr": "pre-A1", "kind": "lesson",
        "prerequisites": [after], "title": title, "objective": objective, "explanation": explanation,
        "vocabulary": vocabulary, "exercises": exercises, "threshold": 0.8, "sort": sort,
        "unit_id": None, "skill_id": None, "status": "published", "added": True,
    }


def lessons() -> list[dict]:
    one, two = "script-vowels-a-e", "script-vowels-i-o-u"
    return [
        lesson(
            one, "script-sofiyot", 5,
            loc("Vowel signs: a and e", "Гласные знаки: а и э", "ניקוד: a ו-e", "Голосні знаки: а та е", "Vocales: a y e", "Voyelles : a et e"),
            loc("Read the signs for a and e.", "Читать знаки «а» и «э».", "לקרוא קמץ, פתח, צירה וסגול.", "Читати знаки «а» та «е».", "Leer los signos de a y e.", "Lire les signes a et e."),
            loc(
                "Hebrew letters are mostly consonants. Vowels are small signs around them.\nA line or a small T under a letter reads «a»: דַּ, דָּ.\nDots under a letter read «e»: כֵּ (two dots), סֶ (three dots).",
                "Буквы иврита в основном согласные. Гласные это маленькие значки рядом.\nЧёрточка или буква «т» под буквой читается «а»: דַּ, דָּ.\nТочки под буквой читаются «э»: כֵּ (две точки), סֶ (три точки).",
                "רוב האותיות הן עיצורים, והתנועות הן סימנים קטנים.\nקו או T קטן מתחת לאות נקראים a: דַּ, דָּ.\nנקודות מתחת לאות נקראות e: כֵּ, סֶ.",
                "Літери івриту переважно приголосні. Голосні це маленькі значки поруч.\nРиска або «т» під літерою читається «а»: דַּ, דָּ.\nКрапки під літерою читаються «е»: כֵּ (дві крапки), סֶ (три крапки).",
                "Las letras hebreas son sobre todo consonantes. Las vocales son signos pequeños.\nUna raya o una T pequeña bajo la letra se lee «a»: דַּ, דָּ.\nLos puntos bajo la letra se leen «e»: כֵּ (dos puntos), סֶ (tres puntos).",
                "Les lettres hébraïques sont surtout des consonnes. Les voyelles sont de petits signes.\nUn trait ou un petit T sous la lettre se lit « a » : דַּ, דָּ.\nDes points sous la lettre se lisent « é » : כֵּ (deux points), סֶ (trois points).",
            ),
            [],
            drills(one, A_E),
        ),
        lesson(
            two, one, 6,
            loc("Vowel signs: i, o, u", "Гласные знаки: и, о, у", "ניקוד: i, o, u", "Голосні знаки: і, о, у", "Vocales: i, o, u", "Voyelles : i, o, ou"),
            loc("Read the signs for i, o, u and the shva.", "Читать знаки «и», «о», «у» и шва.", "לקרוא חיריק, חולם, שורוק ושווא.", "Читати знаки «і», «о», «у» та шва.", "Leer los signos de i, o, u y el shva.", "Lire les signes i, o, ou et le chva."),
            loc(
                "One dot under a letter reads «i»: מִ.\nA dot above reads «o»: לֹ or וֹ.\nA dot inside vav, or three slanted dots, reads «u»: וּ.\nTwo dots one above the other (shva) mean a very short «e» or no vowel.",
                "Одна точка под буквой читается «и»: מִ.\nТочка сверху читается «о»: לֹ или וֹ.\nТочка внутри вав или три точки наискосок читаются «у»: וּ.\nДве точки одна над другой (шва) это очень краткое «э» или отсутствие гласного.",
                "נקודה אחת מתחת לאות היא i: מִ.\nנקודה מעל היא o: לֹ או וֹ.\nנקודה בתוך ו או שלוש נקודות באלכסון הן u: וּ.\nשתי נקודות זו מעל זו הן שווא.",
                "Одна крапка під літерою читається «і»: מִ.\nКрапка зверху читається «о»: לֹ або וֹ.\nКрапка всередині вав або три крапки навскіс читаються «у»: וּ.\nДві крапки одна над одною (шва) це дуже коротке «е» або відсутність голосного.",
                "Un punto bajo la letra se lee «i»: מִ.\nUn punto arriba se lee «o»: לֹ o וֹ.\nUn punto dentro de vav, o tres puntos en diagonal, se lee «u»: וּ.\nDos puntos uno sobre otro (shva) son una «e» muy breve o ninguna vocal.",
                "Un point sous la lettre se lit « i » : מִ.\nUn point au-dessus se lit « o » : לֹ ou וֹ.\nUn point dans le vav, ou trois points en biais, se lit « ou » : וּ.\nDeux points l'un sur l'autre (chva) : un « e » très bref ou aucune voyelle.",
            ),
            [],
            drills(two, I_O_U),
        ),
    ]


def patch(catalog: dict) -> dict:
    new = lessons()
    slugs = {row["slug"] for row in new}
    rows = [row for row in catalog["lessons"] if row["slug"] not in slugs]
    at = next(i for i, row in enumerate(rows) if row["slug"] == "script-sofiyot") + 1
    catalog["lessons"] = rows[:at] + new + rows[at:]
    return catalog


def main() -> None:
    OUT.write_text(json.dumps(patch(json.loads(OUT.read_text(encoding="utf-8"))), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("vowel lessons written")


if __name__ == "__main__":
    main()
