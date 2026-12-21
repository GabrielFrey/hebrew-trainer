#!/usr/bin/env python3
"""Turn content/review/undeclared-words-plan.csv into new lessons at the end of each sourced level.

Adds lessons to apps/mobile/content/sourced-lessons.json (appended; existing slugs, order and words stay).
Glosses in en/uk/es/fr come from the local Ollama (cached per batch).

  python3 scripts/build_undeclared_lessons.py --dry-run     # numbers only, no writes
  python3 scripts/build_undeclared_lessons.py               # translate (Ollama) and append lessons
"""
import argparse, collections, csv, hashlib, json, pathlib, re, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
PLAN = ROOT / "content/review/undeclared-words-plan.csv"
SRC = ROOT / "content/review/undeclared-words-ru.csv"
SOURCED = ROOT / "apps/mobile/content/sourced-lessons.json"
OUT = ROOT / "apps/mobile/content/topic-lessons.json"
PUBLISHED = ROOT / "apps/mobile/content/published.json"
CURRICULUM = ROOT / "apps/mobile/content/curriculum.json"
CACHE = ROOT / "content/review/imports/cache/lessons"
LEVELS = ["beginner", "elementary", "intermediate", "upper"]
LEVEL_NAME = {"beginner": "Alef", "elementary": "Bet", "intermediate": "Gimel", "upper": "Dalet"}
LEVEL_RU = {"beginner": "Алеф", "elementary": "Бет", "intermediate": "Гимель", "upper": "Далет"}
LEVEL_HE = {"beginner": "אלף", "elementary": "בית", "intermediate": "גימל", "upper": "דלת"}
LEVEL_UK = {"beginner": "Алеф", "elementary": "Бет", "intermediate": "Гімель", "upper": "Далет"}
LEVEL_ES = {"beginner": "Álef", "elementary": "Bet", "intermediate": "Guímel", "upper": "Dálet"}
LEVEL_FR = {"beginner": "Alef", "elementary": "Bet", "intermediate": "Guimel", "upper": "Dalet"}
# topic -> en, ru, he, uk, es, fr
TOPIC = {
    "family": ("Family", "Семья", "משפחה", "Сім’я", "Familia", "Famille"),
    "home": ("Home", "Дом", "בית", "Дім", "Casa", "Maison"),
    "food": ("Food", "Еда", "אוכל", "Їжа", "Comida", "Nourriture"),
    "body-health": ("Body and health", "Тело и здоровье", "גוף ובריאות", "Тіло і здоров’я", "Cuerpo y salud", "Corps et santé"),
    "clothes": ("Clothes", "Одежда", "בגדים", "Одяг", "Ropa", "Vêtements"),
    "nature-weather": ("Nature and weather", "Природа и погода", "טבע ומזג אוויר", "Природа і погода", "Naturaleza y tiempo", "Nature et météo"),
    "animals": ("Animals", "Животные", "בעלי חיים", "Тварини", "Animales", "Animaux"),
    "city-transport": ("City and transport", "Город и транспорт", "עיר ותחבורה", "Місто і транспорт", "Ciudad y transporte", "Ville et transports"),
    "work-money": ("Work and money", "Работа и деньги", "עבודה וכסף", "Робота і гроші", "Trabajo y dinero", "Travail et argent"),
    "school-learning": ("School and learning", "Школа и учёба", "בית ספר ולמידה", "Школа і навчання", "Escuela y estudio", "École et études"),
    "time-calendar": ("Time and calendar", "Время и календарь", "זמן ולוח שנה", "Час і календар", "Tiempo y calendario", "Temps et calendrier"),
    "travel": ("Travel", "Путешествия", "טיולים", "Подорожі", "Viajes", "Voyages"),
    "feelings-character": ("Feelings and character", "Чувства и характер", "רגשות ואופי", "Почуття і характер", "Sentimientos y carácter", "Sentiments et caractère"),
    "communication-tech": ("Communication and tech", "Общение и техника", "תקשורת וטכנולוגיה", "Спілкування і техніка", "Comunicación y tecnología", "Communication et technologie"),
    "religion-culture": ("Religion and culture", "Религия и культура", "דת ותרבות", "Релігія і культура", "Religión y cultura", "Religion et culture"),
    "state-society": ("State and society", "Государство и общество", "מדינה וחברה", "Держава і суспільство", "Estado y sociedad", "État et société"),
    "verbs-everyday": ("Everyday verbs", "Повседневные глаголы", "פעלים יומיומיים", "Повсякденні дієслова", "Verbos cotidianos", "Verbes du quotidien"),
    "adjectives": ("Adjectives", "Прилагательные", "שמות תואר", "Прикметники", "Adjetivos", "Adjectifs"),
    "other": ("More words", "Ещё слова", "עוד מילים", "Ще слова", "Más palabras", "Plus de mots"),
}
LANGS = ("en", "ru", "he", "uk", "es", "fr")
NIKUD = re.compile(r"[֑-ׇ]")
SERVICE = set(("אני אתה את אתם אתן הוא היא אנחנו הם הן זה זאת זו אלה אלו מה מי איפה למה מתי איך לא כן אין יש של עם על אל מן מ ב ל כ ו ה ש כי אם או גם רק עוד כבר מאוד כל אבל לי לך לו לה לנו לכם להם בי בך בו בה בנו אותי אותך אותו אותה אותנו הנה פה שם כאן עכשיו היה הייתי היינו יהיה").split())


