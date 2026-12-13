#!/usr/bin/env python3
"""Pick the sense each sourced word is actually used in.

The imported gloss was Kaikki's first sense, which is often a rare homograph
(למה "llama", יש "Being", נהר "to flow"). For every vocabulary row this script:

1. Applies a curated everyday sense for the most frequent spellings.
2. Otherwise prefers a Kaikki sense whose wording appears in the Tatoeba
   English sentence attached to that row.
3. Otherwise keeps the first Kaikki sense.

Hebrew fields are not modified. sense_source is one of
tatoeba, frequency, kaikki_first, llm. sense_flag is "missing" when the
chosen wording is not among Kaikki's senses for that spelling.

    python3 scripts/apply_sense_glosses.py
"""
from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LESSONS = ROOT / "apps" / "mobile" / "content" / "sourced-lessons.json"
EXPECTED = ROOT / "apps" / "mobile" / "content" / "expected-senses.json"
KAIKKI = Path("/tmp/kaikki/kaikki.jsonl")

NIKUD = re.compile(r"[\u0591-\u05C7]")
HEB = re.compile(r"[\u05D0-\u05EA]")
META = re.compile(
    r"(?i)\b(infinitive of|imperative of|plural of|singular of|definite of|construct of|"
    r"alternative form|misspelling|participle of|related to|forming words|defective spelling)\b"
)
STOP = set("a an the to of and be is are was were as by from at used".split())
# A switch onto only these words is usually the English sentence talking about
# something else ("great writer", "think about it").
WEAK = {"it", "great", "super", "one"}
PHRASE_BLOCK = (
    ("בית הספר", "school"),
    ("בית-הספר", "school"),
    ("בית ספר", "school"),
    ("לוח שנה", "calendar"),
    ("לוח-שנה", "calendar"),
)

# he -> (en, ru, sense_source, missing_from_kaikki)
# Applied to every row with this spelling. These are the senses the attached
# Tatoeba sentences (or, when the sentence drops the word, the frequency rank) use.
OVERRIDES: dict[str, tuple[str, str, str, bool]] = {
    "את": ("object marker", "показатель дополнения", "frequency", False),
    "על": ("about", "о, об", "tatoeba", False),
    "של": ("of", "принадлежащий", "kaikki_first", False),
    "אבל": ("but", "но", "tatoeba", False),
    "יש": ("there is", "есть", "tatoeba", False),
    "כל": ("all", "весь, всё", "tatoeba", False),
    "בסדר": ("okay", "хорошо", "tatoeba", False),
    "עם": ("with", "с", "tatoeba", False),
    "שלך": ("your", "твой", "tatoeba", False),
    "אם": ("if", "если", "tatoeba", False),
    "טוב": ("good", "хороший", "tatoeba", False),
    "הווה": ("present tense", "настоящее время", "tatoeba", False),
    "יידע": ("to know", "знать", "tatoeba", False),
    "רק": ("only, just", "только", "tatoeba", False),
    "הם": ("they", "они", "tatoeba", False),
    "יכל": ("can", "мочь", "tatoeba", False),
    "יוכל": ("can", "мочь", "tatoeba", False),
    "יכול": ("can", "мочь", "tatoeba", False),
    "אותו": ("him", "его", "tatoeba", False),
    "למה": ("why", "почему", "tatoeba", False),
    "למת": ("meth", "мет", "tatoeba", True),
    "או": ("or", "или", "tatoeba", False),
    "צריך": ("should, need to", "нужно", "tatoeba", False),
    "אל": ("don't", "не", "tatoeba", False),
    "כך": ("so", "так", "frequency", False),
    "אין": ("there is not", "нет", "tatoeba", False),
    "נכון": ("true, correct", "верно", "tatoeba", False),
    "לו": ("to him", "ему", "tatoeba", False),
    "שם": ("there", "там", "tatoeba", False),
    "כדי": ("while", "во время", "tatoeba", False),
    "כמה": ("how many", "сколько", "tatoeba", False),
    "פשוט": ("just, simply", "просто", "tatoeba", False),
    "אותה": ("her", "её", "tatoeba", False),
    "כי": ("because", "потому что", "tatoeba", False),
    "האם": ("mother", "мать", "tatoeba", False),
    "עוד": ("more, yet", "ещё", "tatoeba", False),
    "כבר": ("already", "уже", "tatoeba", False),
    "נראה": ("looks, seems", "выглядит", "tatoeba", False),
    "פעם": ("once", "раз", "tatoeba", False),
    "פועם": ("throbbing", "пульсирующий", "tatoeba", False),
    "אומר": ("says", "говорит", "tatoeba", False),
    "עדין": ("gentle", "нежный", "tatoeba", False),
    "עד": ("until", "до", "tatoeba", False),
    "קדימה": ("forward", "вперёд", "frequency", False),
    "פה": ("here", "здесь", "tatoeba", False),
    "רגע": ("a moment", "момент", "kaikki_first", False),
    "סתם": ("just", "просто", "tatoeba", False),
    "מול": ("facing", "напротив", "tatoeba", False),
    "דיו": ("enough", "достаточно", "tatoeba", False),
    "צריכה": ("needs", "нуждается", "tatoeba", False),
    "בדיוק": ("just, exactly", "как раз", "tatoeba", False),
    "אף": ("even, any", "даже", "tatoeba", False),
    "חבל": ("too bad", "жаль", "tatoeba", False),
    "לפני": ("before", "перед", "tatoeba", False),
    "מאוד": ("very", "очень", "tatoeba", False),
}


