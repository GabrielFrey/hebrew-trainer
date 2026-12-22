# Native-speaker review list

Items from the product audit (Nov 2026) that need a native Israeli Hebrew speaker. Nothing in
the "Suggested, not applied" table has been changed in the content: each row is a proposal.
The "Applied" table lists corrections that were made because they are standard grammar,
spelling or translation fixes; please confirm them too.

The 1,963 items flagged `review: 1` in `apps/mobile/content/curriculum.json` (details in
`curriculum-review.json`) still need the usual pass. This file is the short list to do first.

## Applied (please confirm)

All are in `FIXES` in `scripts/build_curriculum.py`.

| Item | Was | Now | Why |
| --- | --- | --- | --- |
| `d:elementary-body-d0`, `d:basic-body-d0`, `d:elementary-abstract-d0` | כְּאֵב לִי הָרֹאשׁ / הַגַּב | כּוֹאֵב לִי הָרֹאשׁ / הַגַּב | "Hurts" is the verb כּוֹאֵב; כְּאֵב is the noun |
| `d:elementary-feelings-d0` reply 2 | שְׁתֵּי חַפּוֹת | שְׁתֵּי חַלּוֹת | Gloss is "two challahs"; plural of חַלָּה |
| `d:elementary-greetings-d0` line 1 | שָׁלוֹם, מָה שִׁמְךָ? | שָׁלוֹם, אֵיךְ קוֹרְאִים לְךָ? | Spoken register for asking a name |
| `w:ma`, `w:mi`, `w:eifo`, `w:matai`, `w:lama`, `w:eikh`, `w:kama`, `w:slikha` examples | ended with "." | end with "?" | They are questions |
| `s:slang-nora-veaom-90` | נוֹרָא וְאַיּוֹם; הַמֶּזֶג אֲוִיר … | נוֹרָא וְאָיֹם; מֶזֶג הָאֲוִיר … | Adjective אָיֹם; article on the second noun of a construct |
| `w:matai` transliteration | mata | matay | |
| `s:slang-perayer-113` transliteration | perayer | frayer | |
| `s:slang-tsik-tsak-109` transliteration | tsik tsak | chik chak | צ' is "ch" |
| `i:slang-rosh-gadol-134` gloss and usage | "сам себе начальник / overdoes it"; example "אַל תִּהְיֶה רֹאשׁ גָּדוֹל, עֲשֵׂה מַה שֶּׁבִּקְּשׁוּ" | "инициативный / proactive, takes ownership"; example hidden | The expression is praise; the old example used it in the opposite sense |
| `i:slang-khatsi-khinnam-137` example translation | "Этот курс / This course" | "Это кресло / This armchair" | כֻּרְסָה is an armchair |
| `i:slang-lishbor-shinnayim-240` gloss and example translation | "набить зубы / to get knocked about" | "очень тяжело (зубы сломаешь) / to be really tough" | Meaning, not a word-for-word rendering |
| `w:f2959-va-eilakh` | gloss "on" / "[с этого момента]" with a garbled example | dropped | ו-prefixed form with a placeholder gloss |
| All word, slang and idiom transliterations | doubled consonants (lisgor pinna, khatsi khinnam) | single consonants (lisgor pina), except "yalla" | Modern pronunciation has no gemination |
| Tanakh verses (21 of 31) | unpointed text glued words joined by maqaf (ויהיאור) | a space instead (ויהי אור) | Reading form when niqqud is off |
| `v:tanakh-19-137-5` | U+034F combining grapheme joiner inside יְמִינִי | removed | Invisible character |

## Suggested, not applied

