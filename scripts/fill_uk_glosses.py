#!/usr/bin/env python3
"""Fill missing Ukrainian glosses on bundled mobile content.

Reads en/ru pairs already in the content files, prefers authored drafts
(apps/api/biti/draft_l10n.py and published vocabulary), and machine-translates
the rest into modern Ukrainian. Hebrew fields are never written.

Re-running only fills strings that are still empty, unless --force.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MOBILE = ROOT / "apps" / "mobile" / "content"
CACHE = Path("/tmp/uk-mt-cache.json")

# Exact (english, russian) → Ukrainian. Teaching glosses where MT is unreliable.
PAIR = {
    ("silent on its own: the letter carries a vowel", "своего звука нет: буква несёт огласовку"): "Сама не звучить: літера передає голосний",
    ("“b” with dagesh (בּ), “v” without (ב)", "«б» с дагешем (בּ), «в» без дагеша (ב)"): "«б» із дагешем (בּ), «в» без дагеша (ב)",
    ("“g”", "«г»"): "«ґ»",
    ("“d”", "«д»"): "«д»",
    ("a light “h” on the breath, often unheard at the end of a word", "лёгкий «х» на выдохе, часто не слышен в конце слова"): "Легке «г» на видиху, часто не чути в кінці слова",
    ("“v”; with a vowel — “o” (וֹ) or “u” (וּ)", "«в»; с огласовкой — «о» (וֹ) или «у» (וּ)"): "«в»; з голосним — «о» (וֹ) або «у» (וּ)",
    ("“z”", "«з»"): "«з»",
    ("a guttural “kh”", "горловой «х»"): "Горлове «х»",
    ("“t”", "«т»"): "«т»",
    ("“y”; in combinations it makes “i”", "«й»; в сочетаниях даёт «и»"): "«й»; у сполуках дає «і»",
    ("“k” with dagesh (כּ), “kh” without (כ)", "«к» с дагешем (כּ), «х» без дагеша (כ)"): "«к» із дагешем (כּ), «х» без дагеша (כ)",
    ("“l”", "«л»"): "«л»",
    ("“m”", "«м»"): "«м»",
    ("“n”", "«н»"): "«н»",
    ("“s”", "«с»"): "«с»",
    ("almost silent in modern hebrew, like alef", "в современном иврите звука почти нет, как алеф"): "У сучасній івриті майже не звучить, як алеф",
    ("“p” with dagesh (פּ), “f” without (פ)", "«п» с дагешем (פּ), «ф» без дагеша (פ)"): "«п» із дагешем (פּ), «ф» без дагеша (פ)",
    ("“ts”", "«ц»"): "«ц»",
    ("“k”", "«к»"): "«к»",
    ("“r”, uvular, closer to french", "«р», картавое, ближе к французскому"): "«р», язичкове, ближче до французького",
    ("“sh” with a dot on the right (שׁ), “s” with a dot on the left (שׂ)", "«ш» с точкой справа (שׁ), «с» с точкой слева (שׂ)"): "«ш» із крапкою справа (שׁ), «с» із крапкою зліва (שׂ)",
    ("“b” / “v”", "«б» / «в»"): "«б» / «в»",
    ("“k” / “kh”", "«к» / «х»"): "«к» / «х»",
    ("“p” / “f”", "«п» / «ф»"): "«п» / «ф»",
    ("“sh” / “s”", "«ш» / «с»"): "«ш» / «с»",
    ("dad", "папа"): "тато",
    ("house", "дом"): "дім",
    ("big", "большой"): "великий",
    ("door", "дверь"): "двері",
    ("mountain", "гора"): "гора",
    ("rose", "роза"): "троянда",
    ("time", "время"): "час",
    ("window", "окно"): "вікно",
    ("good", "хороший"): "добрий",
    ("day", "день"): "день",
    ("dog", "собака"): "собака",
    ("bread", "хлеб"): "хліб",
    ("water", "вода"): "вода",
    ("correct", "верно"): "правильно",
    ("book", "книга"): "книга",
    ("city", "город"): "місто",
    ("mouth", "рот"): "рот",
    ("yellow", "жёлтый"): "жовтий",
    ("yellow", "желтый"): "жовтий",
    ("small", "маленький"): "малий",
    ("head", "голова"): "голова",
    ("peace; hello", "мир / привет"): "мир; привіт",
    ("thank you", "спасибо"): "дякую",
    ("but", "но"): "але",
    ("this", "этот"): "цей",
    ("this", "эта"): "ця",
    ("this", "это"): "це",
    ("that", "тот"): "той",
    ("that", "та"): "та",
    ("that", "то"): "те",
    ("what", "что"): "що",
    ("who", "кто"): "хто",
    ("where", "где"): "де",
    ("when", "когда"): "коли",
    ("why", "почему"): "чому",
    ("how", "как"): "як",
    ("already", "уже"): "вже",
    ("now", "сейчас"): "зараз",
    ("because", "потому что"): "бо",
    ("if", "если"): "якщо",
    ("there", "там"): "там",
    ("here", "здесь"): "тут",
    ("with", "с"): "з",
    ("without", "без"): "без",
    ("and", "и"): "і",
    ("or", "или"): "або",
    ("not", "не"): "не",
    ("no", "нет"): "ні",
    ("yes", "да"): "так",
    ("only", "только"): "тільки",
    ("more", "больше"): "більше",
    ("after", "после"): "після",
    ("very", "очень"): "дуже",
    ("against", "против"): "проти",
    ("enough", "достаточно"): "достатньо",
    ("soon", "скоро"): "скоро",
    ("together", "вместе"): "разом",
    ("night", "ночь"): "ніч",
    ("woman", "женщина"): "жінка",
    ("friend", "друг"): "друг",
    ("too bad", "жаль"): "шкода",
    ("object marker", "показатель дополнения"): "показник додатка",
    ("to come", "приходить"): "приходити",
    ("to be", "быть"): "бути",
    ("can", "мочь"): "могти",
    ("how many", "сколько"): "скільки",
    ("please / you're welcome", "пожалуйста"): "будь ласка / нема за що",
    ("you're welcome", "пожалуйста"): "нема за що",
    ("sorry", "извините"): "вибачте",
    ("hello", "привет"): "привіт",
    ("come on / let's go", "давай / пошли"): "нумо / ходімо",
    ("i", "я"): "я",
    ("you", "ты"): "ти",
    ("you", "вы"): "ви",
    ("he", "он"): "він",
    ("she", "она"): "вона",
    ("we", "мы"): "ми",
    ("they", "они"): "вони",
    ("home", "дом"): "дім",
    ("house / home", "дом"): "дім / оселя",
}

# Whole-word leftovers a Russian→Ukrainian pass sometimes leaves behind.
WORD_FIX = {
    "что": "що",
    "чтобы": "щоб",
    "этот": "цей",
    "эта": "ця",
    "это": "це",
    "эти": "ці",
    "уже": "вже",
    "ещё": "ще",
    "еще": "ще",
    "если": "якщо",
    "можно": "можна",
    "нельзя": "не можна",
    "нет": "ні",
    "сейчас": "зараз",
    "почему": "чому",
    "потому": "тому",
    "когда": "коли",
    "где": "де",
    "куда": "куди",
    "откуда": "звідки",
    "кто": "хто",
    "как": "як",
    "она": "вона",
    "они": "вони",
    "он": "він",
    "мы": "ми",
    "вы": "ви",
    "ты": "ти",
    "большой": "великий",
    "маленький": "малий",
    "хороший": "добрий",
    "хорошая": "добра",
    "хорошее": "добре",
    "хорошие": "добрі",
    "хорошего": "доброго",
    "хорошему": "доброму",
    "хорошей": "добрій",
    "хорошим": "добрим",
    "хорошими": "добрими",
    "хороших": "добрих",
    "большого": "великого",
    "большому": "великому",
    "большим": "великим",
    "большая": "велика",
    "большое": "велике",
    "большие": "великі",
    "плохо": "погано",
    "хорошо": "добре",
    "человек": "людина",
    "люди": "люди",
    "время": "час",
    "работа": "робота",
    "город": "місто",
    "тоже": "теж",
    "также": "також",
    "очень": "дуже",
    "спасибо": "дякую",
    "пожалуйста": "будь ласка",
    "извините": "вибачте",
    "привет": "привіт",
    "здесь": "тут",
    "только": "лише",
    "после": "після",
    "перед": "перед",
    "больше": "більше",
    "меньше": "менше",
    "женщина": "жінка",
    "мужчина": "чоловік",
    "ночь": "ніч",
    "утро": "ранок",
    "вечер": "вечір",
    "вместе": "разом",
    "против": "проти",
    "достаточно": "достатньо",
    "делать": "робити",
    "знать": "знати",
    "или": "або",
    "дом": "дім",
    "окно": "вікно",
    "дверь": "двері",
    "стол": "стіл",
    "стул": "стілець",
    "комната": "кімната",
    "буква": "літера",
    "буквы": "літери",
    "букв": "літер",
    "сегодня": "сьогодні",
    "вчера": "вчора",
    "всегда": "завжди",
    "никогда": "ніколи",
    "часто": "часто",
    "редко": "рідко",
    "много": "багато",
    "мало": "мало",
    "новый": "новий",
    "старый": "старий",
    "молодой": "молодий",
    "красивый": "гарний",
    "белый": "білий",
    "черный": "чорний",
    "чёрный": "чорний",
    "красный": "червоний",
    "синий": "синій",
    "зеленый": "зелений",
    "зелёный": "зелений",
    "желтый": "жовтий",
    "жёлтый": "жовтий",
    "хлеб": "хліб",
    "папа": "тато",
    "сын": "син",
    "дочь": "дочка",
    "жена": "дружина",
    "ребенок": "дитина",
    "ребёнок": "дитина",
    "мальчик": "хлопчик",
    "девочка": "дівчинка",
    "кошка": "кішка",
    "язык": "мова",
    "страна": "країна",
    "неделя": "тиждень",
    "месяц": "місяць",
    "год": "рік",
    "имя": "ім’я",
    "глаз": "око",
    "жизнь": "життя",
    "друг": "друг",
    "но": "але",
    "да": "так",
    "есть": "є",
    "был": "був",
    "была": "була",
    "было": "було",
    "были": "були",
    "его": "його",
    "её": "її",
    "ее": "її",
    "их": "їх",
    "мой": "мій",
    "моя": "моя",
    "мои": "мої",
    "твой": "твій",
    "ваш": "ваш",
    "наш": "наш",
    "этот": "цей",
}

RU_LETTER = re.compile(r"[ыэёъЫЭЁЪ]")
RU_WORD = re.compile(
    r"(?i)(?<![а-яіїєґё])(?:" + "|".join(sorted({re.escape(w) for w in WORD_FIX}, key=len, reverse=True)) + r")(?![а-яіїєґё])"
)
INFINITIVE_RU = re.compile(r"(?:ать|ять|ить|еть|ыть|ти|чь)$", re.I)


def load_drafts() -> dict[str, str]:
    sys.path.insert(0, str(ROOT / "apps" / "api"))
    from biti.draft_l10n import DRAFTS  # type: ignore

    out: dict[str, str] = {}
    for en, row in DRAFTS.items():
        uk = row.get("uk")
        if isinstance(en, str) and isinstance(uk, str) and uk.strip():
            out[en] = uk.strip()
    return out


def load_published_glossary() -> dict[str, str]:
    data = json.loads((MOBILE / "published.json").read_text(encoding="utf-8"))
    seen: dict[str, set[str]] = {}

    def walk(node: object) -> None:
        if isinstance(node, dict):
            en, uk = node.get("en"), node.get("uk")
            if isinstance(en, str) and isinstance(uk, str) and en.strip() and uk.strip() and uk not in {"in_review", "approved"}:
                seen.setdefault(en, set()).add(uk.strip())
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(data)
    return {en: next(iter(uks)) for en, uks in seen.items() if len(uks) == 1}


class Translator:
    def __init__(self) -> None:
        self.cache: dict[str, str] = {}
        if CACHE.exists():
            self.cache = json.loads(CACHE.read_text(encoding="utf-8"))
        self.lock = threading.Lock()
        self.dirty = 0

    def save(self) -> None:
        CACHE.write_text(json.dumps(self.cache, ensure_ascii=False), encoding="utf-8")

    def one(self, text: str, source: str) -> str:
        text = text.strip()
        if not text:
            return ""
        key = f"{source}\n{text}"
        with self.lock:
            hit = self.cache.get(key)
        if hit:
            return hit
        quoted = urllib.parse.quote(text)
        url = f"https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl={source}&tl=uk&q={quoted}"
        last = ""
        for attempt in range(6):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req, timeout=30) as res:
                    data = json.loads(res.read().decode())
                if isinstance(data, list) and data and isinstance(data[0], str):
                    last = data[0].strip()
                elif isinstance(data, list) and data and isinstance(data[0], list):
                    last = "".join(part[0] for part in data[0] if part and part[0]).strip()
                if last:
                    break
            except Exception:
                time.sleep(min(8, 0.6 * (attempt + 1)))
        if not last:
            return ""
        with self.lock:
            self.cache[key] = last
            self.dirty += 1
            if self.dirty % 200 == 0:
                self.save()
                print(f"  cached {len(self.cache)}", flush=True)
        return last


def cleanup(text: str) -> str:
    text = text.strip().replace("\u2019", "’").replace("'", "’")

    def repl(match: re.Match[str]) -> str:
        word = match.group(0)
        fixed = WORD_FIX.get(word.lower())
        if not fixed:
            return word
        if word.isupper():
            return fixed.upper()
        if word[0].isupper():
            return fixed[0].upper() + fixed[1:]
        return fixed

    return RU_WORD.sub(repl, text).strip()


def acceptable(text: str, ru: str) -> bool:
    if not text or not text.strip():
        return False
    if RU_LETTER.search(text):
        return False
    if ru and text.casefold() == ru.casefold() and (RU_LETTER.search(ru) or INFINITIVE_RU.search(ru) or ru.casefold() in WORD_FIX):
        return False
    if RU_WORD.search(text):
        return False
    return True


def translate_pair(en: str, ru: str, drafts: dict[str, str], published: dict[str, str], mt: Translator) -> str:
    en_s = (en or "").strip()
    ru_s = (ru or "").strip()
    paired = PAIR.get((en_s.casefold(), ru_s.casefold()))
    if paired:
        return paired
    if en_s in drafts:
        return drafts[en_s]
    if en_s in published and not ru_s:
        return published[en_s]
    uk_en = cleanup(mt.one(en_s, "en")) if en_s else ""
    uk_ru = cleanup(mt.one(ru_s, "ru")) if ru_s else ""
    infinitive = en_s.lower().startswith("to ") or bool(INFINITIVE_RU.search(ru_s))
    order = (uk_ru, uk_en) if infinitive else (uk_en, uk_ru)
    for candidate in order:
        if acceptable(candidate, ru_s):
            return candidate
    for candidate in order:
        if candidate:
            return candidate
    return en_s


def needs(node: dict, key: str = "uk") -> bool:
    value = node.get(key)
    return not (isinstance(value, str) and value.strip())


def collect(node: object, pairs: set[tuple[str, str]]) -> None:
    if isinstance(node, dict):
        en, ru = node.get("en"), node.get("ru")
        if needs(node) and (isinstance(en, str) or isinstance(ru, str)):
            # Status maps use approved/in_review, not glosses.
            if en not in {"approved", "in_review"} and ru not in {"approved", "in_review"}:
                pairs.add((en if isinstance(en, str) else "", ru if isinstance(ru, str) else ""))
        ex_en, ex_ru = node.get("example_en"), node.get("example_ru")
        if ("example_en" in node or "example_ru" in node) and needs(node, "example_uk"):
            if isinstance(ex_en, str) or isinstance(ex_ru, str):
                pairs.add((ex_en if isinstance(ex_en, str) else "", ex_ru if isinstance(ex_ru, str) else ""))
        for value in node.values():
            collect(value, pairs)
    elif isinstance(node, list):
        for value in node:
            collect(value, pairs)


def apply_tree(node: object, table: dict[tuple[str, str], str], force: bool) -> int:
    changed = 0
    if isinstance(node, dict):
        en, ru = node.get("en"), node.get("ru")
        if (force or needs(node)) and (isinstance(en, str) or isinstance(ru, str)):
            if en not in {"approved", "in_review"} and ru not in {"approved", "in_review"}:
                key = (en if isinstance(en, str) else "", ru if isinstance(ru, str) else "")
                uk = table.get(key)
                if uk and node.get("uk") != uk:
                    node["uk"] = uk
                    changed += 1
        if "example_en" in node or "example_ru" in node:
            if force or needs(node, "example_uk"):
                ex_en, ex_ru = node.get("example_en"), node.get("example_ru")
                if isinstance(ex_en, str) or isinstance(ex_ru, str):
                    key = (ex_en if isinstance(ex_en, str) else "", ex_ru if isinstance(ex_ru, str) else "")
                    uk = table.get(key)
                    if uk and node.get("example_uk") != uk:
                        node["example_uk"] = uk
                        changed += 1
        for value in node.values():
            changed += apply_tree(value, table, force)
    elif isinstance(node, list):
        for value in node:
            changed += apply_tree(value, table, force)
    return changed


def dump(path: Path, data: object) -> None:
    raw = path.read_bytes()
    compact = raw.count(b"\n") <= 1
    if compact:
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        if raw.endswith(b"\n"):
            text += "\n"
    else:
        # Match the 1-space or 2-space indent already in the file.
        indent = 2 if raw.startswith(b"{\n  \"") else 1
        text = json.dumps(data, ensure_ascii=False, indent=indent)
        if not text.endswith("\n"):
            text += "\n"
    path.write_text(text, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    drafts = load_drafts()
    published = load_published_glossary()
    files = [
        MOBILE / "curriculum.json",
        MOBILE / "sourced-lessons.json",
        MOBILE / "verbs.json",
        MOBILE / "alphabet.json",
        MOBILE / "expected-senses.json",
    ]
    loaded = [(path, json.loads(path.read_text(encoding="utf-8"))) for path in files]
    pairs: set[tuple[str, str]] = set()
    for _, data in loaded:
        collect(data, pairs)
    print(f"pairs to translate: {len(pairs)}", flush=True)
    mt = Translator()
    table: dict[tuple[str, str], str] = {}
    pending = [pair for pair in pairs if pair not in table]

    def work(pair: tuple[str, str]) -> tuple[tuple[str, str], str]:
        en, ru = pair
        return pair, translate_pair(en, ru, drafts, published, mt)

    done = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(work, pair) for pair in pending]
        for fut in as_completed(futures):
            pair, uk = fut.result()
            table[pair] = uk
            done += 1
            if done % 250 == 0:
                print(f"  translated {done}/{len(pending)}", flush=True)
    mt.save()
    curriculum = loaded[0][1]
    if isinstance(curriculum, dict) and curriculum.get("version") == 1:
        curriculum["version"] = 2
    total = 0
    for path, data in loaded:
        n = apply_tree(data, table, args.force)
        dump(path, data)
        print(f"{path.name}: wrote {n}")
        total += n
    suspicious = []
    for (en, ru), uk in table.items():
        if RU_LETTER.search(uk) or RU_WORD.search(uk):
            suspicious.append((en, ru, uk))
    print(f"filled {total}; still russian-looking: {len(suspicious)}")
    for row in suspicious[:40]:
        print(" !", row[0][:60], "|", row[1][:40], "=>", row[2][:80])


if __name__ == "__main__":
    main()