def plain(value: str) -> str:
    return NIKUD.sub("", value or "")


def clean_gloss(value: str) -> str:
    text = (value or "").strip()
    text = re.sub(r"\)+$", "", text).strip(" .;:")
    text = re.sub(r"^\(+", "", text).strip()
    return re.sub(r"\s+", " ", text)


def learner_gloss(raw: str) -> str:
    # The meaning sits before the first parenthesis. Nested notes must not survive.
    text = clean_gloss(raw.split("(", 1)[0])
    text = re.sub(r"\s*\[[^]]*\]", "", text)
    text = re.sub(r"(?i);?\s*see usage notes.*$", "", text).strip(" .;:")
    match = re.search(r"(?i)^used to (?:indicate |introduce |express |form )?(.{3,40}?)(?:[.;]|$)", text)
    if match and len(text) > 42:
        text = match.group(1)
    if ":" in text:
        left = text.split(":", 1)[0].strip()
        if 2 <= len(left) <= 42:
            text = left
    text = clean_gloss(text)
    if len(text) > 42 and ";" in text:
        text = text.split(";", 1)[0].strip(" .;:")
    if len(text) > 42 and "," in text:
        text = text.split(",", 1)[0].strip(" .;:")
    return clean_gloss(text)


def pronoun_gloss(raw: str) -> str | None:
    """Kaikki encodes clitics as 'form of את/של/ל ... pronoun'."""
    if re.search(r"form of אֵת", raw, re.I) and "pronoun as object" in raw:
        tail = raw.split(":", 1)[-1] if ":" in raw else ""
        tail = clean_gloss(tail.split("(", 1)[0])
        if tail and not tail.lower().startswith("form of") and len(tail) <= 24:
            return tail.split(",")[0].strip()
        if "feminine" in raw:
            return "her"
        if "masculine" in raw and "plural" in raw:
            return "them"
        if "masculine" in raw:
            return "him"
    if re.search(r"form of ל", raw, re.I) and "pronoun as object" in raw:
        if "plural" in raw:
            return "to them"
        if "feminine" in raw:
            return "to her"
        if "first-person" in raw:
            return "to me"
        return "to him"
    if re.search(r"form of שֶׁל", raw, re.I) and "pronoun" in raw:
        if "second-person" in raw:
            return "your"
        if "first-person" in raw and "plural" in raw:
            return "our"
        if "first-person" in raw:
            return "my"
        if "third-person" in raw and "feminine" in raw:
            return "her"
        if "third-person" in raw and "plural" in raw:
            return "their"
        if "third-person" in raw:
            return "his"
    return None


