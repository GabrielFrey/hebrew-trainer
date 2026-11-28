# Data licenses

Checked 29 November 2026. This file is the decision record for sources the lesson-engine brief named. It is not legal advice. Shipping a source means a human publishes it after native review (`content/review/NATIVE_REVIEW.md`). The shipping course does not include any row from these imports.

| Source | Licence found | Commercial App Store | Decision |
| --- | --- | --- | --- |
| Kaikki / Wiktextract Hebrew (Wiktionary) | CC BY-SA 3.0 (Wiktionary text). See [Wiktionary:Copyrights](https://en.wiktionary.org/wiki/Wiktionary:Copyrights). | Allowed, with attribution and share-alike on the adapted entries. The app binary does not have to become BY-SA, but a shipped dictionary extract does. | Script can clean a local dump into `content/review/imports/out/`. Not bundled. Not downloaded by default (the dump is multi-gigabyte). |
| Tatoeba sentences | CC BY 2.0 FR for the sentence text ([terms of use](https://tatoeba.org/en/terms_of_use), [downloads](https://tatoeba.org/en/downloads)). | Allowed with attribution (link to tatoeba.org and the licence). | Text may be queued as pending. Not bundled. |
| Tatoeba audio | Chosen per recording. Empty licence means no use outside Tatoeba. CC BY-NC is common and forbids commercial use. | Only a recording whose own licence is CC BY, CC BY-SA, or CC0. | `audio_reusable()` drops NC, ND, and empty licences. No audio file is committed. |
| Hermit Dave FrequencyWords `he_50k` | Code is MIT. The lists are CC BY-SA 4.0 ([repository readme](https://github.com/hermitdave/FrequencyWords)). Built from OpenSubtitles. | Allowed with attribution and share-alike on the list. | Optional `--download` writes a pending file under the gitignored `out/` directory. Ranks are not copied onto shipping words, so the course stays proprietary. |
| Dicta Nakdan | The 2020 paper says the demo is free to use. The site terms (updated 2017) say not to access the service except through the interface they provide, and not to reuse content without permission. No published API contract for storing output. | Not clear enough. | Excluded. The script refuses it. |
| MILA Hebrew resources | Distributed under MILA's own agreements, not a public commercial grant. | No. | Excluded. |

## What the app attributes today

`/attribution` (linked from Profile) names Biti's own lists and Noto Sans Hebrew (SIL OFL 1.1). It does not name Wiktionary, Tatoeba, or FrequencyWords, because those texts are not in the binary. If a pending import is later published, add the attribution on that screen in the same change: source, licence, and a link.

## TTS

There is no `tts_fallback`. Listening challenges are omitted unless a bundled human recording matches the audio index sha256. Playback rate 0.7 is the same file, slowed down, not a second voice.
