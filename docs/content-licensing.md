# Content licensing

Every asset that ships or is fetched must have a row here (or in `content/sources/`). Unpublished drafts cannot be served to learners.

| Asset | License | Source | Notes |
| --- | --- | --- | --- |
| Brand name "Biti", UI copy, original lessons, original vocabulary glosses | Proprietary © Biti project | This repository | Original teaching text. Do not copy other course structures or brand assets. |
| Biti mascot (SVG) | Proprietary | `packages/ui` / `apps/web` | Original house mark. Not derived from Duolingo, Mondly, or the legacy Gama mascot. |
| Design tokens / palette | Proprietary | `packages/design-tokens` | Mediterranean ink/sand/pomegranate/olive. Not a competitor palette clone. |
| Noto Sans Hebrew | SIL OFL 1.1 | Google Fonts via `next/font/google` | UI + niqqud-capable sans. |
| Frank Ruhl Libre | SIL OFL 1.1 | Google Fonts via `next/font/google` | Reading face; verify mark placement in browsers. |
| Source Serif 4 | SIL OFL 1.1 | Google Fonts via `next/font/google` | UI LTR serif for ru/en headings. |
| Legacy trainer in `legacy/ivrit-s-nulya` | Same as `main` | Copied on this branch only | Reuse source for verbs/keyboard. Not shipped as the product. |
| Wiktionary fetches | CC BY-SA | https://en.wiktionary.org/wiki/Wiktionary:Copyrights | Attribution + share-alike. Stored on `ContentSource`. Never auto-published. |
| Academy of the Hebrew Language pages | Respect site terms | https://hebrew-academy.org.il/ | Adapter records URL/date/checksum. Editorial decides if reuse is permitted. |
| Project Ben-Yehuda texts | Public domain (project terms) | https://benyehuda.org/ | Advanced reading only after editorial review. |
| Frequency lists | Only open lists with recorded license | `content/sources/` | First release uses an original short starter list, not a scraped corpus. |
| Russian word glosses on sourced lessons | Mixed: see the rows below | Lesson rows in `apps/mobile/content/sourced-lessons.json` | `sense_source` is `tatoeba`, `opus`, `dictionary`, `frequency`, `kaikki_first`, or `llm`. `ru_source` is `dictionary:openrussian`, `dictionary:wikidict-ru`, `opus:opensubtitles`, or `llm`. `sense_flag: missing` marks a wording Kaikki does not list. Ranks 1–200 are locked in `expected-senses.json`. Hebrew text is unchanged. No subtitle sentence is stored. |
| Wikidata bilingual titles (`wikidict-ru`, `wikidict-en`, `wikidict-dsl-ru`) | CC0 1.0 | https://github.com/open-dict-data/wikidict-ru and https://github.com/open-dsl-dict/wikidict-dsl-ru | Wikipedia article titles from Wikidata interlanguage links, not learner lexemes. Used only when a Hebrew key has one English title and one Russian title and that Russian word is already the gloss. The DSL repository is the same data; the plain lists were the file that was read. The title lists are not shipped. |
| OpenRussian headwords | CC BY-SA 4.0 | https://github.com/Badestrand/russian-dictionary | Russian citation forms with English glosses. No Hebrew column. A headword is used when it is the dominant OpenSubtitles alignment for the chosen English gloss, or when the Russian gloss already on the row is that headword. Attribute: OpenRussian / Badestrand, CC BY-SA 4.0. The CSV files are not shipped. |
| OpenSubtitles word alignments (OPUS v2018, he–ru, en–he, en–ru) | Corpus text not redistributed | http://www.opensubtitles.org/ | Alignment counts choose the everyday sense. The subtitle sentences and the `.dic.gz` files are not in the app. OPUS asks for a link to opensubtitles.org and a citation of Lison & Tiedemann, 2016, OpenSubtitles2016, LREC. opensubtitles.org does not grant a commercial licence for the subtitle text, so the text itself is not shipped. |
| Tanzil Quran translations (OPUS) | Not used | https://tanzil.net/trans/ | Skipped. Translations are non-commercial only, and redistributing the translation collection needs Tanzil's permission. |
| TED2020 (OPUS) | Not used | https://www.ted.com/about/our-organization/our-policies-terms/ted-talks-usage-policy | Skipped. TED Talks transcripts are CC BY-NC-ND 4.0. The ND term forbids derivatives and the terms forbid putting transcripts into an app or dataset. |

## TTS / recordings

No TTS key is present. The audio module reports `capability: unavailable`. Native recordings require license + consent fields before publish. Cache key if a provider is added: `(pointed_text, voice, provider, version)`.

## Forbidden

- Copying Duolingo / Mondly / other course trees, audio, or characters.
- Shipping unlicensed news text.
- Auto-publishing fetched third-party text.
- Storing learner voice without explicit opt-in.