def alternatives(gloss: str) -> list[str]:
    parts = re.split(r"\s*(?:;|,|/|\bor\b)\s*", gloss)
    out = []
    for part in parts:
        part = clean_gloss(part)
        if part and part.lower() not in {"a", "an", "the"}:
            out.append(part)
    return out or ([clean_gloss(gloss)] if clean_gloss(gloss) else [])


def sentence_words(sentence: str) -> set[str]:
    text = sentence or ""
    text = re.sub(r"(?i)\bdon't\b", "do not", text)
    text = re.sub(r"(?i)\bdoesn't\b", "does not", text)
    text = re.sub(r"(?i)\bisn't\b", "is not", text)
    text = re.sub(r"(?i)\baren't\b", "are not", text)
    text = re.sub(r"(?i)\bwon't\b", "will not", text)
    text = re.sub(r"(?i)\bcan't\b", "cannot", text)
    text = re.sub(r"(?i)\bdidn't\b", "did not", text)
    text = re.sub(r"(?i)\bhaven't\b", "have not", text)
    found = set()
    for index, word in enumerate(re.findall(r"[A-Za-z']+", text)):
        if index == 0 or word[:1].islower():
            found.add(word.lower())
    return found


def content_tokens(gloss: str) -> list[str]:
    tokens = [tok.lower() for tok in re.findall(r"[A-Za-z']+", gloss)]
    kept = [tok for tok in tokens if tok not in STOP]
    return kept or tokens


def covers(gloss: str, words: set[str]) -> bool:
    tokens = content_tokens(gloss)
    return bool(tokens) and all(tok in words for tok in tokens)


def bare(text: str) -> str:
    return re.sub(r"^(?:a|an|the)\s+", "", clean_gloss(text).lower())


def same_sense(left: str, right: str) -> bool:
    """True when both wordings name the same Kaikki sense, not a different one."""
    a = {bare(part) for part in alternatives(left)}
    b = {bare(part) for part in alternatives(right)}
    if a & b:
        return True
    return any(x.startswith(y) or y.startswith(x) for x in a for y in b if min(len(x), len(y)) > 3)


def load_senses(path: Path) -> dict[str, list[str]]:
    senses: dict[str, list[str]] = defaultdict(list)
    seen: dict[str, set[str]] = defaultdict(set)
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            entry = json.loads(line)
            if entry.get("lang_code") != "he":
                continue
            key = plain(entry.get("word") or "")
            if len(key) < 2 or not HEB.search(key):
                continue
            for sense in entry.get("senses") or []:
                raws = sense.get("glosses") or []
                if not raws or not isinstance(raws[0], str):
                    continue
                raw = raws[0]
                glosses = []
                pronoun = pronoun_gloss(raw)
                if pronoun:
                    glosses.append(pronoun)
                head = raw.split("(", 1)[0]
                if not META.search(head):
                    gloss = learner_gloss(raw)
                    if gloss and not gloss.lower().startswith("form of"):
                        glosses.append(gloss)
                for gloss in glosses:
                    if not gloss or len(gloss) > 42 or HEB.search(gloss) or not re.search(r"[A-Za-z]", gloss):
                        continue
                    if bare(gloss) in {"a", "an", "the", "to"}:
                        continue
                    marker = gloss.lower()
                    if marker in seen[key]:
                        continue
                    seen[key].add(marker)
                    senses[key].append(gloss)
    return senses


def stem_hit(token: str, pool: set[str]) -> bool:
    if token in {"don't", "dont"}:
        return "not" in pool or "do" in pool
    if token in pool:
        return True
    if len(token) < 4:
        return False
    return any(len(other) >= 4 and (token.startswith(other[:4]) or other.startswith(token[:4])) for other in pool)