| Item | Now | Proposal | Note |
| --- | --- | --- | --- |
| `i:slang-rosh-gadol-134` example | (hidden) | הִיא רֹאשׁ גָּדוֹל, תָּמִיד לוֹקַחַת אַחְרָיוּת. | "She takes initiative, always takes responsibility" |
| `s:slang-kimat-veshakhakhti-83` | כִּמְעַט וְשָׁכַחְתִּי | כִּמְעַט שָׁכַחְתִּי | Form with ו is more formal; which should a learner see first? |
| `s:slang-kakh-et-ze-bekallut-98` | קַח אֶת זֶה בְּקַלּוּת | בְּקַטָּנָה / קַח אֶת זֶה בְּקַטָּנָה | Sounds like a calque of "take it easy" |
| `d:intermediate-numbers-d0` reply 1 | אֲנִי אַעֲבִיר לְךָ בַּבַּנְק | אֲנִי אַעֲבִיר לְךָ בְּבִּיט | Bills are usually split with Bit or PayBox |
| `w:f4040-totakhim` | תּוֹתָחִים "cannons" | add the slang sense: אַתָּה תּוֹתָח! "you're a pro" | New slang entry |
| Slang stage, basic words | `s:slang-bevakasha-274`, `s:slang-selikha-275`, `s:slang-ma-shelomkha-276`, `s:slang-beseder-334`, `s:slang-maher-332`, `s:slang-leat-333`, `s:slang-efo-ata-330`, `s:slang-efo-at-331`, `s:slang-ani-po-329`, `s:slang-madhim-335`, `s:slang-kelomar-88` | move to a core stage | Not slang; core A1 vocabulary |
| Dialogues, gender of speakers | speakers "a" and "b" only; `אַתָּה` in 45 lines, `אַתְּ` in 13 | give each speaker a name and gender; add feminine versions of second-person lines | e.g. `d:elementary-core-d0`: "אַתָּה רוֹצֶה קָפֶה?" then "…וְלָךְ?" |
| Shva in transliteration | selikha, zeman (headwords) vs slikha, zman (examples) | one spelling by pronunciation | 422 example transliterations are marked uncertain by `scripts/fill_translit.mjs --report` |
| Placement test, Hebrew interface | prompts such as "כתבו שלום", "כתבו «הספר»" contain the answer | rewrite or hide the Hebrew prompt | Only shown when the device language is Hebrew |
| Dialogue distractor replies | random lines from other dialogues ("Какая машина твоя?" → "אֲנִי רוֹצֶה מָרָק") | plausible wrong replies (wrong gender or register) | Needs new Hebrew |

## New interface strings in Hebrew

Keys added or changed in this round (`packages/i18n/src/he.ts`). They are short labels built from
words already used in the app, but a native speaker should read them. Questions to check in particular:
count phrasing (`onboarding.goalLessons` was rewritten as "שיעורים ביום: {n}" so it also reads well for 1), plural
address (בואו, התחילו) as the app's register, and the Plus/paywall strings (flag off in 1.0).

