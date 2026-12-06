# Placement test audit (analysis only)

No fixes are applied here. The test is 18 typed items in `apps/mobile/content/published.json` (`placement.items`, `passRatio` 0.75, `maxLevel` `"intermediate"`). Grading is `gradePlacement` in `packages/grading/src/index.ts`. The screen is `apps/mobile/app/placement.tsx`. Applying a result is `applyPlacement` in `apps/mobile/lib/path-core.ts`.

Stages and counts: starter 4 (p1, p4, p5, p6), beginner 4 (p2, p3, p7, p8), elementary 5 (p9–p13), intermediate 5 (p14–p18). Order is starter → beginner → elementary → intermediate. The first stage under the bar stops the walk. The learner is placed on the next stage, never past `intermediate` (index 3). Upper, slang, and later stages are not placement targets.

## How the 75% bar actually behaves

```206:206:packages/grading/src/index.ts
    if (ok + 1e-9 < Math.ceil(ids.length * ratio - 1e-9)) break;
```

`Math.ceil` raises the bar on the 5-item stages.

| Stage | Items | Correct needed | Share |
| --- | --- | --- | --- |
| starter | 4 | 3 | 75% |
| beginner | 4 | 3 | 75% |
| elementary | 5 | 4 | 80% |
| intermediate | 5 | 4 | 80% |

A learner can clear Aleph at the advertised 75% and then need 80% on Bet and Gimel. The copy says 75% for the whole test.

Edges:

- All wrong, or every answer blank: no stage passes, level is `starter` (`order[0]`). Blank is wrong because `answers[id] || ""` is graded and does not match.
- All right: all four stages pass, level is `intermediate`. There is no way to place into Vocabulary I or above. That matches `maxLevel`.
- Guessing: these are typed answers, not four-option items, so a blind guess is unlikely to pass a stage. Three lucky starter words still place the learner on beginner and mark every starter lesson complete at accuracy 1.
- A failed higher stage does not pull the learner back. Passing starter and failing beginner lands on beginner even if elementary items were answered. The walk stops at the first failure (`break`), and later correct items do not count.

## Bugs

1. Hebrew prompts contain the accepted answer for p1–p7. `loc()` uses the Hebrew string whenever the UI language is Hebrew (`apps/mobile/lib/i18n.ts` line 15: `record[lang] || record.en || record.ru || record.he`). The screen prints that string (`apps/mobile/app/placement.tsx` line 108).

| Id | `prompt.he` | Accepted | Leak |
| --- | --- | --- | --- |
| p1 | כתבו שלום | שלום | the answer is inside the prompt |
| p2 | כתבו «הספר» | הספר | same |
| p3 | כתבו «כותב» | כותב | same |
| p4 | הקלידו כן | כן | same |
| p5 | הקלידו תודה | תודה | same |
| p6 | הקלידו אבא | אבא | same |
| p7 | הקלידו היא | היא | same |

p8's Hebrew prompt is `הקלידו: room` (mixed, and the English gloss is odd, but the accepted forms חדר / חֶדֶר are not in the string). p9–p18 have an empty `he`, so Hebrew UI falls through to English and does not leak. English, Russian, Ukrainian, Spanish, and French prompts for p1–p7 do not contain the Hebrew answer.

Fix, when someone implements it: stop putting the target word in `prompt.he`. Use the same instruction as `en` ("Type hello") and let the keyboard be the only place the learner produces שלום. Do not add a new Hebrew sentence that includes the answer.

2. Skip does not record a level. The skip control replaces the route with `/learn` (`apps/mobile/app/placement.tsx` lines 137–142) and never calls `POST /placement`. The account stays on the default stage, which is starter. That is a silent placement, not a recorded "I am a beginner" choice.

3. `applyPlacement` does not seed FSRS. It sets `done[slug] = 1` for every lesson and gate of each earlier main stage, pushes the stage badge, and sets `user.level` (`apps/mobile/lib/path-core.ts` lines 136–151). `session.srs` is untouched. A learner placed on Gimel has Aleph and Bet marked perfect and has no review cards for those words, so they will not return. Sections (slang and the other side tracks) are correctly left alone.

4. Placement does not check Latin transliteration unless the client sends `answer_mode: "latin"` and the server has `translits` for that item. The screen does send `answer_mode` (`placement.tsx` line 54). Items whose accepted list is only Hebrew still fail a Latin answer when no transliteration list is attached. Worth a check on p9–p18, which store pointed and unpointed Hebrew but the audit did not find a transliteration map on the placement object.

5. p2 is level `beginner` in both the item and `placement.levels`, while p1 and p4–p6 are starter. The item order on screen is p1…p18, not stage order. That is fine for grading (grading groups by the map) and confusing on the screen: a starter learner is asked for הספר and כותב before כן and תודה.

## What is solid

- Consecutive stages: skipping a lower stage blocks a higher one. The existing test `skipping a lower stage blocks higher placement` covers that.
- Cap at intermediate is enforced.
- Threshold compare uses `PASS` 0.8 when writing `done` later; placement itself writes 1.0, so a placed-out lesson stays complete even if the pass bar is 0.8.
- Skip and the leaks are the defects to fix first. Seeding SRS for skipped vocabulary is the product gap, not a grading crash.
