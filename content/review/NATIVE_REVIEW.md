# Native-speaker review list

Items from the product audit (Nov 2026) that need a native Israeli Hebrew speaker. Nothing in
the "Suggested, not applied" table has been changed in the content: each row is a proposal.
The "Applied" table lists corrections that were made because they are standard grammar,
spelling or translation fixes; please confirm them too.

The 1,964 items flagged `review: 1` in `apps/mobile/content/curriculum.json` (details in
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

Keys added in this round live in `packages/i18n/src/he.ts`; they are listed in the pull
request descriptions. They are short labels built from words already used in the app, but a
native speaker should read them.
