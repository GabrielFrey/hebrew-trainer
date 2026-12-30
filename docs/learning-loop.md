# Learning loop (offline, on-device)

All rules below run on the device in `apps/mobile/lib/progress-core.ts`, `lib/fsrs.ts` and `lib/local-api.ts`; nothing is sent anywhere.

## Streak
- A finished lesson (passed or not) or a review answer counts as practice for the calendar day.
- Practice on the next day adds 1; several lessons on one day count once.
- **Streak freeze:** if exactly one day is missed, the streak survives automatically, once per ISO week.
- After a longer gap the streak shows 0 and the next practice starts it again at 1.

## Hearts (decision: regenerate)
- 5 hearts. A wrong answer in a lesson costs one heart (review questions never cost hearts).
- **One heart comes back every 4 hours** (`HEART_REGEN_MS`), up to 5.
- **Each correct review answer in Practice gives one heart back immediately.**
- Hearts never block learning in 1.0. With the `heartsGate` flag on, starting a *new* lesson at 0 hearts asks the learner to practise or wait; replays, stage tests and Practice stay open.

## Daily goal
- Chosen in onboarding as 1, 2 or 3 lessons a day (`daily_goal_lessons`, default 1); shown on the path with the streak.

## Spaced repetition (FSRS-4.5)
- Every word, slang word and idiom of a finished lesson becomes a review card (due the next day). Missed typing answers also become cards (due today).
- Scheduling uses FSRS-4.5 with the published default parameters and 90% target retention. Ratings: wrong = again, "almost" = hard, right = good, right in under 4 seconds = easy.
- Cards created before this change keep working; their first review starts FSRS state.
- With the `lessonReviews` flag (on), up to two due words are mixed into each lesson as optional extra questions; they update the card but never affect the lesson score or hearts.
- The review card shows the meaning and asks for the Hebrew; the Hebrew (with niqqud and transliteration per settings) appears only after checking.

## Personalisation
- Typed mistakes are classified on-device: final letters (ך ם ן ף ץ), look-alike letters (ב/כ, ד/ר, ה/ח/ת, ו/ז/ן, ס/ם), sound-alike letters (א/ע, ח/כ, ט/ת, ק/כ, ס/ש), a missing or extra letter; choice and order mistakes count as meaning / word order.
- Practice lists patterns seen at least twice and offers a focused drill built from the learner's own cards.
- **Adaptive hints** (`adaptive` flag, on): after three lessons in a row at ≥95% the path offers the stage test to skip ahead; when two of the last three are below 60% it suggests a review first.
- **Motivation routing:** learners who chose "moving to Israel" get the spoken-slang section right after the Beginner stage instead of after Intermediate.

## Exercise quality
- Recognition questions (pick the Hebrew word) no longer show transliteration under the options until the answer is checked.
- Distractors: Hebrew options are picked among look-alike words; meaning options prefer the same part of speech.
- Build-the-sentence tiles carry no punctuation.

## Deliberately unchanged
- A lesson opens the next one from 60% right on the first try; stage tests and exams need 80%. A lesson below 100% is listed under "Weak lessons" in Practice and the adaptive hint suggests review.