def plain(s):
    return NIKUD.sub("", s or "").replace("־", " ").strip()


def declared():
    out = set()
    for f in (SOURCED, PUBLISHED):
        for lesson in json.load(open(f, encoding="utf-8"))["lessons"]:
            for v in lesson.get("vocabulary", []):
                out.update(filter(None, (plain(v.get("lemma")), plain(v.get("unpointed")), plain(v.get("pointed")))))
    for k, it in json.load(open(CURRICULUM, encoding="utf-8"))["items"].items():
        if k.startswith("w:") and it.get("he"):
            out.add(plain(it["he"]))
    return out


def known(token, have):
    if token in have or token in SERVICE:
        return True
    return any(token[0] in "בהולמשכ" and token[cut:] in have for cut in (1, 2) if len(token) > cut + 1 and token[:cut][-1] in "בהולמשכ")


def ollama(model, items):
    prompt = ("Translate each Hebrew dictionary word (Russian gloss given) into English, Ukrainian, Spanish and French. "
              "Short dictionary glosses, 1-3 words, no explanations. Return JSON {\"items\":[{\"w\":..., \"en\":..., \"uk\":..., \"es\":..., \"fr\":...}]} in the same order.\n"
              + "\n".join(f"{i+1}. {w} — {ru}" for i, (w, ru) in enumerate(items)))
    body = json.dumps({"model": model, "stream": False, "think": False, "format": "json", "options": {"temperature": 0, "num_ctx": 8192},
                       "messages": [{"role": "user", "content": prompt}]}).encode()
    req = urllib.request.Request("http://localhost:11434/api/chat", body, {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        return json.loads(json.loads(r.read())["message"]["content"])["items"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--model", default="qwen3:32b")
    ap.add_argument("--per-lesson", type=int, default=5)
    ap.add_argument("--gloss-dir", help="directory of JSON files {lemma: {en, uk, es, fr}} that replace Ollama glosses")
    ap.add_argument("--fixes", help="content/review/translation-fixes.json from the native review")
    ap.add_argument("--fixes3", help="third review round: {old lemma: {lemma, pointed, tr, ...} | {drop: true}}")
    ap.add_argument("--fixes2", help="second review round: {lemma: {pointed, tr, pos?}}")
    ap.add_argument("--regen-dir", help="directory with JSON {naive lemma: {plain, en, uk, es, fr}} for reviewed words")
    ap.add_argument("--export-todo", help="write lemmas without a gloss to this JSON file and stop")
    a = ap.parse_args()
    verdict = {r["Слово"]: r for r in csv.DictReader(open(SRC, encoding="utf-8-sig"))}
    have = declared()
    pick = {}
    skipped = {"level": 0, "unclear": 0, "slang": 0, "pos": 0, "known": 0, "short": 0}
    for r in csv.DictReader(open(PLAN, encoding="utf-8-sig")):
        src = verdict[r["Слово"]]
        if r["Уровень"] not in LEVELS:
            skipped["level"] += 1; continue
        if r["Решение"].startswith("уточнить") or src["Проверка перевода"] == "неясно":
            skipped["unclear"] += 1; continue
        if r["Решение"].startswith(("сленг", "разг")):
            skipped["slang"] += 1; continue
        lemma = plain(r["Лемма"])
        if len(lemma) < 2 or not r["Огласовки"] or not r["Транскрипция"] or r["Часть речи"] == "other":
            skipped["pos" if len(lemma) >= 2 else "short"] += 1; continue
        if known(lemma, have):
            skipped["known"] += 1; continue
        if not re.search("[\u05b0-\u05c7]", r["Огласовки"]):
            skipped["pos"] += 1; continue
        level = r["Уровень"]
        if r["Решение"].startswith("книжн"):
            level = "upper"
        cur = pick.get(lemma)
        score = int(r["Уроков"] or 0)
        if cur:
            cur["score"] += score
            if LEVELS.index(level) < LEVELS.index(cur["level"]):
                cur["level"] = level
        else:
            pick[lemma] = dict(lemma=lemma, pointed=r["Огласовки"], tr=r["Транскрипция"], ru=r["Перевод леммы (RU)"],
                               pos=r["Часть речи"], topic=r["Тема"], level=level, score=score)
    fixed = {}
    if a.fixes:
        fx = json.load(open(a.fixes, encoding="utf-8"))
        regen = {}
        for f in sorted(pathlib.Path(a.regen_dir).glob("*.json")) if a.regen_dir else []:
            regen.update(json.loads(f.read_text(encoding="utf-8")))
        dropped = 0
        for old, f in fx.items():
            cur = pick.pop(old, None)
            if cur is None:
                continue
            g = regen.get(f["lemma"], {})
            lemma = plain(g.get("plain") or f["lemma"])
            if len(lemma) < 2 or known(lemma, have) or lemma in pick:
                dropped += 1
                continue
            if not re.search("[\u05b0-\u05c7]", f["pointed"]):
                dropped += 1  # the reviewer gave no vowel marks: do not ship it unpointed
                continue
            cur.update(lemma=lemma, pointed=f["pointed"], tr=f["tr"], ru=f["ru"])
            pick[lemma] = cur
            fixed[lemma] = {k: f.get(k) or g.get(k) for k in ("en", "uk", "es", "fr")}
        print("review fixes applied:", len(fx), "dropped (already taught):", dropped)
    renamed = {}
    if a.fixes3:
        for old, f in json.load(open(a.fixes3, encoding="utf-8")).items():
            cur = pick.pop(old, None)
            if cur is None or f.get("drop"):
                continue
            lemma = plain(f["lemma"])
            if known(lemma, have) or lemma in pick:
                continue  # the replacement is taught already
            cur.update(lemma=lemma, pointed=f["pointed"], tr=f["tr"])
            for k in ("ru",):
                if f.get(k):
                    cur[k] = f[k]
            if all(f.get(k) for k in ("en", "uk", "es", "fr")):
                fixed[lemma] = {k: f[k] for k in ("en", "uk", "es", "fr")}
            else:
                renamed[lemma] = old
            pick[lemma] = cur
    if a.fixes2:
        core = lambda s: re.sub("[יוה\u05f3'\"״ ]", "", s)
        fx2 = json.load(open(a.fixes2, encoding="utf-8"))
        gone = 0
        for lemma, f in fx2.items():
            cur = pick.get(lemma)
            if cur is None:
                continue
            skeleton = NIKUD.sub("", f["pointed"])
            if not f.get("keep") and skeleton != lemma and core(skeleton) != core(lemma):
                pick.pop(lemma)  # the review says this is another word (infinitive, other form): leave it out
                gone += 1
                continue
            cur.update(pointed=f["pointed"], tr=f["tr"])
            if f.get("pos"):
                cur["pos"] = f["pos"]
        print("second review applied:", len(fx2), "left out (other word):", gone)
    print("skipped:", skipped, "| new lemmas:", len(pick))
    CACHE.mkdir(parents=True, exist_ok=True)
    gloss = {}
    if a.gloss_dir:
        for f in sorted(pathlib.Path(a.gloss_dir).glob("*.json")):
            gloss.update(json.loads(f.read_text(encoding="utf-8")))
    for f in CACHE.glob("*.json"):
        for x in json.loads(f.read_text(encoding="utf-8")):
            if isinstance(x, dict) and x.get("w") and x["w"] not in gloss and all(x.get(k) for k in ("en", "uk", "es", "fr")):
                gloss[x["w"]] = x

    for new, old in renamed.items():
        if old in gloss:
            gloss[new] = dict(gloss[old], w=new)
    for lemma, v in fixed.items():
        if all(v.values()):
            gloss[lemma] = dict(v, w=lemma)

    def gloss_of(p):
        return gloss.get(p["lemma"], {})

    groups = {}
    for p in sorted(pick.values(), key=lambda p: -p["score"]):
        groups.setdefault((p["level"], p["topic"]), []).append(p)
    def keys_of(w):
        return {w["ru"].strip().lower(), (gloss_of(w).get("en") or "").strip().lower()}

    def pack(words, n, chunks=None):
        chunks = chunks if chunks is not None else []
        for w in words:
            for ch in chunks:
                if len(ch) < n and not any(keys_of(w) & keys_of(x) for x in ch):
                    ch.append(w)
                    break
            else:
                chunks.append([w])
        return chunks

    lessons = []
    for level in LEVELS:
        pool = []
        made = []
        for topic in TOPIC:
            chunks = pack(groups.get((level, topic), []), a.per_lesson)
            for ch in chunks:
                if len(ch) < 4 and topic != "other":
                    pool += ch
                else:
                    made.append([topic, ch])
        # leftovers of small topics go into mixed "More words" lessons, topped up from existing short ones
        extra = pack(pool, a.per_lesson)
        for ch in extra:
            if len(ch) < 4:
                for m in made:
                    if len(m[1]) + len(ch) <= a.per_lesson + 2 and not any(keys_of(w) & keys_of(x) for w in ch for x in m[1]):
                        m[1] += ch
                        ch = None
                        break
            if ch:
                made.append(["other", ch])
        for m in [m for m in made if len(m[1]) < 4]:
            for dest in made:
                if dest is not m and len(dest[1]) + len(m[1]) <= a.per_lesson + 3 and not any(keys_of(w) & keys_of(x) for w in m[1] for x in dest[1]):
                    dest[1] += m[1]
                    made.remove(m)
                    break
        order = list(TOPIC)
        made.sort(key=lambda m: order.index(m[0]))
        per = collections.Counter(m[0] for m in made)
        seen = collections.Counter()
        for topic, ch in made:
            seen[topic] += 1
            lessons.append((level, topic, seen[topic], per[topic], ch))
    print("lessons:", len(lessons), {lv: sum(1 for x in lessons if x[0] == lv) for lv in LEVELS})
    if a.dry_run:
        return
    flat = [p for *_, ch in lessons for p in ch]
    if a.export_todo or a.gloss_dir:
        todo = [{"w": p["lemma"], "ru": p["ru"]} for p in flat if p["lemma"] not in gloss]
        if a.export_todo:
            pathlib.Path(a.export_todo).write_text(json.dumps(todo, ensure_ascii=False, indent=0), encoding="utf-8")
            print("todo:", len(todo)); return
        if todo:
            sys.exit(f"{len(todo)} lemmas have no gloss, e.g. {todo[0]['w']}")
    for i in range(0, len(flat), 30) if not a.gloss_dir else []:
        batch = flat[i:i + 30]
        f = CACHE / (hashlib.sha1((a.model + "".join(p["lemma"] for p in batch)).encode()).hexdigest()[:16] + ".json")
        res = json.loads(f.read_text(encoding="utf-8")) if f.exists() else ollama(a.model, [(p["lemma"], p["ru"]) for p in batch])
        f.write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
        for p, x in zip(batch, res):
            gloss[p["lemma"]] = x
        print(f"{min(i + 30, len(flat))}/{len(flat)}", flush=True)
    data = {"version": 1, "note": "Topic lessons for words used in lessons but missing from every word list. Built by scripts/build_undeclared_lessons.py from content/review/undeclared-words-plan.csv.", "lessons": []}
    counter = {lv: 0 for lv in LEVELS}
    taken = {x["slug"] for x in json.load(open(SOURCED, encoding="utf-8"))["lessons"]}
    for level, topic, k, total, ch in lessons:
        counter[level] += 1
        slug = f"src-{level}-w{counter[level]}"
        assert slug not in taken
        t = TOPIC[topic]
        suffix = f" {k}" if total > 1 else ""
        names = (LEVEL_NAME, LEVEL_RU, LEVEL_HE, LEVEL_UK, LEVEL_ES, LEVEL_FR)
        title = {lang: f"{names[i][level]} · {t[i]}{suffix}" for i, lang in enumerate(LANGS)}
        # en first in LANGS but TOPIC order is en, ru, he, uk, es, fr = same order
        vocab = []
        for p in ch:
            g = gloss.get(p["lemma"], {})
            vocab.append({"lemma": p["lemma"], "pointed": p["pointed"], "unpointed": p["lemma"], "en": g.get("en") or p["ru"],
                          "pos": p["pos"], "translit": p["tr"], "gender": None, "source": "plan:undeclared-words", "ru": p["ru"],
                          "ru_source": "llm", "uk": g.get("uk", ""), "es": g.get("es", ""), "fr": g.get("fr", "")})
        data["lessons"].append({"slug": slug, "level": level, "track": "vocabulary", "kind": "lesson", "title": title, "vocabulary": vocab})
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("wrote", OUT.name, len(lessons), "lessons")


main()
