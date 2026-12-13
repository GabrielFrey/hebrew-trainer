#!/usr/bin/env python3
"""Apply the lesson review (docs/lesson-review/data) to apps/mobile/content. Safe to re-run.

  python3 scripts/apply_lesson_review.py           # apply, log every change
  python3 scripts/rebalance_levels.py              # then re-spread words over levels

Never changes lemma, curriculum `he` (both key review cards), lesson slugs or ids. Findings marked "?" are skipped.
Sourced rows are found through data/sourced-keys.json, so the order of lessons may change between runs.
"""
import collections
import csv
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
C = ROOT / "apps/mobile/content"
R = ROOT / "docs/lesson-review"
D = R / "data"
ALIAS = {"p": "pointed", "tr": "translit", "g": "gender", "bin": "binyan", "xhe": "example_he", "xen": "example_en",
         "xru": "example_ru", "xuk": "example_uk", "xes": "example_es", "xfr": "example_fr"}
NIQQUD = "֑-ׇ"

raw, docs = {}, {}
for name in ("sourced-lessons", "curriculum", "published", "verbs", "alphabet", "expected-senses"):
    raw[name] = (C / f"{name}.json").read_text(encoding="utf-8")
    docs[name] = json.loads(raw[name])

log, skipped = [], []


LANGS = ("en", "ru", "uk", "es", "fr")
# dictionary-style definitions seen while reading the new Alef: a card needs a short gloss
SHORT = {
    "B56.1": ("situation, state", "ситуация, состояние", "стан, ситуація", "situación, estado", "situation, état"),
    "B40.2": ("war", "война", "війна", "guerra", "guerre"),
    "B95.1": ("to fall", "падать", "падає", "caer", "tomber"),
    "A257.2": ("ball, sphere", "мяч, шар", "м’яч, куля", "pelota, bola", "balle, boule"),
    "B103.2": ("ball, sphere", "мяч, шар", "м’яч, куля", "pelota, bola", "balle, boule"),
}
def change(src, key, rec, field, value, why):
    """Set a dotted field; log it when it actually differs."""
    if src in ("sourced", "curriculum") and field in LANGS and isinstance(value, str):
        value = no_hebrew(SHORT[key][LANGS.index(field)] if key in SHORT else value)
    cur, parts = rec, field.split(".")
    for part in parts[:-1]:
        cur = cur[int(part)] if isinstance(cur, list) else cur.setdefault(part, {})
    last = int(parts[-1]) if isinstance(cur, list) else parts[-1]
    old = cur[last] if isinstance(cur, list) else cur.get(last)
    if old == value:
        return
    cur[last] = value
    log.append((src, key, field, json.dumps(old, ensure_ascii=False), json.dumps(value, ensure_ascii=False), why))


HEBREW = re.compile("[\u0590-\u05ff]")


def no_hebrew(gloss):
    """A gloss is a match tile: it may not show Hebrew. Drop the notes that quote it."""
    if not gloss or not HEBREW.search(gloss):
        return gloss
    out = re.sub(r"\s*\([^()]*[\u0590-\u05ff][^()]*\)", "", gloss)
    parts = [x for x in out.split(";") if x.strip() and not HEBREW.search(x)]
    out = ";".join(parts) if parts else HEBREW.sub("", out)
    return re.sub(r"\s{2,}", " ", out).strip(" ;,—-")


def consonants(s):
    return re.sub(f"[{NIQQUD}]", "", s)