| Key | Hebrew |
| --- | --- |
| `onboarding.getStarted` | בואו נתחיל |
| `onboarding.back` | חזרה |
| `onboarding.courseQuestion` | באיזו שפה להציג את התרגומים? |
| `onboarding.goalQuestion` | כמה תרצו ללמוד בכל יום? |
| `onboarding.goal1` | רגוע |
| `onboarding.goal2` | קבוע |
| `onboarding.goal3` | אינטנסיבי |
| `onboarding.goalLessons` | שיעורים ביום: {n} · בערך {min} דק׳ |
| `onboarding.nameOptional` | לא חובה — השם נשמר רק במכשיר הזה. |
| `onboarding.whereStart` | מאיפה להתחיל? |
| `onboarding.whereStartNote` | מתחילים מאפס? התחילו מהאותיות. כבר קוראים קצת? מבחן קצר ימצא את השלב שלכם. |
| `lesson.niqqudOn` | מופעל |
| `lesson.streakUp` | רצף של {n} ימים! |
| `lesson.streakFroze` | פספסתם יום, וההקפאה השבועית שמרה על הרצף. |
| `lesson.newCards` | נוספו {n} מילים חדשות לחזרה. |
| `lesson.goalMet` | היעד היומי הושג! |
| `lesson.reviewQuestion` | חזרה |
| `lesson.whatMeans` | מה זה אומר? |
| `lesson.close` | סגירת השיעור |
| `lesson.readingAids` | עזרי קריאה: ניקוד ותעתיק |
| `lesson.newMaterial` | חדש בשיעור הזה |
| `lesson.startPractice` | להתחיל לתרגל |
| `lesson.nextWord` | הבא |
| `lesson.skipIntro` | לדלג לתרגול |
| `lesson.continue` | להמשיך |
| `lesson.complete` | השיעור הושלם! |
| `lesson.keepPractising` | ממשיכים לתרגל |
| `lesson.keepPractisingNote` | השיעור הבא פתוח, והמילים שטעיתם בהן מחכות בתרגול. |
| `lesson.retryLesson` | לנסות שוב את השיעור |
| `path.hintTestOut` | שלושה שיעורים ברצף ב־95% ומעלה. מוכנים לדלג קדימה עם מבחן השלב? |
| `path.hintSlowDown` | השיעורים האחרונים היו קשים. חזרה קצרה תקל על הבאים. |
| `path.takeTest` | לגשת למבחן |
| `path.goReview` | לחזור עכשיו |
| `path.dailyGoal` | היום: {done} מתוך {goal} שיעורים |
| `progress.accuracy` | דיוק |
| `states.saveFailed` | לא הצלחנו לשמור את ההתקדמות במכשיר. פנו מקום; התשובות נשמרות בזיכרון עד שהאפליקציה נסגרת. |
| `states.noHearts` | נגמרו הלבבות. תרגלו כדי להרוויח לב, או חכו {time}. |
| `practice.reviewDue` | מילים לחזרה: {count} |
| `practice.reviewNote` | כל מילה משיעורים שסיימתם חוזרת לפי לוח זמנים שמותאם למידה שבה אתם זוכרים אותה. |
| `practice.startReview` | להתחיל חזרה |
| `practice.nextHeart` | הלב הבא בעוד {time}. |
| `practice.heartsFull` | כל הלבבות מלאים. |
| `practice.earnHeart` | לב חוזר כל 4 שעות, וכל תשובה נכונה בחזרה מחזירה לב מיד. |
| `practice.minutes` | {m} דק׳ |
| `practice.hoursMinutes` | {h} שע׳ {m} דק׳ |
| `practice.patternsTitle` | הנקודות החלשות שלכם |
| `practice.pattern_final_forms` | אותיות סופיות (ך ם ן ף ץ) |
| `practice.pattern_lookalike` | אותיות דומות במראה (ב/כ, ד/ר, ה/ח) |
| `practice.pattern_soundalike` | אותיות שנשמעות אותו דבר (א/ע, ח/כ, ט/ת, ק/כ) |
| `practice.pattern_missing_letter` | אות חסרה או מיותרת |
| `practice.pattern_word_order` | סדר המילים |
| `practice.pattern_meaning` | משמעות המילים |
| `practice.drill` | לתרגל |
| `practice.noWeak` | אין שיעורים חלשים — כל הכבוד. |
| `review.writeWord` | כתבו בעברית: |
| `review.again` | כאן טעיתם בפעם הקודמת: |
| `review.progress` | {n} מתוך {total} |
| `review.allCaughtUp` | אין כרגע מה לחזור עליו. מילים שלמדתם יחזרו לכאן רגע לפני שתשכחו אותן. |
| `review.sessionDone` | החזרה הסתיימה: {right} מתוך {total} נכון. |
| `review.backToPath` | חזרה למסלול |
| `review.focusTitle` | תרגול ממוקד |
| `profile.backupTitle` | גיבוי התקדמות |
| `profile.backupNote` | אין חשבון, לכן ההתקדמות נשמרת רק במכשיר הזה. ייצאו גיבוי לפני החלפת טלפון או התנתקות. |
| `profile.backupExport` | ייצוא התקדמות |
| `profile.backupRestore` | שחזור מגיבוי |
| `profile.backupPaste` | הדביקו כאן את טקסט הגיבוי |
| `profile.backupApply` | שחזור |
| `profile.backupRestored` | ההתקדמות שוחזרה. |
| `profile.backupFailed` | זה לא גיבוי של ביתי, או שלא הצלחנו לשמור אותו. |
| `profile.statStreak` | ימים ברצף |
| `profile.statLessons` | שיעורים שהושלמו |
| `profile.statWords` | מילים בחזרה |
| `profile.goalN` | {n} ביום |
| `reminders.title` | הגיע הזמן לעברית |
| `reminders.body` | ביטי מחכה: שיעור קצר אחד ישמור על הרצף. |
| `reminders.setting` | תזכורת יומית |
| `reminders.off` | כבוי |
| `reminders.ask` | שלושה שיעורים הושלמו. להפעיל תזכורת יומית ב־19:00? |
| `reminders.enable` | להפעיל תזכורת |
| `brand.name` | Biti |
| `onboarding.title` | ברוכים הבאים ל־Biti |
| `privacy.intro` | Biti עובדת במצב לא מקוון. אין חשבונות, פרסומות או מעקב. |
| iOS `NSMicrophoneUsageDescription` | Biti משמיעה הקלטות. המיקרופון אינו בשימוש. |
| `audio.play` | השמעת הקלטה |
| `plus.title` | Biti Plus |
| `plus.subtitle` | להמשיך מעבר לרמה A2: עוד שלבים ועוד פרקים. |
| `plus.benefitStages` | אוצר מילים II ו־III (B1–B2) |
| `plus.benefitSections` | הפרקים ניבים ועברית ספרותית |
| `plus.benefitOffline` | הכול עובד בלי אינטרנט, בלי פרסומות |
| `plus.benefitFree` | האלף־בית, A1–A2, עברית של הרחוב, פעלים וחזרות נשארים בחינם |
| `plus.monthly` | חודשי |
| `plus.yearly` | שנתי |
| `plus.priceFromStore` | המחיר יוצג ב־App Store |
| `plus.restore` | שחזור רכישות |
| `plus.notNow` | לא עכשיו |
| `plus.active` | Biti Plus פעיל. תודה! |
| `plus.storeUnavailable` | רכישות עדיין לא זמינות בגרסה הזו. |
| `plus.failed` | הרכישה לא הושלמה. לא בוצע חיוב. |
| `plus.nothingToRestore` | אין רכישות לשחזור. |
| `plus.terms` | המינוי מתחדש אוטומטית עד לביטול בהגדרות החשבון ב־App Store. |
| `plus.badge` | Plus |
| `plus.lockedLesson` | השלב הזה הוא חלק מ־Biti Plus. שיעורים שסיימת נשארים פתוחים. |
| `plus.see` | מה יש ב־Biti Plus |

