#!/usr/bin/env python3
"""Re-translate Ukrainian dictionary glosses from Hebrew (and English), never from Russian.

  python3 scripts/retranslate_glosses.py --export DIR [--batch 100]   # DIR/in-NNN.json, DIR/glossary.md
  python3 scripts/retranslate_glosses.py --import DIR [--dry-run]     # validate DIR/out-NNN.json and apply

in-NNN.json: [{"id", "he", "pos", "en"}]   out-NNN.json: {"<id>": "<ukrainian gloss>"}
Rows the native reviewer already saw (content/review/uk/reviewed-ids.txt) are never exported or overwritten.
Ids: c:<item>:gloss (curriculum.json w/s items), s:<lesson>:<word>:gloss (sourced-lessons.json).
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "apps" / "mobile" / "content"
CUR, SRC = CONTENT / "curriculum.json", CONTENT / "sourced-lessons.json"
REVIEW = ROOT / "content" / "review" / "uk"
CYR = re.compile(r"[Ѐ-ӿ]")
BAD = re.compile(r"[ыэъёЫЭЪЁ]|[A-Za-z]{3,}")


def load(p: Path):
    raw = p.read_text(encoding="utf-8")
    return raw.endswith("\n"), json.loads(raw)


def dump(d, nl: bool) -> str:
    return json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ("\n" if nl else "")


def rows(cur, src, skip: set[str]):
    for iid, it in cur["items"].items():
        if it["t"] in ("w", "s") and it.get("en") and f"c:{iid}:gloss" not in skip:
            yield f"c:{iid}:gloss", it, "uk", it["p"], it.get("pos") or "", it["en"]
    for les in src["lessons"]:
        for r in les["vocabulary"]:
            rid = f"s:{les['slug']}:{r.get('unpointed') or r.get('lemma')}:gloss"
            if r.get("en") and rid not in skip:
                yield rid, r, "uk", r.get("pointed") or r["lemma"], r.get("pos") or "", r["en"]


def glossary() -> str:
    pairs = []
    for ln in (REVIEW / "applied-log.tsv").read_text(encoding="utf-8").splitlines():
        rid, before, after = (ln.split("\t") + ["", "", ""])[:3]
        if rid.endswith(":gloss") and before and after:
            pairs.append(f"- {before}  ->  {after}")
    return "\n".join(pairs[:120])


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--export", metavar="DIR")
    ap.add_argument("--import", dest="imp", metavar="DIR")
    ap.add_argument("--batch", type=int, default=100)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    skip = set((REVIEW / "reviewed-ids.txt").read_text(encoding="utf-8").split())
    nc, cur = load(CUR)
    ns, src = load(SRC)
    if a.export:
        out = Path(a.export)
        out.mkdir(parents=True, exist_ok=True)
        todo = [{"id": r[0], "he": r[3], "pos": r[4], "en": r[5]} for r in rows(cur, src, skip)]
        for i in range(0, len(todo), a.batch):
            (out / f"in-{i // a.batch + 1:03d}.json").write_text(json.dumps(todo[i : i + a.batch], ensure_ascii=False), encoding="utf-8")
        (out / "glossary.md").write_text("Wrong Russian-style glosses already corrected by a native reviewer (wrong -> right):\n" + glossary() + "\n", encoding="utf-8")
        print(f"{len(todo)} rows in {-(-len(todo) // a.batch)} batches -> {out}")
        return
    if a.imp:
        by = {r[0]: r for r in rows(cur, src, skip)}
        done, bad, missing = [], [], 0
        for f in sorted(Path(a.imp).glob("out-*.json")):
            for rid, uk in json.loads(f.read_text(encoding="utf-8")).items():
                uk = str(uk).strip()
                r = by.get(rid)
                if not r:
                    missing += 1
                elif not uk or not CYR.search(uk) or BAD.search(uk) or len(uk) > 90:
                    bad.append((rid, uk))
                elif r[1].get(r[2]) != uk:
                    done.append((rid, r[1].get(r[2], ""), uk))
                    r[1][r[2]] = uk
        print(f"apply {len(done)}, rejected {len(bad)}, unknown id {missing}")
        for rid, uk in bad[:20]:
            print("  rejected", rid, repr(uk))
        if not a.dry_run:
            CUR.write_text(dump(cur, nc), encoding="utf-8")
            SRC.write_text(dump(src, ns), encoding="utf-8")
            with (REVIEW / "retranslate-log.tsv").open("a", encoding="utf-8") as lg:
                for rid, b, n in done:
                    lg.write(f"{rid}\t{b}\t{n}\n")
            print("written")


if __name__ == "__main__":
    main()
