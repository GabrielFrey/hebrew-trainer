# Recorded audio (flag `recordedAudio`, off in 1.0)

Biti only plays **human recordings by native speakers**. There is no text-to-speech path in the app, and
`validRef()` rejects any clip that is not `source: "recorded"` with a named speaker and a licence.

## Data

`apps/mobile/content/audio/index.json` lists audio packs (empty in 1.0):

```json
{ "format": "biti-audio-index", "version": 1, "packs": [
  { "id": "core-a1", "version": 1, "base": "https://<cdn>/biti/core-a1",
    "items": { "שלום": { "file": "w/shalom.m4a", "source": "recorded", "speaker": "Speaker A",
                        "license": "CC BY 4.0", "bytes": 12000, "sha256": "…" } } } ] }
```

Items are keyed by the **unpointed** Hebrew text (`audioKey()`: niqqud removed, maqaf → space), so the same
recording serves a word on its teach card, as a quiz prompt, inside a dialogue line or a verse. This is the
per-item audio field: one entry per curriculum text, looked up by the text every screen already has.
`base: "bundled"` is for files shipped inside the app binary.

## Playback and offline packs

- `lib/audio-core.ts` (pure, tested): lookup, validation, `cachePath()` (`audio/<pack>/v<version>/<file>`),
  `downloadPlan()` (what is still missing for offline use, with total bytes), `sha256Matches()`.
- `lib/audio.ts`: web uses `HTMLAudioElement`. Native needs two adapters registered at startup when packs exist:
  `setAudioPlayer()` (e.g. expo-audio) and `setAudioStore()` (e.g. expo-file-system download + `has`/`uriFor`/`digest`).
  A cached clip that declares `sha256` plays only when `digest` returns that hash; a missing or different hash is not played.
  These modules are deliberately **not** in the 1.0 binary.
- `components/AudioButton.tsx` renders only when the flag is on, a player exists and the text has a recording.

## Before turning it on

1. Record with consenting native speakers; keep signed releases and the licence per clip.
2. Fill the index (a script can generate it from a folder of files + a CSV of speaker/licence).
3. Add the native adapters, verify `sha256` after download, and check the privacy label (no microphone use).
