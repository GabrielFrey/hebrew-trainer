#!/usr/bin/env python3
"""Translate new interface strings with the local Ollama model and generate the TypeScript dictionaries.

  python3 scripts/ui_l10n.py social            # fill missing keys in ru/uk/he/es/fr, then write the dictionaries
  python3 scripts/ui_l10n.py social --check    # exit 1 if any language misses a key or breaks a placeholder
  python3 scripts/ui_l10n.py social --redo a.b # translate these keys again (comma-separated)

Source of truth: content/l10n/ui/<ns>.en.json (written by hand).
Per language:    content/l10n/ui/<ns>.<lang>.json (machine-filled, reviewable, never overwritten unless --redo).
Generated:       the <ns> block at the end of packages/i18n/src/<lang>.ts, as a plain literal

A plural group is an object with an "other" key. Every language carries one/few/many/other, as in the
existing dictionaries; languages without few/many repeat "other" there.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UI = ROOT / "content" / "l10n" / "ui"
OUT = ROOT / "packages" / "i18n" / "src"
LANGS = ["en", "ru", "he", "uk", "es", "fr"]
TARGETS = ["ru", "uk", "he", "es", "fr"]
NAMES = {"ru": "Russian (русский)", "uk": "Ukrainian (українська)", "he": "Modern Hebrew (עברית), written in Hebrew letters", "es": "Spanish (español)", "fr": "French (français)"}
FORMS = ["one", "few", "many", "other"]
OLLAMA = "http://localhost:11434/api/chat"
MODEL = "qwen3:32b"
HOLE = re.compile(r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}")
CYR = re.compile(r"[Ѐ-ӿ]")
HEB = re.compile(r"[֐-׿]")
LAT = re.compile(r"[A-Za-z]")
# Letters each language may use, once placeholders and the kept words are removed.
SCRIPT = {
    "en": re.compile(r"[A-Za-z]"),
    "es": re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]"),
    "fr": re.compile(r"[A-Za-zÀÂÆÇÉÈÊËÎÏÔŒÙÛÜŸàâæçéèêëîïôœùûüÿ]"),
    "ru": re.compile(r"[А-Яа-яЁё]"),
    "uk": re.compile(r"[А-Яа-яЄєІіЇїҐґ'’]"),
    "he": re.compile(r"[\u05D0-\u05EA\u05F0-\u05F4]"),
}
KEEP = {"Biti", "XP", "Apple", "iPhone", "@"}


def is_plural(node) -> bool:
    return isinstance(node, dict) and "other" in node


def flatten(node, prefix="", out=None):
    out = {} if out is None else out
    for key, value in node.items():
        path = f"{prefix}{key}"
        if is_plural(value) or isinstance(value, str):
            out[path] = value
        else:
            flatten(value, path + ".", out)
    return out


def unflatten(flat: dict, order: list[str]) -> dict:
    root: dict = {}
    for path in order:
        cur = root
        parts = path.split(".")
        for p in parts[:-1]:
            cur = cur.setdefault(p, {})
        cur[parts[-1]] = flat[path]
    return root


def holes(text: str) -> list[str]:
    return sorted(HOLE.findall(text))


def full_plural(value) -> dict:
    other = value.get("other", "")
    return {f: value.get(f) or other for f in FORMS}


def problems(lang: str, key: str, en, value) -> list[str]:
    out = []
    pairs = []
    if is_plural(en):
        if not is_plural(value):
            return [f"{lang} {key}: plural group expected"]
        for f in FORMS:
            pairs.append((full_plural(en)[f], value.get(f)))
    else:
        pairs.append((en, value))
    for src, dst in pairs:
        if not isinstance(dst, str) or not dst.strip():
            out.append(f"{lang} {key}: empty")
            continue
        if holes(src) != holes(dst):
            out.append(f"{lang} {key}: placeholders {holes(dst)} != {holes(src)}")
        bare = HOLE.sub("", dst)
        for word in KEEP:
            bare = bare.replace(word, "")
        if lang in ("ru", "uk") and not CYR.search(bare) and re.search(r"[A-Za-z]{3}", bare):
            out.append(f"{lang} {key}: left in English")
        letters = re.sub(r"[^\w]|[\d_]", "", bare)
        foreign = "".join(ch for ch in letters if not SCRIPT[lang].match(ch))
        if foreign:
            out.append(f"{lang} {key}: letters outside the {lang} script: {foreign[:12]}")
        if lang == "he" and not HEB.search(bare) and re.search(r"[A-Za-z]{3}", bare):
            out.append(f"{lang} {key}: left in English")
    return out


THINK = False


def ask(lang: str, batch: dict, temperature: float = 0.2) -> dict:
    rules = (
        f"Translate the user-interface strings of Biti, a friendly app for learning Hebrew, from English into {NAMES[lang]}.\n"
        "Return one JSON object with exactly the same keys.\n"
        "Rules: keep every {placeholder} unchanged; keep the words Biti, XP and Apple as they are; "
        "short, natural, informal-polite app wording (address the user as 'you' the way apps in that language do"
        + ("; Ukrainian must be real Ukrainian, not Russian" if lang == "uk" else "")
        + ("; Hebrew in modern everyday style, without niqqud, gender-neutral where possible" if lang == "he" else "")
        + ").\n"
        "A value that is an object with one/few/many/other is a plural group for {count}: return an object with "
        "one, few, many and other, filled by that language's plural rules; where the language has no few/many form, repeat the 'other' text.\n"
        "Glossary: 'cloud' means online storage of the account (not the sky); 'nickname' is a public user name; "
        "'league' is a weekly competition group (Hebrew: ליגה); 'signed in' means logged in (Hebrew: מחובר/ת); keep durations exact (one hour is one hour). "
        "Write every word in the target language's own alphabet only; never mix in words from other languages.\n"
        "Return only the JSON."
    )
    body = {
        "model": MODEL,
        "stream": False,
        "think": THINK,
        "format": "json",
        "options": {"temperature": temperature},
        "messages": [
            {"role": "system", "content": rules},
            {"role": "user", "content": f"Target language: {NAMES[lang]}. Every value must be in {NAMES[lang]}.\n" + json.dumps(batch, ensure_ascii=False, indent=1)},
        ],
    }
    req = urllib.request.Request(OLLAMA, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as res:
        reply = json.loads(res.read())["message"]["content"]
    reply = re.sub(r"<think>.*?</think>", "", reply, flags=re.S).strip()
    return json.loads(reply)


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def ts_literal(node, indent=2) -> str:
    pad = " " * indent
    if isinstance(node, str):
        return json.dumps(node, ensure_ascii=False)
    lines = ["{"]
    for key, value in node.items():
        name = key if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key) else json.dumps(key)
        lines.append(f"{pad}{name}: {ts_literal(value, indent + 2)},")
    lines.append(" " * (indent - 2) + "}")
    return "\n".join(lines)


def write_block(lang: str, ns: str, tree: dict) -> None:
    """Put `<ns>: {...}` as a plain literal at the end of packages/i18n/src/<lang>.ts.

    A literal, not an import: the web build type-checks these files without .ts imports and
    apps/api/tests/test_i18n_parity.py parses them as data. The block is always the last key.
    """
    path = OUT / f"{lang}.ts"
    text = path.read_text(encoding="utf-8")
    end = text.rindex("\n} as const;")
    head = f"\n  {ns}: "
    cut = text.find(head)
    body = text[:cut] if cut != -1 else text[:end]
    path.write_text(f"{body}{head}{ts_literal(tree, 4)},{text[end:]}", encoding="utf-8")


def main() -> int:
    global THINK, MODEL
    ap = argparse.ArgumentParser()
    ap.add_argument("ns")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--redo", default="")
    ap.add_argument("--batch", type=int, default=18)
    ap.add_argument("--tries", type=int, default=3)
    ap.add_argument("--langs", default=",".join(TARGETS))
    ap.add_argument("--model", default="")
    ap.add_argument("--think", action="store_true", help="let the model reason first: slower, fewer mistakes")
    args = ap.parse_args()
    THINK = args.think
    MODEL = args.model or MODEL
    src_path = UI / f"{args.ns}.en.json"
    en_tree = load(src_path)
    en = flatten(en_tree)
    order = list(en.keys())
    redo = {k for k in args.redo.split(",") if k}
    errors: list[str] = []
    per_lang: dict[str, dict] = {"en": {k: (full_plural(v) if is_plural(v) else v) for k, v in en.items()}}
    only = [x for x in args.langs.split(",") if x]
    for lang in TARGETS:
        path = UI / f"{args.ns}.{lang}.json"
        have = flatten(load(path)) if path.exists() else {}
        have = {k: v for k, v in have.items() if k in en and (k not in redo or lang not in only)}
        missing = [k for k in order if k not in have or problems(lang, k, en[k], have[k])]
        if missing and not args.check:
            for i in range(0, len(missing), args.batch):
                keys = missing[i : i + args.batch]
                batch = {k: (full_plural(en[k]) if is_plural(en[k]) else en[k]) for k in keys}
                for attempt in range(args.tries):
                    try:
                        got = ask(lang, batch, min(0.2 + 0.15 * attempt, 1.0))
                    except Exception as exc:  # noqa: BLE001
                        print(f"{lang}: ollama error {exc}", file=sys.stderr)
                        continue
                    bad = [k for k in keys if k not in got or problems(lang, k, en[k], got[k])]
                    for k in keys:
                        if k in got and k not in bad:
                            have[k] = full_plural(got[k]) if is_plural(en[k]) else got[k]
                    keys = bad
                    batch = {k: batch[k] for k in keys}
                    if not keys:
                        break
                print(f"{lang}: {len(missing)} asked, {len(keys)} still bad")
            path.write_text(json.dumps(unflatten({k: have[k] for k in order if k in have}, [k for k in order if k in have]), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        for k in order:
            if k not in have:
                errors.append(f"{lang} {k}: missing")
            else:
                errors.extend(problems(lang, k, en[k], have[k]))
        per_lang[lang] = have
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    if args.check:
        print(f"{args.ns}: {len(order)} keys complete in {len(LANGS)} languages")
        return 0
    for lang in LANGS:
        write_block(lang, args.ns, unflatten(per_lang[lang], order))
    print(f"wrote the {args.ns} block of packages/i18n/src/{{{','.join(LANGS)}}}.ts ({len(order)} keys)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
