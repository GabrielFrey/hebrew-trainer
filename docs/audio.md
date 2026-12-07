# Pronunciation audio (flag `recordedAudio`, on in the store build)

Biti plays **bundled clips only**: native-speaker recordings (`source: "recorded"`) and pre-rendered synthetic
clips (`source: "synth"`, made offline by `scripts/build_word_audio.py`). There is no on-device or remote
text-to-speech at runtime, and `validRef()` rejects any other source or a clip without a speaker/voice and a licence.

## Synthetic word pack (currently removed and switched off)

**Status:** the macOS Carmit clips were removed from the bundle because the macOS licence (section 2F) forbids
distributing system-voice audio in public or commercial products. Playback of `source: "synth"` clips is behind the
flag `synthAudio` (default off) and `index.json` has no packs. The script and code stay; to bring this back, render
with a commercially licensed voice, regenerate the bundle and enable the flag.

`python3 scripts/build_word_audio.py` renders every word, slang item, idiom, example sentence and dialogue line
in `curriculum.json` with the macOS `he-IL` voice (Carmit) into `apps/mobile/assets/audio/words/*.m4a`
(AAC 48 kbps, incremental), then regenerates `content/audio/index.json` (pack `words-synth`),
`lib/audio-bundle.ts` (sha256 per file) and `lib/audio-assets.ts` (Metro `require`s). Native-speaker packs listed
before `words-synth` win. Swap `synth()` for a neural engine (Azure `he-IL-HilaNeural` / `AvriNeural`) to improve
quality without touching the app. Tap the speaker button to play, long-press to play at 0.7× speed.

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
- `lib/audio.ts`: web uses `HTMLAudioElement`. Native playback is `expo-audio`, registered from `lib/audio-native.ts`.
  The store build plays a clip only when the pack is `bundled`, the file is listed in `lib/audio-bundle.ts`, and `sha256Bytes` of the file matches the index. Remote URLs are not fetched. The play button stays hidden when that clip does not exist.
- `expo-audio` is configured with `microphonePermission` set only so the binary can explain that the microphone is unused, `recordAudioAndroid: false`, and background recording off. The app never asks to record.
- `components/AudioButton.tsx` renders only when the flag is on, a player exists and the text has a recording.

## Before turning it on

1. Record with consenting native speakers; keep signed releases and the licence per clip.
2. Fill the index (a script can generate it from a folder of files + a CSV of speaker/licence).
3. Add the file to `BUNDLED_AUDIO` with the sha256 of its bytes, point `setBundledByteReader` at those bytes, and keep the microphone unused.
