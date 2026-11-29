# Data licenses

Checked 29 November 2026. This file is the decision record for sources the lesson-engine brief named. It is not legal advice.

`scripts/import_sourced_lessons.py` pins the dump version and sha256. It writes `apps/mobile/content/sourced-lessons.json`. Raw dumps stay in a gitignored cache. The hand-built alphabet course in `published.json` is separate and is not claimed to come from these dumps.

| Source | Licence found | Commercial App Store | Decision |
| --- | --- | --- | --- |
| Kaikki Hebrew JSONL (Wiktionary) | CC BY-SA 3.0 (Wiktionary text). See [Wiktionary:Copyrights](https://en.wiktionary.org/wiki/Wiktionary:Copyrights). | Allowed, with attribution and share-alike on the adapted entries. The app binary does not have to become BY-SA. The shipped word list does. | Bundled in `sourced-lessons.json`. Each row cites `kaikki:<word>`. File pinned by sha256 in the script (Hebrew edition, Last-Modified 30 Oct 2026). |
| Tatoeba sentences | CC BY 2.0 FR ([terms of use](https://tatoeba.org/en/terms_of_use)). | Allowed with attribution: sentence id and author. | Bundled as `example_he` / `example_en` / `example_ru` with `example_source: tatoeba:<id>` and `example_author`. Export dated 28 Nov 2026. |
| Tatoeba audio | Chosen per recording. CC BY-NC is common. | Only CC BY, CC BY-SA, or CC0. | Not imported. Listening stays off. |
| Hermit Dave FrequencyWords `he_50k` | CC BY-SA 4.0 ([repository](https://github.com/hermitdave/FrequencyWords)), commit `bd9e231`. | Allowed with attribution and share-alike on the ordering. | Used to rank Kaikki words. The rank is stored on each row. The raw list is not committed. |
| Dicta Nakdan | Site terms forbid access except through their interface, and storing the output is not granted. | Not clear enough. | Skipped. |
| MILA Hebrew resources | MILA's own agreements. No commercial App Store grant was found. | No. | Skipped. |

## What the app attributes today

`/attribution` (linked from Profile) names Kaikki / Hebrew Wiktionary (CC BY-SA 3.0), Tatoeba (CC BY 2.0 FR), FrequencyWords (CC BY-SA 4.0), and Noto Sans Hebrew (SIL OFL 1.1). Links: [kaikki.org/dictionary/Hebrew](https://kaikki.org/dictionary/Hebrew/), [tatoeba.org](https://tatoeba.org/en/terms_of_use), [FrequencyWords](https://github.com/hermitdave/FrequencyWords). No LLM wrote the Hebrew in the shipped file.

## TTS

There is no `tts_fallback`. Listening challenges are omitted unless a bundled human recording matches the audio index sha256. Playback rate 0.7 is the same file, slowed down, not a second voice.