def in_kaikki(gloss: str, candidates: list[str]) -> bool:
    """True when Kaikki already states this sense, even in different words."""
    tokens = [tok for tok in content_tokens(gloss) if tok not in {"just", "exactly"} or len(content_tokens(gloss)) == 1]
    if not tokens:
        tokens = content_tokens(gloss)
    pool: set[str] = set()
    raw_pool: set[str] = set()
    for candidate in candidates:
        for alternative in alternatives(candidate):
            pool.update(content_tokens(alternative))
            raw_pool.update(tok.lower() for tok in re.findall(r"[A-Za-z']+", alternative))
    if tokens and all(tok in STOP for tok in tokens):
        return any(tok in raw_pool for tok in tokens)
    if not pool:
        return False
    hits = sum(1 for token in tokens if stem_hit(token, pool))
    return hits >= max(1, len(tokens) - 1)


def pick_from_example(current: str, example: str, example_he: str, candidates: list[str]) -> str | None:
    words = sentence_words(example)
    if not words:
        return None
    # The sentence already uses a wording of the stored sense. Keep it.
    if covers(current, words) or any(covers(part, words) for part in alternatives(current)):
        return None
    ranked: list[str] = []
    for gloss in candidates:
        for alternative in alternatives(gloss):
            if not covers(alternative, words) or bare(alternative) in {"a", "an", "the", "to"}:
                continue
            if any(phrase in (example_he or "") and alternative.lower() == blocked for phrase, blocked in PHRASE_BLOCK):
                continue
            tokens = content_tokens(alternative)
            # A longer wording of this same sense stays unless a shorter listed
            # alternative is what the sentence actually says.
            if same_sense(current, alternative) and covers(current, words):
                continue
            if len(tokens) == 1 and tokens[0] in WEAK:
                continue
            ranked.append(alternative)
    if not ranked:
        return None
    ranked.sort(key=len)
    chosen = clean_gloss(ranked[0])
    if chosen == "to run" and "run over" in (example or "").lower():
        return "to run over"
    return chosen


def pos_tag(pos: str) -> tuple[str, str]:
    labels = {
        "noun": ("noun", "сущ."),
        "verb": ("verb", "гл."),
        "adj": ("adj.", "прил."),
        "adv": ("adv.", "нар."),
        "prep": ("prep.", "предл."),
        "conj": ("conj.", "союз"),
        "pron": ("pron.", "мест."),
        "det": ("det.", "опр."),
        "particle": ("particle", "част."),
        "num": ("num.", "числ."),
        "intj": ("intj.", "межд."),
    }
    return labels.get(pos or "", (pos or "word", pos or "слово"))


def disambiguate(lesson: dict, protected: set[str]) -> None:
    """Match pairs and meaning options need a unique gloss inside the lesson.

    Spellings locked by the expected-sense list keep the gloss the list records.
    """
    for field in ("en", "ru"):
        groups: dict[str, list[dict]] = defaultdict(list)
        for word in lesson["vocabulary"]:
            groups[(word.get(field) or "").strip().lower()].append(word)
        for words in groups.values():
            if len(words) < 2:
                continue
            editable = [word for word in words if word["unpointed"] not in protected]
            # Leave the locked spelling alone and tag the other copy.
            targets = editable if len(editable) < len(words) else words[1:]
            for word in targets:
                if word["unpointed"] in protected:
                    continue
                en_tag, ru_tag = pos_tag(str(word.get("pos") or ""))
                tag = en_tag if field == "en" else ru_tag
                gloss = word.get(field) or ""
                if tag and tag not in gloss:
                    word[field] = f"{gloss} ({tag})"


