#!/usr/bin/env python3
"""Synthesise Hebrew pronunciation clips for every word, phrase, example and dialogue line in the curriculum.

Default engine is the macOS `say` voice Carmit (he_IL) + `afconvert` -> AAC m4a, so it runs offline and free.
Clips are keyed by the unpointed text (same key as lib/audio-core.ts `audioKey`), written incrementally
(existing files are kept), and registered in:
  apps/mobile/content/audio/index.json   (pack "words-synth", base "bundled", source "synth")
  apps/mobile/lib/audio-bundle.ts        (file -> sha256, pure data)
  apps/mobile/lib/audio-assets.ts        (file -> require(...), native only)

Usage: python3 scripts/build_word_audio.py [--limit N] [--voice Carmit] [--rate 150]
NOT FOR SHIPPING: the macOS licence forbids distributing system-voice audio publicly or commercially, so the
default engine needs --allow-system-voice (local experiments only). Use a commercially licensed voice for release
and turn on the `synthAudio` flag. A neural engine (Azure he-IL-HilaNeural / AvriNeural) can replace `synth()` later without touching the app.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import re
import subprocess
import tempfile
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MOBILE = ROOT / "apps" / "mobile"
OUT = MOBILE / "assets" / "audio" / "words"
POINTS = re.compile(r"[֑-ׇ]")


def audio_key(text: str) -> str:
    t = unicodedata.normalize("NFC", text).replace("־", " ")
    return re.sub(r"\s+", " ", POINTS.sub("", t)).strip()


def collect() -> dict[str, str]:
    """audio key -> best pointed text (pointed text is what we speak)."""
    items = json.loads((MOBILE / "content" / "curriculum.json").read_text("utf8"))["items"]
    found: dict[str, str] = {}

    def add(pointed: str | None, plain: str | None = None) -> None:
        if not pointed and not plain:
            return
        key = audio_key(plain or pointed or "")
        if not key or not re.search(r"[א-ת]", key):
            return
        if key not in found or (pointed and POINTS.search(pointed) and not POINTS.search(found[key])):
            found[key] = pointed or plain or ""

    for item in items.values():
        add(item.get("p"), item.get("he"))
        ex = item.get("ex")
        for e in ex if isinstance(ex, list) else [ex] if isinstance(ex, dict) else []:
            add(e.get("p"))
        for line in item.get("lines") or []:
            add(line.get("p"))
        for reply in item.get("replies") or []:
            add(reply.get("p"))
    return found


def synth(text: str, dest: Path, voice: str, rate: int) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        aiff = Path(tmp) / "c.aiff"
        subprocess.run(["say", "-v", voice, "-r", str(rate), "-o", str(aiff), text], check=True)
        subprocess.run(["afconvert", str(aiff), str(dest), "-f", "m4af", "-d", "aac", "-b", "48000"], check=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--voice", default="Carmit")
    ap.add_argument("--rate", type=int, default=150)
    ap.add_argument("--allow-system-voice", action="store_true", help="acknowledge the macOS voice licence limits (local use only)")
    args = ap.parse_args()
    if not args.allow_system_voice:
        raise SystemExit("Refusing to render: the macOS voice licence forbids shipping its audio. Pass --allow-system-voice for local use only.")

    OUT.mkdir(parents=True, exist_ok=True)
    texts = collect()
    keys = sorted(texts)
    if args.limit:
        keys = keys[: args.limit]
    items: dict[str, dict] = {}
    hashes: dict[str, str] = {}
    names = {key: hashlib.sha1(key.encode("utf8")).hexdigest()[:12] + ".m4a" for key in keys}
    todo = [k for k in keys if not (OUT / names[k]).exists()]
    made = len(todo)

    def work(key: str) -> None:
        part = OUT / (names[key] + ".part.m4a")
        synth(texts[key], part, args.voice, args.rate)
        part.rename(OUT / names[key])

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(work, todo))
    for key in keys:
        name = names[key]
        dest = OUT / name
        data = dest.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        hashes[name] = sha
        items[key] = {
            "file": f"w/{name}",
            "source": "synth",
            "speaker": f"{args.voice} (macOS he-IL voice)",
            "license": "synthetic",
            "bytes": len(data),
            "sha256": sha,
        }

    index = {
        "format": "biti-audio-index",
        "version": 1,
        "note": "Pack 'words-synth' is synthesised pronunciation (scripts/build_word_audio.py). Native-speaker packs go before it and win.",
        "packs": [{"id": "words-synth", "version": 1, "base": "bundled", "items": items}],
    }
    (MOBILE / "content" / "audio" / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", "utf8")

    bundle = ["/**", " * GENERATED by scripts/build_word_audio.py. Bundled clips and the sha256 of their bytes (pure data).", " */",
              "export type BundledClip = { sha256: string };", "", "export const BUNDLED_AUDIO: Record<string, BundledClip> = {"]
    bundle += [f'  "{n}": {{ sha256: "{h}" }},' for n, h in sorted(hashes.items())]
    bundle += ["};", "", "export function bundledRecordingCount(): number {", "  return Object.keys(BUNDLED_AUDIO).length;", "}", ""]
    (MOBILE / "lib" / "audio-bundle.ts").write_text("\n".join(bundle), "utf8")

    assets = ["/** GENERATED by scripts/build_word_audio.py. Metro asset modules for the bundled clips (native only). */",
              "export const AUDIO_ASSETS: Record<string, number> = {"]
    assets += [f'  "{n}": require("../assets/audio/words/{n}"),' for n in sorted(hashes)]
    assets += ["};", ""]
    (MOBILE / "lib" / "audio-assets.ts").write_text("\n".join(assets), "utf8")

    total = sum(i["bytes"] for i in items.values())
    print(f"clips {len(items)}  new {made}  size {total / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