# ---------- indexes ----------
rows = [(les, v) for les in docs["sourced-lessons"]["lessons"] for v in les["vocabulary"]]
keyfile = D / "sourced-keys.json"
if not keyfile.exists():
    letters = {"beginner": "A", "elementary": "B", "intermediate": "G", "upper": "D"}
    snap = {}
    for les in docs["sourced-lessons"]["lessons"]:
        for i, v in enumerate(les["vocabulary"], 1):
            snap[f"{letters[les['level']]}{les['slug'].rsplit('-', 1)[1]}.{i}"] = [
                v["lemma"], v.get("pointed"), v.get("en"), v.get("example_he"), les["slug"], i]
    keyfile.write_text(json.dumps(snap, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
snap = json.loads(keyfile.read_text(encoding="utf-8"))

findings = []
for path in sorted(D.glob("[0-9]*.txt")):
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        key, sev, _exp, prob, *rest = line.split("|")
        fields = dict(x.split("=", 1) for x in rest if "=" in x)
        findings.append((path.name[:2], key, sev, prob, fields))

# every row remembers its review key; a fresh import is matched by slug and place
tagged = {v["rk"]: v for _, v in rows if v.get("rk")}
by_slug = {les["slug"]: les["vocabulary"] for les in docs["sourced-lessons"]["lessons"]}
for key, (lemma, pointed, en, example, slug, place) in snap.items():
    if key in tagged:
        continue
    want = lambda v: not v.get("rk") and (v["lemma"], v.get("pointed"), v.get("en"), v.get("example_he")) == (lemma, pointed, en, example)
    here = by_slug.get(slug, [])[place - 1:place]
    v = next((v for v in here if want(v)), None) or next((v for _, v in rows if want(v)), None)
    if v:
        v["rk"] = key
        tagged[key] = v

# one merged fix per key (a later batch wins)
merged = {}
for batch, key, sev, prob, fields in findings:
    if "?" in sev or not fields or key.startswith("*"):
        continue
    if key in merged:
        merged[key][3].update(fields)
    else:
        merged[key] = [batch, sev, prob, dict(fields)]

# decisions on the manual-check list (docs/lesson-review/63-manual-check-answers.csv) come on top
dec = json.loads((D / "expert-decisions.json").read_text(encoding="utf-8"))
for key, fields in dec["fields"].items():
    if key in merged:
        merged[key][3] = {**merged[key][3], **fields}
    else:
        merged[key] = ["эксперт", "K", "решение по ручной проверке", dict(fields)]
for key in dec["delete"]:
    merged.pop(key, None)
for key in dec["reword"]:  # the rewording below owns these fields
    if key in merged:
        merged[key][3] = {k: v for k, v in merged[key][3].items() if k not in ("pointed", "p", "unpointed", "translit", "tr")}

cur_items = docs["curriculum"]["items"]
pub = docs["published"]
pub_index = {}
for les in pub["lessons"]:
    pub_index[les["slug"]] = les
    for v in les["vocabulary"]:
        pub_index[f"{les['slug']}#{v['lemma']}"] = v
    for ex in les["exercises"]:
        pub_index[f"{les['slug']}/{ex['id']}"] = ex
for item in pub["placement"]["items"]:
    pub_index[f"placement/{item['id']}"] = item
verbs = {v.get("id") or f"{v['root']}-{v['binyan']}": v for v in docs["verbs"]["paradigms"]}
alpha = {f"letter:{v['id']}": v for v in docs["alphabet"]["letters"]}

# ---------- 1. individual findings ----------
for batch, key, sev, prob, fields in findings:
    if key in dec["resolved"] or key in dec["delete"]:
        continue
    if not key.startswith("*") and ("?" in sev or not fields):
        skipped.append((batch, key, "проверить человеком" if "?" in sev else "нужно решение", prob))
for key, (batch, sev, prob, fields) in merged.items():
    why = f"партия {batch}: {prob[:160]}"
    if key in snap:
        rec = tagged.get(key)
        if rec is None:
            skipped.append((batch, key, "строка не найдена", prob))
            continue
        example_changes = "xhe" in fields and fields["xhe"] != rec.get("example_he")
        for k, value in fields.items():
            field = ALIAS.get(k, k)
            if field == "note":
                if value.startswith("tense="):
                    change("sourced", key, rec, "tense", value[6:], why)
                continue
            if field == "binyan" and value == "qal":
                value = "paal"
            change("sourced", key, rec, field, None if value in ("—", "") else value, why)
        if "pos" in fields and fields["pos"] != "verb":
            for field in ("tense", "binyan"):
                if rec.get(field):
                    change("sourced", key, rec, field, None, why)
        if "pos" in fields and fields["pos"] != "noun" and rec.get("construction"):
            change("sourced", key, rec, "construction", None, why)
        if example_changes:  # the sentence is ours now, not the Tatoeba author's
            change("sourced", key, rec, "example_source", "editorial:lesson-review", why)
            rec.pop("example_author", None)
    elif key.startswith("verb:"):
        rec = verbs[key[5:]]
        for field, value in fields.items():
            change("verbs", key, rec, field, value, why)
    elif key.startswith("letter:"):
        for field, value in fields.items():
            change("alphabet", key, alpha[key], field, value, why)
    elif key in cur_items:
        rec = cur_items[key]
        renamed = "he" in fields and fields["he"] != rec.get("he")
        if renamed and key in dec["resolved"]:  # approved: new words on screen, the card keeps its old key
            change("curriculum", key, rec, "lemma", rec.get("lemma") or rec["he"], "ключ карточки остаётся прежним")
            renamed = False
            for field in ("he", "p", "tr"):
                if field in fields:
                    change("curriculum", key, rec, field, fields[field], why)
            fields = {k: v for k, v in fields.items() if k not in ("he", "p", "tr")}
        for field, value in fields.items():
            if field == "he" or (renamed and field in ("p", "tr")):
                skipped.append((batch, key, f"меняет ключ карточки ({field}={value})", prob))
                continue
            change("curriculum", key, rec, field, value, why)
    else:
        rec = pub_index[key]
        for field, value in fields.items():
            if key.startswith("placement/") and field == "prompt.he":
                skipped.append((batch, key, "нужно решение (подсказка на иврите показала бы ответ)", prob))
                continue
            if field in ("vocabulary", "note"):
                skipped.append((batch, key, f"нужно решение ({field}: {value})", prob))
                continue
            if value[:1] in "[{":
                value = json.loads(value)
            change("published", key, rec, field, value, why)

def swap(node, old, new, keep=True):
    """Replace a phrase in every on-screen string of an exercise; typed answers keep the old form too."""
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "accepted" and isinstance(v, list) and old in v:
                node[k] = [new] + [x for x in v if x != new and (keep or x != old)]
            else:
                node[k] = swap(v, old, new, keep)
        return node
    if isinstance(node, list):
        return [swap(v, old, new, keep) for v in node]
    if not isinstance(node, str) or (old in new and new in node):
        return node
    return node.replace(old, new)


for key, word in dec["reword"].items():
    slug = key.split("#")[0]
    rec = pub_index[key]
    if rec.get("pointed") == word["pointed"]:
        continue
    old, old_gloss = rec["unpointed"], {lang: rec.get(lang) for lang in LANGS}
    why = "решение по ручной проверке: живая форма фразы"
    for field in ("pointed", "unpointed", "translit"):
        change("published", key, rec, field, word[field], why)
    for lang, text in word.get("gloss", {}).items():
        change("published", key, rec, lang, text, why)
    for ex in pub_index[slug]["exercises"]:
        before = json.dumps(ex, ensure_ascii=False)
        swap(ex, old, word["unpointed"])
        for lang, text in word.get("gloss", {}).items():
            if old_gloss.get(lang):
                swap(ex, old_gloss[lang], text, keep=False)
        if json.dumps(ex, ensure_ascii=False) != before:
            log.append(("published", f"{slug}/{ex['id']}", "*", before, json.dumps(ex, ensure_ascii=False), why))

# ---------- 2. systemic fixes ----------
for _, v in rows:
    if v.get("construction"):
        word = v.get("pointed") or ""
        construct = re.search("ַת$", word) or re.search("ֵי$", word)
        if not (v.get("pos") == "noun" and construct):
            change("sourced", v["lemma"], v, "construction", None, "помета смихут у слова в абсолютной форме")
    tr = v.get("translit") or ""
    if "ק" in v.get("lemma", "") and "q" in tr:
        change("sourced", v["lemma"], v, "translit", tr.replace("q", "k"), "ק везде передаётся как k")


def dialogue_translit(key, rec, path, he, tr):
    new = re.sub(r"\bshene\b", "shnei", tr)
    new = re.sub(r"\bshete\b", "shtei", new)
    new = re.sub(r"\bsheniya\b", "shniya", new)
    if re.search("(^|[ ־])כָּל($|[ ־?!.,])", he):
        new = re.sub(r"\bkal\b", "kol", new)
    if new != tr:
        change("curriculum", key, rec, path, new, "транслитерация диалога (shnei, shtei, shniya, kol)")


def feminine(ru):
    def one(m):
        stem, end = m.group(1), m.group(2)
        if end == "ийся":
            return stem + "аяся"
        if end == "ый" or end == "ой":
            return stem + "ая"
        return stem + ("ая" if stem[-1] in "кгхжшщч" else "яя")
    return re.sub(r"\b(\w+?)(ийся|ый|ий|ой)(?=(?:, \w+)* \(ж\.\))", one, ru)


for key, item in cur_items.items():
    for part in ("lines", "replies"):
        for i, line in enumerate(item.get(part) or []):
            if line.get("tr") and line.get("p"):
                dialogue_translit(key, item, f"{part}.{i}.tr", line["p"], line["tr"])
    if "(ж.)" in (item.get("ru") or "") and feminine(item["ru"]) != item["ru"]:
        change("curriculum", key, item, "ru", feminine(item["ru"]), "женская форма в переводе")


# verbs: ktiv male in the plain column, and the sheva before a consonant-initial suffix
def male(pointed):
    out = re.sub("([א-ת])([ּׁׂ]*)ֹ", r"\1\2ו", pointed)
    out = re.sub("וֹ", "ו", out)
    out = re.sub("([א-ת])([ּׁׂ]*)ֻ", r"\1\2ו", out)
    out = re.sub("ו(?=ו)", "", out) if "וו" in out and "וו" not in consonants(pointed) else out
    out = out.replace("לוא", "לא")
    return consonants(out)


SUFFIX = "(תִּי|תָּ|תְּ|תֶּם|תֶּן|תִי|תָ|תְ|תֶם|תֶן|נוּ|נָה)$"
for key, verb in verbs.items():
    changed = {row[2] for row in log if row[1] == f"verb:{key}"}
    for tense in ("past", "future"):
        for person, form in (verb.get(tense) or {}).items():
            pointed = form.get("pointed") or ""
            if verb.get("binyan") in ("hifil", "hitpael"):
                fixed = re.sub("([בגדזחטכךלמנסעפףצץקרשת])([ּׁׂ]*)(?=" + SUFFIX + ")",
                               lambda m: m.group(1) + m.group(2) + "ְ", pointed)
                if fixed != pointed:
                    change("verbs", f"verb:{key}", verb, f"{tense}.{person}.pointed", fixed, "пропущенный шва")
                    pointed = fixed
            plain = form.get("plain")
            touched = f"{tense}.{person}.pointed" in changed
            if pointed and plain is not None and (touched or plain == consonants(pointed)) and male(pointed) != plain:
                change("verbs", f"verb:{key}", verb, f"{tense}.{person}.plain", male(pointed), "plain в ктив мале")

# published: convo lessons — a real distractor, a varying right answer, no stale TTS note
for les in pub["lessons"]:
    expl = les.get("explanation") or {}
    for lang, text in list(expl.items()):
        if les["slug"].startswith("convo-") and re.search("TTS", text):
            kept = " ".join(s for s in re.split(r"(?<=[.!?])\s+", text) if "TTS" not in s)
            change("published", les["slug"], les, f"explanation.{lang}", kept, "устаревшая фраза про TTS")
    mcs = [e for e in les["exercises"] if e.get("type") == "mc" and len(e.get("choices") or []) == 2]
    if les["slug"].startswith("convo-") and len(mcs) > 1:
        right = [next(c for c in e["choices"] if c["id"] in e["accepted"]) for e in mcs]
        for i, ex in enumerate(mcs):
            if not any(c.get("en") == "goodbye" and c["id"] == "x" for c in ex["choices"]):
                continue
            other = dict(right[(i + 1) % len(right)])
            if other.get("en") == right[i].get("en"):
                continue
            other["id"] = "x"
            change("published", f"{les['slug']}/{ex['id']}", ex, "choices", [right[i], other],
                   "дистрактор из того же урока")
    for i, ex in enumerate(mcs):
        first_is_right = ex["choices"][0]["id"] in ex["accepted"]
        if first_is_right == (i % 2 == 1):
            change("published", f"{les['slug']}/{ex['id']}", ex, "choices", ex["choices"][::-1],
                   "правильный ответ не всегда первый")

for _, v in rows:
    if v["rk"] in SHORT:
        for lang, text in zip(("en", "ru", "uk", "es", "fr"), SHORT[v["rk"]]):
            if v.get(lang) != text:
                change("sourced", v["rk"], v, lang, text, "короткий перевод вместо словарного определения")
    if v["rk"] == "A113.4":
        for field in ("pointed", "unpointed"):
            if v[field].endswith(" ."):
                change("sourced", v["rk"], v, field, v[field][:-2], "лишняя точка в слове")

for _, v in rows:
    for lang in ("en", "ru", "uk", "es", "fr"):
        if v.get(lang) and no_hebrew(v[lang]) != v[lang]:
            change("sourced", v["rk"], v, lang, no_hebrew(v[lang]), "в переводе-карточке не должно быть иврита")
for key, item in cur_items.items():
    if item.get("t") in ("w", "s", "i"):
        for lang in ("en", "ru", "uk", "es", "fr"):
            if item.get(lang) and no_hebrew(item[lang]) != item[lang]:
                change("curriculum", key, item, lang, no_hebrew(item[lang]), "в переводе-карточке не должно быть иврита")

# ---------- 3. keep the locked everyday senses in step with the corrected rows ----------
expected = docs["expected-senses"]["words"]
for _, v in rows:
    if v.get("rk") in dec["delete"] or int(v.get("freq_rank") or 10**9) > 200:
        continue
    now = {"en": v.get("en"), "ru": v.get("ru"), "sense_source": v.get("sense_source")}
    options = [e for e in expected if e["he"] == v.get("unpointed")]
    if any(all(e.get(k) == now[k] for k in now) and str(e.get("example_en") or "") == str(v.get("example_en") or "")
           for e in options):
        continue
    entry = {"he": v.get("unpointed"), "rank": v.get("freq_rank"), **now}
    if v.get("example_en"):
        entry["example_en"] = v["example_en"]
    expected.append(entry)
    log.append(("expected-senses", v["lemma"], "words[]", "null", json.dumps(entry, ensure_ascii=False),
                "значение частого слова после исправления"))

# cards the reviewer took out of the course
gone = set(dec["delete"])
for les in docs["sourced-lessons"]["lessons"]:
    for v in [v for v in les["vocabulary"] if v.get("rk") in gone]:
        les["vocabulary"].remove(v)
        log.append(("sourced", v["rk"], "карточка", json.dumps(v["lemma"], ensure_ascii=False), "null", "удалена по ручной проверке"))
for v in list(docs["verbs"]["paradigms"]):
    name = f"verb:{v.get('id') or v['root'] + '-' + v['binyan']}"
    if name in gone:
        docs["verbs"]["paradigms"].remove(v)
        log.append(("verbs", name, "карточка", json.dumps(name), "null", "удалена по ручной проверке"))

for name, doc in docs.items():
    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    if name == "expected-senses":
        text = json.dumps(doc, ensure_ascii=False, indent=2)
    if doc != json.loads(raw[name]):
        (C / f"{name}.json").write_text(text + ("\n" if raw[name].endswith("\n") else ""), encoding="utf-8")

if log:
    path = R / "stage4-changes.tsv"
    new = not path.exists()
    with path.open("a", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, delimiter="\t")
        if new:
            w.writerow(["файл", "ключ", "поле", "было", "стало", "причина"])
        w.writerows(log)
with (R / "stage4-skipped.tsv").open("w", encoding="utf-8", newline="") as fh:
    w = csv.writer(fh, delimiter="\t")
    w.writerow(["партия", "ключ", "почему пропущено", "проблема"])
    w.writerows(skipped)
print("changes", len(log), dict(collections.Counter(r[0] for r in log)))
print("skipped", len(skipped), dict(collections.Counter(r[2].split(" (")[0] for r in skipped)))