## Found while building the website (not changed)

| Item | Now | Note |
| --- | --- | --- |
| `verbs.json` future, plain spelling | `nikhnas`: `future_3ms` ייכנס but `future.3ms` יכנס, `2ms` תכנס | Plain (unpointed) future forms of nif'al verbs mix full and defective spelling; pick full spelling (ייכנס, תיכנס) throughout |
| `verbs.json` pu'al of שבר | infinitive "—", no id | Hidden on the website; check whether the paradigm should be kept |

## Needed for longer lessons (not written)

The lesson engine builds 10–14 challenges from Hebrew that is already in the course. It does not add sentences. These gaps are why some challenge types are missing or repeated:

| Gap | Why it is empty | What a native speaker would add |
| --- | --- | --- |
| Grammatical distractors | Word banks may add other real words from the same lesson. They do not add a wrong gender or number (no invented form such as a feminine verb the corpus does not contain). | Two or three wrong-agreement tokens per sentence that should be drilled, each marked as a distractor. |
| Listening | No human recording is bundled (`BUNDLED_AUDIO` is empty). The listening challenge is skipped. Tatoeba audio is not copied unless that recording's own licence allows commercial use. | Short recordings of the existing lesson lines, with a licence that allows the App Store. |
| Slang equivalents | A street form is shown only when one verified slang item has the same English and Russian gloss as the ulpan word. There is no `slang_equivalent` field. | Explicit pairs: ulpan word → slang word, plus a one-line register note. |
| Cloze dialogues | A gap is cut only from a sentence or dialogue line that already exists. Gender (זכר/נקבה) is shown only when that word's `gender` is `m` or `f` (10 published rows). | Two- and three-line dialogues with the blank marked, and gender on the missing word. |
| Vocalization check | Dicta and MILA are not called. Their terms do not clearly allow storing automated niqqud in a commercial app. | A native pass on any future import's `hebrew_nikud` before it can leave `review_status: pending`. |