def main() -> None:
    if not KAIKKI.exists():
        raise SystemExit(f"missing Kaikki dump: {KAIKKI}")
    senses = load_senses(KAIKKI)
    data = json.loads(LESSONS.read_text(encoding="utf-8"))
    reused: dict[str, str] = {}
    for lesson in data["lessons"]:
        for word in lesson["vocabulary"]:
            reused.setdefault(clean_gloss(word["en"]).lower(), word.get("ru") or "")

    # Extra short glosses produced by the example picker. Keyed by the English we store.
    extra_ru = {
        "about": "о, об",
        "but": "но",
        "there is": "есть",
        "if": "если",
        "whether": "ли",
        "or": "или",
        "there": "там",
        "how many": "сколько",
        "how much": "сколько",
        "more": "ещё",
        "very": "очень",
        "quite": "весьма",
        "gentle": "нежный",
        "sensitive": "чувствительный",
        "just": "только что",
        "just now": "только что",
        "a friend": "друг",
        "friend": "друг",
        "an island": "остров",
        "island": "остров",
        "at all": "вообще",
        "in place": "на месте",
        "man": "мужчина",
        "probably": "вероятно",
        "woman": "женщина",
        "writer": "писатель",
        "author": "автор",
        "an idea": "идея",
        "idea": "идея",
        "crow": "ворона",
        "correct": "правильный",
        "right": "правый, верный",
        "easy": "лёгкий",
        "a rabbi": "раввин",
        "rabbi": "раввин",
        "against": "против",
        "to run out": "кончаться",
        "alive": "живой",
        "neighbor": "сосед",
        "matter": "вопрос, дело",
        "issue": "вопрос",
        "to know how": "уметь",
        "sick": "больной",
        "ill": "больной",
        "gender": "пол",
        "species": "вид",
        "to be left": "оставаться",
        "holiday": "праздник",
        "doubt": "сомнение",
        "uncertainty": "неуверенность",
        "word": "слово",
        "system": "система",
        "brother": "брат",
        "when": "когда",
        "too bad": "жаль",
        "wise": "мудрый",
        "smart": "умный",
        "message": "сообщение",
        "way": "способ",
        "manner": "манера",
        "an old man": "старик",
        "class": "класс",
        "to heal": "исцелять",
        "cure": "лечить",
        "manager": "менеджер",
        "proud": "гордый",
        "rabies": "бешенство",
        "dawn": "рассвет",
        "sign": "знак",
        "ticket": "билет",
        "a choice": "выбор",
        "to be called": "называться",
        "light": "свет",
        "short": "короткий",
        "glass": "стакан",
        "step": "шаг",
        "pace": "шаг",
        "a right": "право",
        "by": "от, автора",
        "dan": "Дан",
        "watch out": "осторожно",
        "hungry": "голодный",
        "wood": "дерево (материал)",
        "to drive": "водить",
        "to be guilty": "быть виновным",
        "guilty": "виновный",
        "warrant": "ордер",
        "king": "царь",
        "importance": "важность",
        "significance": "значение",
        "something bad": "что-то плохое",
        "to be shot": "быть застреленным",
        "heat": "жара",
        "warmth": "тепло",
        "a side": "сторона",
        "side": "сторона",
        "a actor": "актёр",
        "actor": "актёр",
        "better": "лучше",
        "preferable": "предпочтительный",
        "hero": "герой",
        "to be fat": "быть толстым",
        "sentence": "предложение",
        "roommate": "сосед по комнате",
        "hole": "дыра",
        "ray": "луч",
        "beam": "луч",
        "shop": "магазин",
        "store": "магазин",
        "an army": "армия",
        "army": "армия",
        "charm": "обаяние",
        "allure": "очарование",
        "to hire": "нанимать",
        "rent": "аренда",
        "organism": "организм",
        "creature": "существо",
        "boy": "мальчик",
        "suspicious": "подозрительный",
        "a sheriff": "шериф",
        "sheriff": "шериф",
        "saturday": "суббота",
        "lonely": "одинокий",
        "awake": "бодрствующий",
        "a garden": "сад",
        "garden": "сад",
        "genius": "гений",
        "stone": "камень",
        "sharp": "острый",
        "to be murdered": "быть убитым",
        "a reward": "награда",
        "a prize": "приз",
        "prize": "приз",
        "gas": "газ",
        "contract": "контракт",
        "area": "площадь",
        "jacob": "Яаков",
        "noise": "шум",
        "noisiness": "шум",
        "victim": "жертва",
        "boxing": "бокс",
        "permission": "разрешение",
        "authorization": "разрешение",
        "vacation": "отпуск",
        "walk": "прогулка",
        "hike": "поход",
        "audience": "публика",
        "salt": "соль",
        "dressed": "одетый",
        "validity": "действительность",
        "sword": "меч",
        "to be destroyed": "быть разрушенным",
        "charger": "зарядка",
        "suffering": "страдание",
        "anger": "гнев",
        "an appointment": "запись (к врачу)",
        "appointment": "запись",
        "to cut": "резать",
        "a province": "провинция",
        "province": "провинция",
        "tumor": "опухоль",
        "sand": "песок",
        "a citizen": "гражданин",
        "citizen": "гражданин",
        "a background": "фон",
        "background": "фон",
        "river": "река",
        "fate": "судьба",
        "destiny": "судьба",
        "rape": "изнасилование",
        "actress": "актриса",
        "dedicated": "преданный",
        "devoted": "преданный",
        "nature": "природа",
        "loss": "потеря",
        "cow": "корова",
        "heifer": "тёлка",
        "a pen": "ручка",
        "pen": "ручка",
        "rice": "рис",
        "pollution": "загрязнение",
        "contamination": "заражение",
        "shock": "шок",
        "trauma": "травма",
        "rum": "ром",
        "to put on": "надевать",
        "race": "раса",
        "flower": "цветок",
        "to want": "хотеть",
        "gain": "прибыль",
        "profit": "прибыль",
        "ignorant": "невежественный",
        "an expression": "выражение",
        "expression": "выражение",
        "heartbeat": "сердцебиение",
        "pulse": "пульс",
        "an end": "конец",
        "a finish": "конец",
        "glue": "клей",
        "playing card": "игральная карта",
        "governor": "губернатор",
        "garage": "гараж",
        "creation": "создание",
        "photographer": "фотограф",
        "a snare": "ловушка",
        "trap": "ловушка",
        "grave": "могила",
        "gravesite": "могила",
        "cook": "повар",
        "chef": "повар",
        "female goat": "коза",
        "she-goat": "коза",
        "a prescription": "рецепт",
        "prescription": "рецепт",
        "puppy": "щенок",
        "a flashlight": "фонарик",
        "flashlight": "фонарик",
        "sniper": "снайпер",
        "pocket": "карман",
        "to despise": "презирать",
        "to loathe": "ненавидеть",
        "singer": "певец",
        "cross": "крест",
        "grass": "трава",
        "lawn": "газон",
        "subject": "тема",
        "a model": "модель",
        "model": "модель",
        "eagle": "орёл",
        "a course": "курс",
        "course": "курс",
        "isaac": "Ицхак",
        "not dangerous": "неопасный",
        "to cross": "переходить",
        "plug": "штепсель",
        "socket": "розетка",
        "volume": "объём",
        "essay": "сочинение",
        "to survey": "опрашивать",
        "an index": "индекс",
        "index": "индекс",
        "male gardener": "садовник",
        "gardener": "садовник",
        "a heir": "наследник",
        "heir": "наследник",
        "to run over": "переехать",
        "plant": "растение",
        "cancer": "рак",
        "to send": "послать",
        "paint": "краска",
        "downstairs": "внизу",
        "huge": "огромный",
        "bird": "птица",
        "ring": "кольцо",
        "will choose": "выберем",
        "crab": "краб",
        "facing": "напротив",
        "according to": "согласно",
        "a moment": "момент",
        "a vegetable": "овощ",
        "vegetable": "овощ",
        "run down": "сбить",
        "hamster": "хомяк",
        "to put on, hitch": "надевать",
        "a graph": "график",
        "graph": "график",
        "slaughterer": "резник",
        "butcher": "мясник",
        "seagull": "чайка",
        "to be created": "быть созданным",
        "to be made": "быть сделанным",
        "scion": "отпрыск",
        "guest": "гость",
        "visitor": "гость",
        "golf": "гольф",
        "a boarder": "серфер",
        "a surfer": "серфер",
        "surfer": "серфер",
        "file": "файл",
        "feverish": "лихорадочный",
        "to be cut": "быть урезанным",
        "reduced": "сокращённый",
        "present tense": "настоящее время",
        "well": "хорошо",
        "good": "хороший",
        "there is or are": "есть",
        "there exist": "существовать",
        "yes": "да",
        "true": "верно",
        "in": "через",
        "in a duration of time": "через",
        "super": "супер",
        "because": "потому что",
        "for": "ибо",
        "since": "поскольку",
        "why": "почему",
        "for what reason": "по какой причине",
        "your": "твой",
        "him": "его",
        "her": "её",
        "them": "их",
        "my": "мой",
        "our": "наш",
        "his": "его",
        "their": "их",
        "object marker": "показатель дополнения",
        "direct object": "прямое дополнение",
        "don't": "не",
        "do not": "не",
        "not": "не",
        "while": "во время",
        "already": "уже",
        "meth": "мет",
        "looks": "выглядит",
        "seems": "кажется",
        "says": "говорит",
        "once": "раз",
        "throbbing": "пульсирующий",
        "until": "до",
        "forward": "вперёд",
        "here": "здесь",
        "times": "раз",
        "needs": "нуждается",
        "even": "даже",
        "any": "какой-либо",
        "mother": "мать",
        "should": "нужно",
        "need to": "нужно",
        "to know": "знать",
        "to him": "ему",
        "there is not": "нет",
        "how many": "сколько",
        "just, simply": "просто",
        "simply": "просто",
        "more, yet": "ещё",
        "yet": "ещё",
        "okay": "хорошо",
        "of": "принадлежащий",
        "all": "весь",
        "with": "с",
        "if": "если",
        "but": "но",
        "or": "или",
        "so": "так",
        "there": "там",
        "too bad": "жаль",
        "before": "перед",
        "a crack": "трещина",
        "crack": "трещина",
        "a lieutenant": "лейтенант",
        "lieutenant": "лейтенант",
        "alone": "один",
        "near": "рядом",
        "next": "следующий",
        "through": "сквозь",
        "a cut": "порез",
        "cut": "порез",
        "a herd": "стадо",
        "herd": "стадо",
        "a minute": "минута",
        "minute": "минута",
        "a rebel": "мятежник",
        "rebel": "мятежник",
        "a survey": "опрос",
        "survey": "опрос",
        "as": "как",
        "because of": "из-за",
        "by way of": "путём",
        "certainly": "конечно",
        "down": "вниз",
        "enough": "достаточно",
        "fast": "быстрый",
        "fat": "толстый",
        "fever": "жар",
        "heavy": "тяжёлый",
        "loyal": "верный",
        "magic": "магия",
        "may": "может",
        "need": "нужда",
        "new": "новый",
        "opponent": "противник",
        "over": "свыше",
        "part": "часть",
        "pleasant": "приятный",
        "serious": "серьёзный",
        "shot": "выстрел",
        "silence": "тишина",
        "siren": "сирена",
        "skinny": "худой",
        "teacher": "учитель",
        "tent": "палатка",
        "to be fired": "быть уволенным",
        "to trade": "торговать",
        "up": "вверх",
        "upstairs": "наверху",
        "will say": "скажет",
        "zone": "зона",
        "pity": "жаль",
        "woe": "горе",
        "river": "река",
        "to flow": "течь",
        "school": "школа",
        "house": "дом",
    }

    changed = 0
    sources = defaultdict(int)
    flagged = 0
    missing_ru: list[str] = []
    samples: list[tuple] = []
    expected: dict[str, dict] = {}

    for lesson in data["lessons"]:
        for word in lesson["vocabulary"]:
            before_en = word["en"]
            before_ru = word.get("ru") or ""
            key = word["unpointed"]
            candidates = senses.get(key, [])
            picked = None
            source = "kaikki_first"
            missing = False
            if key == "נבחר" and "בואו נבחר" in (word.get("example_he") or ""):
                en, ru, source = ("will choose", "выберем", "tatoeba")
                missing = not in_kaikki(en, candidates)
                picked = (en, ru)
            elif key == "פי":
                example_he = word.get("example_he") or ""
                if "על פי" in example_he or "על־פי" in example_he:
                    en, ru, source = ("according to", "согласно", "tatoeba")
                else:
                    en, ru, source = ("times", "раз", "tatoeba")
                missing = not in_kaikki(en, candidates)
                picked = (en, ru)
            elif key in OVERRIDES:
                en, ru, source, _ignored = OVERRIDES[key]
                missing = not in_kaikki(en, candidates)
                picked = (en, ru)
            else:
                chosen = pick_from_example(before_en, word.get("example_en") or "", word.get("example_he") or "", candidates)
                if chosen:
                    source = "tatoeba"
                    en = chosen
                    ru = extra_ru.get(en.lower()) or reused.get(en.lower()) or ""
                    if not ru:
                        missing_ru.append(en)
                    missing = not in_kaikki(en, candidates)
                    picked = (en, ru)
            if picked:
                word["en"] = picked[0]
                if picked[1]:
                    word["ru"] = picked[1]
                word["ru_source"] = "llm"
            else:
                word["en"] = clean_gloss(before_en)
                word["ru_source"] = word.get("ru_source") or "llm"
                if word.get("example_en") and covers(word["en"], sentence_words(word["example_en"])):
                    source = "tatoeba"
            word["sense_source"] = source
            if missing:
                word["sense_flag"] = "missing"
                flagged += 1
            elif "sense_flag" in word:
                del word["sense_flag"]
            sources[source] += 1
            if clean_gloss(before_en).lower() != clean_gloss(word["en"]).lower():
                changed += 1
                if (word.get("freq_rank") or 99999) <= 120 or len(samples) < 8:
                    samples.append((word.get("freq_rank"), key, before_en, word["en"], before_ru, word.get("ru"), source))
            rank = word.get("freq_rank") or 99999
            if rank <= 100 and key not in expected:
                expected[key] = {
                    "he": key,
                    "rank": rank,
                    "en": word["en"],
                    "ru": word["ru"],
                    "sense_source": word["sense_source"],
                }

    protected = set(expected)
    for lesson in data["lessons"]:
        disambiguate(lesson, protected)
        for word in lesson["vocabulary"]:
            locked = expected.get(word["unpointed"])
            if locked and (word.get("freq_rank") or 99999) <= 100:
                word["en"] = locked["en"]
                word["ru"] = locked["ru"]
                word["sense_source"] = locked["sense_source"]

    if missing_ru:
        unique = sorted(set(missing_ru))
        raise SystemExit("no Russian gloss for:\n" + "\n".join(unique[:80]))

    expected_rows = sorted(expected.values(), key=lambda row: (row["rank"], row["he"]))
    EXPECTED.write_text(
        json.dumps(
            {
                "n": 100,
                "note": "Everyday sense of each sourced spelling with frequency rank 1–100. The lesson test requires these glosses.",
                "words": expected_rows,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    note = (
        "Hebrew–Russian word glosses: every sourced headword has ru (ru_source llm) and sense_source "
        "(tatoeba, frequency, kaikki_first, or llm). The sense is the one used in the Tatoeba sentence "
        "when that sentence names a Kaikki sense; otherwise the everyday sense of a frequent homograph, "
        "otherwise Kaikki's first sense. sense_flag missing means that wording is not in the Kaikki entry. "
        "Hebrew text is unchanged."
    )
    data["gaps"] = [note if str(gap).startswith("Hebrew–Russian word glosses:") else gap for gap in data["gaps"]]
    LESSONS.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"changed {changed} glosses; sources {dict(sources)}; flagged {flagged}; expected {len(expected_rows)}")
    for row in sorted(samples, key=lambda item: item[0] or 99999)[:25]:
        print(f"  {row[0]} {row[1]}: {row[2]} => {row[3]} | {row[5]} ({row[6]})")


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.exit(0)
