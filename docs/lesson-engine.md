# Lesson engine v2

Flag `lessonEngineV2` (on in the store build). `EXPO_PUBLIC_FLAGS="-lessonEngineV2"` keeps the previous short player. Progress keys stay the lesson slug. FSRS cards are untouched. Splitting a generated lesson writes `apps/mobile/content/lesson-migration.json`, and the next launch copies a passing accuracy onto the new slugs whose items all came from that lesson.

## What the course looked like before

Published path (hand-built Alef–Gimel): 48 lessons and 4 checkpoints. Exercises per lesson min/avg/max 6 / 8.0 / 12. At about 15 seconds a challenge, that is roughly 1.5–3 minutes.

Generated path (`curriculum.json`, 2,060 items: 1,511 words, 347 slang, 124 dialogues, 47 idioms, 31 verses):

| Stage | Lessons before | Lessons now | Items |
| --- | --- | --- | --- |
| slang | 44 | 86 | 347 |
| upper | 95 | 151 | 619 |
| idioms | 6 | 11 | 47 |
| advanced | 57 | 94 | 385 |
| literary | 5 | 5 | 31 |
| fluent | 95 | 156 | 631 |

302 generated lessons became 503. The same 2,060 items, in smaller packs (about four words instead of eight). A tail of one or two items is folded into the previous pack so a lesson still has enough material. Literary stays five lessons.

The generated `upper` stage is A1 vocabulary. The path now shows it as a side section (`vocab1`, “Extra everyday words”) that opens after Alef. Dalet keeps the published level id `upper` and is filled from `sourced-lessons.json` (Kaikki words ordered by FrequencyWords, with Tatoeba sentences). That file is the one the provenance tests check. The 503 generated lessons stay as extra practice.

Every one of the 2,060 items is already inside exactly one lesson. The unused pool is not these items. `content/review/curriculum-dropped.json` holds about 3,501 rejected rows (prefixed forms, mixed senses, and the other filters). Those stay out.

Inside a generated lesson, only a slice of the items became an exercise (about four meaning questions, two picks, two typed answers, one match, one sentence). The engine now drills the lesson's own items through the types below, so a short list still fills 10–14 challenges. Pack size for generated word and slang lessons went from 8 to 4, which adds lessons without adding Hebrew. A passed old slug marks the new slugs done when their items were part of that old lesson.

## Anatomy

`buildLessonScript` in `apps/mobile/lib/lesson-engine.ts` returns 10–14 challenges, or null (the old player stays). Order: new word, recognition, sentence bank, listening, match, cloze, typing. Listening is added only when a bundled recording exists. Cloze and the sentence bank use an example or dialogue line that is already on the lesson. Distractors are other verified words, not invented agreement errors. The gaps are listed in `content/review/NATIVE_REVIEW.md`.

State machine: `answering` → `checking` → `feedbackShown` → `completed`. A wrong challenge is moved to the end. Complete is refused until every graded challenge has a correct latest answer. Accuracy is first-try correct / graded. Combo XP is +5 at 3, +10 at 5, +15 at 10, banked on the attempt and awarded only if the lesson passes.

A new-word card is not an answer. It shows the word, the gloss, and the root when one is known, then a neutral Next. It is not submitted, it does not open the correct/incorrect sheet, and it is left out of the first-try record, the combo, and the lesson accuracy. Match pairs keep their answer key on the device: tap either column first, a correct pair locks, a wrong pair flashes and clears, and the lesson submits once every pair is locked. The right-hand label follows the UI language. Past-tense citation forms stay in Alef. Bet teaches pa'al future (then pa'al present and short sentences if the future list is short). Gimel and Dalet teach futures of the other binyanim, and Dalet also teaches construct forms. The feedback sheet plays a one-second transform of the existing Biti mascot; Reduce Motion holds a still pose. The phone tab bar draws a glass drop that stretches between tabs on two springs. iOS 26 uses Liquid Glass for that drop; other platforms use the sand and indigo tokens. Reduce Motion snaps.

Niqqud hides when that word's FSRS stability is at least 4. A long press shows it. The root line appears only when the published vocabulary has a root and at least two other verified words share it. Street / Ulpan appears only when one slang item has the same English and Russian gloss.

## Integration

`GET /lessons/:slug` adds `engine` and `challenges` (answers removed) when the flag is on and a script exists. `POST /lessons/:slug/start` with `{ "engine": "v2" }` marks the attempt. Submit and complete for ids starting with `v2:` use the script. Older attempts have no `engine` field and still complete against `exercises`.