## "No XP" completion state (Liquid Glass pass)

New UI strings `lessonComplete.noXp` / `lessonComplete.noXpCaption` shown when a finished lesson awards 0 XP. Ukrainian («Без XP», «цього разу») and Russian were specified by the owner; the others are plain translations.

| Locale | Strings | Why it needs a native look |
| --- | --- | --- |
| he | `ללא XP` / `הפעם` | Written without a native speaker; check wording and the mixed Hebrew/Latin "XP" in RTL. |
| es, fr | `Sin XP` / `esta vez`; `Sans XP` / `cette fois` | Short phrases; confirm tone. |


## Name filter, reports and terms (App Store readiness)

Written without a native speaker. The full texts are in `content/l10n/ui/social.<lang>.json`, keys `report.*`, `terms.*` and `profile.offensive`.

| Locale | What | Why it needs a native look |
| --- | --- | --- |
| he | Words in `apps/mobile/lib/name-filter.ts` (Hebrew part) | Check that each is really offensive, that no ordinary name or word is caught, and what is missing. כוס ("cup") alone is deliberately not listed. |
| he | `report.*`, `terms.*`, `profile.offensive` | Wording, gender-neutral address and "XP" inside RTL text. |
| uk, es, fr | `report.*`, `terms.*`, `profile.offensive` | Plain translations of the terms; confirm tone. |

## Cloud copy deletion and Apple sign-in (App Store readiness, block 2)

Written without a native speaker. Texts in `content/l10n/ui/social.<lang>.json`, keys `cloudDelete.*` and `delete.appleNeeded`; one sentence added to `privacy.delete` in `packages/i18n/src/<lang>.ts`.

| Locale | What | Why it needs a native look |
| --- | --- | --- |
| he | `cloudDelete.*`, `delete.appleNeeded`, `privacy.delete` | Wording, gender-neutral address (plural imperatives), "Biti" and "Apple" inside RTL text. |
| uk, es, fr | same keys | Plain translations; confirm tone. |

## Support link and store texts (App Store readiness, block 3)

| Locale | What | Why it needs a native look |
| --- | --- | --- |
| he | `support.write` in `social.he.json`, `privacy.contact` in `packages/i18n/src/he.ts` | Wording and plural address. |
| ru, uk, es, fr | `store/<lang>/app-store.txt`, `play-store.txt`: the account and online-copy sentences | Rewritten without a native speaker; confirm tone. |

## League limit message (App Store readiness, block 4)

| Locale | What | Why it needs a native look |
| --- | --- | --- |
| he | `friends.slowDown` in `social.he.json` | Wording and plural address. |
| uk, es, fr | same key | Plain translations; confirm tone. |

## Lesson content (App Store readiness, block 5)

