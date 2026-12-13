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


def word(plain: str, pointed: str, translit: str, *gloss: str) -> dict:
    en, ru, uk, es, fr = gloss
    return {
        "lemma": plain, "pointed": pointed, "unpointed": plain, "translit": translit,
        "en": en, "ru": ru, "uk": uk, "es": es, "fr": fr,
        "gender": None, "number": None, "root": None, "binyan": None, "audio": None,
        "l10n_status": {"en": "approved", "ru": "approved", "he": "approved", "uk": "in_review", "es": "in_review", "fr": "in_review"},
    }


SOUNDS = {"a": "а", "e": "э", "i": "и", "o": "о", "u": "у"}


def heard(slug: str, n: int, pointed: str, sound: str, options: str) -> dict:
    """Which vowel sits under (or over) the first letter."""
    return {
        "id": f"{slug}-vowel-{n}",
        "type": "mc",
        "prompt": loc(
            f"What vowel does the first letter of {pointed} have?",
            f"Какой гласный у первой буквы в слове {pointed}?",
            f"איזו תנועה יש לאות הראשונה במילה {pointed}?",
            f"Який голосний у першої літери в слові {pointed}?",
            f"¿Qué vocal lleva la primera letra de {pointed}?",
            f"Quelle voyelle porte la première lettre de {pointed} ?",
        ),
        "choices": [
            {"id": key, **{lang: (SOUNDS[key] if lang in ("ru", "uk") else key) for lang in LANGS if lang != "he"}}
            for key in options
        ],
        "accepted": [sound],
        "mode": "relaxed",
        "xp": 10,
    }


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
                "Hebrew letters are mostly consonants. Vowels are small signs around them.\nA line or a small T under a letter reads «a»: דַּ, דָּ.\nDots under a letter read «e»: כֵּ (two dots), סֶ (three dots).\nExample: דָּג is «dag», a fish.",
                "Буквы иврита в основном согласные. Гласные это маленькие значки рядом.\nЧёрточка или буква «т» под буквой читается «а»: דַּ, דָּ.\nТочки под буквой читаются «э»: כֵּ (две точки), סֶ (три точки).\nПример: דָּג читается «даг», это рыба.",
                "רוב האותיות הן עיצורים, והתנועות הן סימנים קטנים.\nקו או T קטן מתחת לאות נקראים a: דַּ, דָּ.\nנקודות מתחת לאות נקראות e: כֵּ, סֶ.\nלמשל: דָּג.",
                "Літери івриту переважно приголосні. Голосні це маленькі значки поруч.\nРиска або «т» під літерою читається «а»: דַּ, דָּ.\nКрапки під літерою читаються «е»: כֵּ (дві крапки), סֶ (три крапки).\nПриклад: דָּג читається «даг», це риба.",
                "Las letras hebreas son sobre todo consonantes. Las vocales son signos pequeños.\nUna raya o una T pequeña bajo la letra se lee «a»: דַּ, דָּ.\nLos puntos bajo la letra se leen «e»: כֵּ (dos puntos), סֶ (tres puntos).\nEjemplo: דָּג se lee «dag», un pez.",
                "Les lettres hébraïques sont surtout des consonnes. Les voyelles sont de petits signes.\nUn trait ou un petit T sous la lettre se lit « a » : דַּ, דָּ.\nDes points sous la lettre se lisent « é » : כֵּ (deux points), סֶ (trois points).\nExemple : דָּג se lit « dag », un poisson.",
            ),
            [
                word("דג", "דָּג", "dag", "fish", "рыба", "риба", "pez", "poisson"),
                word("יד", "יָד", "yad", "hand", "рука", "рука", "mano", "main"),
                word("אבא", "אַבָּא", "aba", "dad", "папа", "тато", "papá", "papa"),
                word("כן", "כֵּן", "ken", "yes", "да", "так", "sí", "oui"),
                word("ספר", "סֵפֶר", "sefer", "book", "книга", "книга", "libro", "livre"),
                word("ילד", "יֶלֶד", "yeled", "boy", "мальчик", "хлопчик", "niño", "garçon"),
            ],
            [heard(one, 1, "דָּג", "a", "aei"), heard(one, 2, "כֵּן", "e", "aeo"), heard(one, 3, "יָד", "a", "aeu"), heard(one, 4, "סֵפֶר", "e", "aei")],
        ),
        lesson(
            two, one, 6,
            loc("Vowel signs: i, o, u", "Гласные знаки: и, о, у", "ניקוד: i, o, u", "Голосні знаки: і, о, у", "Vocales: i, o, u", "Voyelles : i, o, ou"),
            loc("Read the signs for i, o, u and the shva.", "Читать знаки «и», «о», «у» и шва.", "לקרוא חיריק, חולם, שורוק ושווא.", "Читати знаки «і», «о», «у» та шва.", "Leer los signos de i, o, u y el shva.", "Lire les signes i, o, ou et le chva."),
            loc(
                "One dot under a letter reads «i»: מִ.\nA dot above reads «o»: לֹ or וֹ.\nA dot inside vav, or three slanted dots, reads «u»: וּ.\nTwo dots one above the other (shva) mean a very short «e» or no vowel.\nExample: שָׁלוֹם is «shalom».",
                "Одна точка под буквой читается «и»: מִ.\nТочка сверху читается «о»: לֹ или וֹ.\nТочка внутри вав или три точки наискосок читаются «у»: וּ.\nДве точки одна над другой (шва) это очень краткое «э» или отсутствие гласного.\nПример: שָׁלוֹם читается «шалом».",
                "נקודה אחת מתחת לאות היא i: מִ.\nנקודה מעל היא o: לֹ או וֹ.\nנקודה בתוך ו או שלוש נקודות באלכסון הן u: וּ.\nשתי נקודות זו מעל זו הן שווא.\nלמשל: שָׁלוֹם.",
                "Одна крапка під літерою читається «і»: מִ.\nКрапка зверху читається «о»: לֹ або וֹ.\nКрапка всередині вав або три крапки навскіс читаються «у»: וּ.\nДві крапки одна над одною (шва) це дуже коротке «е» або відсутність голосного.\nПриклад: שָׁלוֹם читається «шалом».",
                "Un punto bajo la letra se lee «i»: מִ.\nUn punto arriba se lee «o»: לֹ o וֹ.\nUn punto dentro de vav, o tres puntos en diagonal, se lee «u»: וּ.\nDos puntos uno sobre otro (shva) son una «e» muy breve o ninguna vocal.\nEjemplo: שָׁלוֹם se lee «shalom».",
                "Un point sous la lettre se lit « i » : מִ.\nUn point au-dessus se lit « o » : לֹ ou וֹ.\nUn point dans le vav, ou trois points en biais, se lit « ou » : וּ.\nDeux points l'un sur l'autre (chva) : un « e » très bref ou aucune voyelle.\nExemple : שָׁלוֹם se lit « chalom ».",
            ),
            [
                word("מי", "מִי", "mi", "who", "кто", "хто", "quién", "qui"),
                word("אמא", "אִמָּא", "ima", "mom", "мама", "мама", "mamá", "maman"),
                word("לא", "לֹא", "lo", "no", "нет", "ні", "no", "non"),
                word("טוב", "טוֹב", "tov", "good", "хорошо", "добре", "bien", "bien"),
                word("הוא", "הוּא", "hu", "he", "он", "він", "él", "il"),
                word("שלום", "שָׁלוֹם", "shalom", "hello / peace", "привет / мир", "привіт / мир", "hola / paz", "bonjour / paix"),
            ],
            [heard(two, 1, "מִי", "i", "iou"), heard(two, 2, "לֹא", "o", "aou"), heard(two, 3, "הוּא", "u", "iou"), heard(two, 4, "טוֹב", "o", "aio")],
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
