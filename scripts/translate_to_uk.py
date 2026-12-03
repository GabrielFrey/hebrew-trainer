#!/usr/bin/env python3
"""Add Ukrainian (`uk`) next to the existing he/ru/en fields via local Ollama.

Covers apps/mobile/content/curriculum.json (items: word/slang/idiom glosses, examples, usage,
lit, dialogue titles/lines/replies) and sourced-lessons.json (vocabulary `uk`, `example_uk`).

Only ADDS keys: an existing `uk` is never touched, no other field is changed.

  python3 scripts/translate_to_uk.py --limit 100   # dry run: translate 100 records into the
                                                   # progress cache, print 5 samples, write nothing
  python3 scripts/translate_to_uk.py               # translate everything missing, then apply to files
  python3 scripts/translate_to_uk.py --apply-only  # apply the cache without calling Ollama

Progress: .cache/uk-progress.json (id -> uk). Restarts resume; nothing is translated twice.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "apps" / "mobile" / "content"
CURRICULUM = CONTENT / "curriculum.json"
SOURCED = CONTENT / "sourced-lessons.json"
PROGRESS = ROOT / ".cache" / "uk-progress.json"
OLLAMA = "http://localhost:11434"
MODEL = "qwen3:32b"
THINK_KINDS = {"s", "n"}  # sentences and notes get a thinking pass; short glosses do not (10x faster)
CYR = re.compile(r"[Ѐ-ӿ]")
RU_ONLY = re.compile(r"[ыэъёЫЭЪЁ]|вечеринк|\b(что|это|был[аио]?|очень|есть|жаль|когда|можно|нужно|чтобы|тоже|только|огонь|огнем|хуже|некуда|если|или|нету|надо|потому|поэтому|сейчас|сегодня|вообще|уже не)\b", re.I)

KIND_HINT = {
    "g": "a dictionary gloss (short, lowercase unless proper noun)",
    "s": "one natural conversational sentence",
    "n": "a short explanatory note for a learner",
}


def tid(kind: str, he: str, en: str, ru: str) -> str:
    return hashlib.sha1(f"{kind}|{he}|{en}|{ru}".encode()).hexdigest()[:12]


# --- walk both files; yield (target dict, id, task) for every missing uk ------------------
def walk_curriculum(data: dict):
    for it in data["items"].values():
        he = it.get("p") or it.get("he") or ""
        pos = it.get("pos", "")
        if it["t"] == "v":
            continue  # verses already carry uk
        if it["t"] == "d":
            title = it.get("title")
            if isinstance(title, dict) and "uk" not in title:
                yield title, "uk", ("n", "", title.get("en", ""), title.get("ru", ""), "")
            for row in it.get("lines", []) + it.get("replies", []):
                if "uk" not in row:
                    yield row, "uk", ("s", row.get("p", ""), row.get("en", ""), row.get("ru", ""), "")
            continue
        if "uk" not in it and it.get("en") and it.get("ru") is not None:
            yield it, "uk", ("g", he, it["en"], it["ru"], pos)
        ex = it.get("ex")
        if ex and "uk" not in ex:
            yield ex, "uk", ("s", ex.get("p", ""), ex.get("en", ""), ex.get("ru", ""), "")
        for key in ("usage", "lit"):
            loc = it.get(key)
            if isinstance(loc, dict) and "uk" not in loc:
                yield loc, "uk", ("n", he, loc.get("en", ""), loc.get("ru", ""), "")


def walk_sourced(data: dict):
    for lesson in data["lessons"]:
        for v in lesson["vocabulary"]:
            he = v.get("pointed") or v.get("lemma") or ""
            if "uk" not in v and v.get("en"):
                yield v, "uk", ("g", he, v["en"], v.get("ru") or "", v.get("pos", ""))
            if "example_uk" not in v and v.get("example_he") and (v.get("example_en") or v.get("example_ru")):
                yield v, "example_uk", ("s", v["example_he"], v.get("example_en", ""), v.get("example_ru", ""), "")


FILES = [(CURRICULUM, walk_curriculum), (SOURCED, walk_sourced)]


def load(path: Path):
    raw = path.read_text(encoding="utf-8")
    data = json.loads(raw)
    return raw, data


def dump(data, newline: bool) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ("\n" if newline else "")


# --- Ollama -------------------------------------------------------------------------------
def _items(content: str) -> list[dict]:
    try:
        r = json.loads(content).get("r", [])
    except (ValueError, AttributeError):
        return []
    return [x for x in r if isinstance(x, dict)] if isinstance(r, list) else []


def call(batch: list[dict], think: bool = False) -> dict[str, str]:
    system = (
        "You translate Hebrew-learner course content into Ukrainian. Each input item: "
        "{i,k,he,pos,en,ru,x}. k: g=dictionary gloss, s=natural sentence, n=short learner note. "
        "Translate FULLY (every clause, never shorten) from en+ru; for k=n translate the ru text as the main source (he is the source for meaning/pos: pick the sense matching pos). "
        "For k=g give the equivalent gloss only ('/' separated alternatives allowed, keep the style of ru). "
        "Use correct Ukrainian (not Russian): і/ї/є/ґ, Ukrainian vocabulary. "
        "IMPORTANT: ru is RUSSIAN, never copy it: convert every word to Ukrainian "
        "(огонь->вогонь, невероятно->неймовірно, жаль->шкода, был->був, очень->дуже, хуже->гірше, "
        "некуда->нікуди, если->якщо, или->або, надо->треба, сейчас->зараз, сегодня->сьогодні, "
        "нужно->потрібно, можно->можна, спасибо->дякую, пожалуйста->будь ласка). "
        "Avoid Russianisms and calques: prefer idiomatic Ukrainian (e.g. 'шкода часу', not 'жаль часу'; "
        "'на жаль', 'у мене є', 'гарний', 'їсти'). Ukrainian preposition/case rules differ from Russian. "
        "Keep « » quotes and punctuation. Never explain. "
        'Reply ONLY JSON: {"r":[{"i":"<same id>","uk":"<translation>"}]}'
    )
    ru_by_id = {b["i"]: b["ru"] for b in batch}
    kind_by_id = {b["i"]: b["k"] for b in batch}
    r = requests.post(f"{OLLAMA}/api/chat", timeout=1200, json={
        "model": MODEL, "stream": False, "format": "json", "think": think,
        "options": {"temperature": 0.1},
        "messages": [{"role": "system", "content": system},
                     {"role": "user", "content": json.dumps(batch, ensure_ascii=False, separators=(",", ":"))}],
    })
    r.raise_for_status()
    out = {}
    for it in _items(r.json()["message"]["content"]):
        uk = it.get("uk")
        if isinstance(uk, str) and CYR.search(uk) and not RU_ONLY.search(uk):
            src = ru_by_id.get(str(it.get("i")), "")
            a = re.findall(r"\w+", uk.lower())
            b = re.findall(r"\w+", src.lower())
            if kind_by_id.get(str(it.get("i"))) != "g" and len(a) >= 3 and len(set(a) & set(b)) / len(a) > 0.6:
                continue  # looks like a copy of the Russian
            out[str(it.get("i"))] = uk.strip()
    return out


def proofread(batch: list[dict], drafts: dict[str, str]) -> dict[str, str]:
    """Second pass: a reviewer fixes Russianisms, calques and grammar in the drafts."""
    items = [{"i": b["i"], "k": b["k"], "he": b["he"], "en": b["en"], "ru": b["ru"], "uk": drafts[b["i"]]}
             for b in batch if b["i"] in drafts]
    if not items:
        return drafts
    system = (
        "You are a strict native Ukrainian editor. For each item check the draft `uk` against he/en/ru. "
        "Fix: leftover Russian words or spelling, Russian calques ('жаль' for 'шкода', 'нікуди' not 'некуда'), "
        "wrong case/preposition government, wrong sense, unnatural phrasing. Keep it short and natural; "
        "keep punctuation and « » quotes. If the draft is already correct return it unchanged. "
        'Reply ONLY JSON: {"r":[{"i":"<id>","uk":"<final>"}]}'
    )
    r = requests.post(f"{OLLAMA}/api/chat", timeout=1200, json={
        "model": MODEL, "stream": False, "format": "json", "think": False, "options": {"temperature": 0},
        "messages": [{"role": "system", "content": system},
                     {"role": "user", "content": json.dumps(items, ensure_ascii=False, separators=(",", ":"))}]})
    r.raise_for_status()
    out = dict(drafts)
    for it in _items(r.json()["message"]["content"]):
        uk = it.get("uk")
        if isinstance(uk, str) and CYR.search(uk) and not RU_ONLY.search(uk):
            out[str(it.get("i"))] = uk.strip()
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, help="dry run on N records; writes only the progress cache")
    ap.add_argument("--batch", type=int, default=40)
    ap.add_argument("--apply-only", action="store_true")
    ap.add_argument("--samples", type=int, default=5)
    a = ap.parse_args()
    if not 30 <= a.batch <= 50:
        sys.exit("--batch must be 30..50")

    prog: dict[str, str] = json.loads(PROGRESS.read_text()) if PROGRESS.exists() else {}
    loaded = [(p, *load(p), w) for p, w in FILES]

    tasks: dict[str, tuple] = {}
    for _, _, data, walk in loaded:
        for _, _, t in walk(data):
            tasks.setdefault(tid(t[0], t[1], t[2], t[3]), t)
    todo = [k for k in tasks if k not in prog]
    print(f"records needing uk: {len(tasks)}; already cached: {len(tasks) - len(todo)}; to translate: {len(todo)}")

    if not a.apply_only:
        if a.limit:
            todo = todo[: a.limit]
        names = {m["name"] for m in requests.get(f"{OLLAMA}/api/tags", timeout=10).json()["models"]}
        if MODEL not in names:
            sys.exit(f"{MODEL} not in Ollama: {sorted(names)}")
        bad = 0
        todo.sort(key=lambda k: tasks[k][0])  # batches share one kind
        chunks = []
        for k in todo:
            if chunks and tasks[chunks[-1][0]][0] == tasks[k][0] and len(chunks[-1]) < a.batch:
                chunks[-1].append(k)
            else:
                chunks.append([k])
        for b, ids in enumerate(chunks):
            items = [{"i": str(n), "k": tasks[k][0], "he": tasks[k][1], "pos": tasks[k][4],
                      "en": tasks[k][2], "ru": tasks[k][3]} for n, k in enumerate(ids)]
            res = {}
            for attempt in range(3):
                try:
                    res = proofread(items, call(items, tasks[ids[0]][0] in THINK_KINDS))
                    break
                except Exception as e:  # noqa: BLE001  bad JSON / timeout: retry the batch
                    print(f"  batch {b + 1} attempt {attempt + 1} failed: {e!r}", flush=True)
            for n, k in enumerate(ids):
                if str(n) in res:
                    prog[k] = res[str(n)]
                else:
                    bad += 1
            PROGRESS.parent.mkdir(exist_ok=True)
            PROGRESS.write_text(json.dumps(prog, ensure_ascii=False, separators=(",", ":")))
            print(f"  batch {b + 1}/{len(chunks)} (rejected so far: {bad})", flush=True)
        if a.limit:
            print(f"dry run done, content untouched. translated={len(todo) - bad} rejected={bad}")
            shown = 0
            for k in todo:
                if k in prog and shown < a.samples:
                    k_, he, en, ru, pos = tasks[k]
                    print(f"[{k_}/{pos or '-'}] he={he} | ru={ru} | en={en}\n    -> uk={prog[k]}")
                    shown += 1
            return

    applied = 0
    for path, raw, data, walk in loaded:
        for target, key, t in list(walk(data)):
            uk = prog.get(tid(t[0], t[1], t[2], t[3]))
            if uk and key not in target:  # add only, never overwrite
                target[key] = uk
                applied += 1
        new = dump(data, raw.endswith("\n"))
        if new != raw:
            path.write_text(new, encoding="utf-8")
    left = sum(1 for _, _, d, w in loaded for _ in w(d))
    print(f"applied={applied} still_missing={left}")


if __name__ == "__main__":
    main()