| Locale | What | Why it needs a native look |
| --- | --- | --- |
| he | Lesson titles and goals: phrases in `content/l10n/he-titles.json` (status `machine`), applied by `scripts/fill_he_titles.py` to 498 curriculum titles and 19 Bet/Gimel lessons in `published.json` | Written by local Ollama models; for each phrase the reading most models agreed on was kept. Check terms: «מילים בסיסיות», «ניבים», «סלנג», «שער הבית», «משפטי בית», «דיאלוגים בגימל». |
| he | `content/review/translit-review.md`: 628 words in sourced lessons with no transliteration | The vowel-point rules could not decide a sheva (read «e» or silent); the field stays empty until checked. |
| he | `content/review/pointing-gender-review.md`: 166 words without vowel points, 678 topic nouns without gender | Not guessed: pointing, reading and gender need a speaker. |
| he | `convo-emergency`, card «I am lost»: base form changed from אבדתי to הלכתי לאיבוד to match the phrase shown | Confirm; אבדתי is still accepted as an answer in the exercise. |
| uk, es, fr | `verbs.json`: verb glosses now marked `l10n_status: machine` (were `missing` although present) | Machine translations; confirm. |
| he, en, ru, uk | `sourced-lessons.json`: the owner's corrected list applied (transliteration of 2363 words, vowel points of 6, en/ru/uk glosses) | Done by the project owner; spot-check the new future-tense glosses. |
| he | `src-elementary-100` הוֹדֵק «to fasten»: the corrected list proposed מְהַדֵּק (a different word), not applied | Decide which word the lesson should teach. |
| he, en, ru, uk | `src-upper-227` יִמְהַל «to circumcise»: the root מהל means «dilute, mix»; circumcise is מול. Not changed | Fix the gloss or the word. |

## Verb tables from the owner's file (scripts/import_verbs_tsv.mjs)

Not imported, the file itself marks them for a native speaker (36 verbs):

- [ ] `paal-ykl` יָכֹל — мочь (פ״י, неправильный; инфинитив также לוּכַל, обычно להיות מסוגל; повелительного нет)
- [ ] `paal-khpr` חָפַר — копать / нудить разговорами (сленг) (גרונית בתחילה (ח); сленг: לחפור — доставать разговорами/расспросами)
- [ ] `paal-dpk` דָּפַק — стучать / подставить (сленг) (שלמים; сленг: לדפוק מישהו — подставить, испортить)
- [ ] `paal-kra-2` קָרַע — рвать / смешить до слёз (сленг) (גרונית בסוף (ע); сленг: קורע — очень смешно)
- [ ] `paal-nshkh` נָשַׁךְ — кусать (פ״נ)
- [ ] `paal-rab` רָעֵב — быть голодным; голодать (גרונית באמצע (ע), סטטיבי)
- [ ] `paal-shna` שָׂנָא — ненавидеть (ל״א, שׂ שמאלית)
- [ ] `paal-zrm` זָרַם — течь; идти по течению, быть лёгким на подъём (разг.) (שלמים; сленг: זורם — «как пойдёт, я за»)
- [ ] `paal-aktz` עָקַץ — жалить; разводить на деньги, обманывать (сленг) (גרונית בתחילה (ע); сленг: עקצו אותי — меня развели)
- [ ] `paal-khrd` חָרַד — тревожиться (за кого-либо); трепетать (גרונית בתחילה (ח), סטטיבי; управление: לחרד ל־)
- [ ] `paal-khvh` חָוָה — переживать, испытывать (на собственном опыте) (ל״ה, גרונית בתחילה (ח); не путать с לחוות (פיעל) — выражать мнение)
- [ ] `paal-kbd` כָּבֵד — быть тяжёлым (שלמים, סטטיבי; не путать с לכבד (פיעל) — уважать)
- [ ] `paal-nkm` נָקַם — мстить (кому-либо) (פ״נ; управление: לנקום ב־)
- [ ] `paal-ntsh` נָטַשׁ — бросать, покидать (פ״נ)
- [ ] `paal-mas` מָאַס — быть сытым по горло (чем-либо), пресытиться (גרונית באמצע (א); управление: למאוס ב־)
- [ ] `paal-shgh` שָׁגָה — ошибаться, заблуждаться (книжн.) (ל״ה; в речи чаще לטעות)
- [ ] `nifal-dalak` נִדְלַק — загораться; включаться (о свете) (שלמים; пассивное/результативное; повелительное неупотребительно)
- [ ] `nifal-natsal` נִצַּל — спасаться, выживать (פ״נ (ассимиляция); управление: מ־)
- [ ] `nifal-parad` נִפְרַד — расставаться; разделяться (שלמים; управление: מ־)
- [ ] `nifal-arakh` נֶעֱרַךְ — проводиться; готовиться (к чему-либо) (פ״ע; повелительное неупотребительно)
- [ ] `nifal-azar` נֶעֱזַר — пользоваться помощью (чего-либо), обращаться за помощью (פ״ע; управление: ב־)
- [ ] `nifal-hasaf` נֶחְשַׂף — быть раскрытым; подвергаться воздействию (чего-либо) (פ״ח, שׂ; управление: ל־; повелительное неупотребительно)
- [ ] `nifal-dafak` נִדְפַּק — влипать, попадать в неприятности (сленг) (שלמים; сленговое значение; повелительное неупотребительно)
- [ ] `nifal-kava` נִקְבַּע — быть установленным, назначаться (ל״ע; пассивное; повелительное неупотребительно)
- [ ] `piel-prgn` פִּרְגֵּן — искренне радоваться за кого-то, поддерживать (разг.) (четырёхбуквенный; сленг; управление: לְ־ (кому); точного эквивалента нет)
- [ ] `piel-khrpn` חִרְפֵּן — сводить с ума, доставать (разг.) (четырёхбуквенный; сленг; чаще הִתְפַּעֵל לְהִתְחַרְפֵן «сходить с ума»; управление: את)
- [ ] `hifil-rah` הֶרְאָה — показывать ("ל""ה, ע""א; ל־ את; вариант прош. הִרְאָה")
- [ ] `hifil-rvh` הִרְוִיחַ — зарабатывать; выигрывать ("ע""ו (רווח), ל""ח; את; רווח — прибыль")
- [ ] `hufal-avr` הֻעֲבַר — быть переданным, переведённым ("пассив hифиля, инфинитива нет; פ""ע гортанный; вариант огласовки הָעֳבַר; актив: להעביר")
- [ ] `hitpael-kalah` הִתְקַלֵּחַ — принимать душ (ל״ח; возвратное; чаще מקלחת)
- [ ] `hitpael-galah` הִתְגַּלֵּחַ — бриться (ל״ח; возвратное; чаще גילוח)
- [ ] `hitpael-haba` הִתְחַבֵּא — прятаться (פ״ח, ל״א; возвратное)
- [ ] `hitpael-ragal` הִתְרַגֵּל — привыкать к (פ״ר; управление: ל־)
- [ ] `hitpael-shaga` הִשְׁתַּגֵּעַ — сходить с ума; обожать, сходить с ума по (разг.) (מטתזה ש/ת, ל״ע; управление: על)
- [ ] `hitpael-baas` הִתְבָּאֵס — расстраиваться, обламываться (сленг) (ע״א; сленг, от באסה; имя действия — באסה)
- [ ] `hitpael-panak` הִתְפַּנֵּק — баловать себя, нежиться (разг.) (שלמים; возвратное, разговорное)

