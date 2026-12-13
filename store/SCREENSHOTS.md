# App Store screenshots (v2)

Captioned English screenshots for 1.0, captured from the Expo **web build** of the current UI (bottom tabs on
iPhone, side navigation on iPad) and composed with `scripts/compose_store_screenshots.py`.
Files (not committed, large binaries): `/workspace/biti-release/screenshots-v2/` on the build box.

| Slot | Caption (title / subtitle) | iPhone 6.9" (1320 × 2868) | iPad 13" (2064 × 2752) |
| --- | --- | --- | --- |
| 1 | Learn Modern Hebrew / From the first letter to real life | `iphone-6.9-01-welcome.png` | `ipad-13-01-welcome.png` |
| 2 | A clear path to B2 / Alphabet, ulpan stages, vocabulary | `iphone-6.9-02-path-progress.png` | `ipad-13-02-path-progress.png` |
| 3 | Meet every word first / Niqqud, transliteration, example | `iphone-6.9-03-words-teach.png` | `ipad-13-03-words-teach.png` |
| 4 | Big, clear Hebrew / Quick questions, one at a time | `iphone-6.9-04-words-big-grid.png` | `ipad-13-04-words-big-grid.png` |
| 5 | Real everyday dialogues / Pick the reply an Israeli would say | `iphone-6.9-05-dialogue-q1.png` | `ipad-13-05-dialogue-q1.png` |
| 6 | Whole conversations / Every line with transliteration | `iphone-6.9-06-dialogue-teach.png` | `ipad-13-06-dialogue-teach.png` |
| 7 | Smart reviews / Each word returns before you forget it | `iphone-6.9-07-practice.png` | `ipad-13-07-practice.png` |
| 8 | Verb tables / Seven binyanim with niqqud | `iphone-6.9-08-verbs.png` | `ipad-13-08-verbs.png` |
| 9 | Master the alef-bet / Print forms, final letters, examples | `iphone-6.9-09-alphabet.png` | `ipad-13-09-alphabet.png` |

Rules followed:
- No Privacy or Profile screens; no paywall, tutor or audio UI (all behind flags that are off in 1.0).
- Only features that exist in the 1.0 build are shown; captions make no claims about audio, AI or prices.
- Demo progress (streak 13, finished early stages, a few review words) is seeded on the device for the path,
  practice and review shots; hearts are full in every shot.
- Apple accepts 6.9" for all iPhone sizes and 13" for all iPad sizes, so these two sets are enough.
- Other locales: the same layout can be regenerated with translated captions; 1.0 uploads English to every
  locale unless localised sets are produced.

Upload order in App Store Connect: slot 1 first (it is the one shown in search results).