Forms where the base and the file disagree and no spelling rule decides (15; the base is unchanged, format: base | file):

- [ ] lakakh future/3pl: יִקְחוּ | יִקְּחוּ
- [ ] kara present/fs: קוֹרְאָה | קוֹרֵאת
- [ ] gadal present/ms: גּוֹדֵל | גָּדֵל
- [ ] gadal present/fs: גּוֹדֶלֶת | גְּדֵלָה
- [ ] gadal present/mp: גּוֹדְלִים | גְּדֵלִים
- [ ] gadal present/fp: גּוֹדְלוֹת | גְּדֵלוֹת
- [ ] rakhav future/1sg: אֶרְכֹּב | אֶרְכַּב
- [ ] rakhav future/2ms: תִּרְכֹּב | תִּרְכַּב
- [ ] rakhav future/3ms: יִרְכֹּב | יִרְכַּב
- [ ] rakhav future/1pl: נִרְכֹּב | נִרְכַּב
- [ ] bakhar future/1sg: אֶבְחֹר | אֶבְחַר
- [ ] bakhar future/2ms: תִּבְחֹר | תִּבְחַר
- [ ] bakhar future/3ms: יִבְחֹר | יִבְחַר
- [ ] bakhar future/1pl: נִבְחֹר | נִבְחַר
- [ ] barakh present/fs: בּוֹרֶחֶת | בּוֹרַחַת
