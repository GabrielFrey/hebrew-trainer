# Where native Israeli Hebrew can come from

Research notes for the owner. Nobody was contacted and nothing was purchased. Prices below are public listing ranges seen on 28 November 2026, not quotes. The app still has **0** bundled recordings (`apps/mobile/content/audio/index.json` and `lib/audio-bundle.ts`).

The curriculum has 2,060 items: 1,511 words, 347 slang, 124 dialogues, 47 idioms, 31 verses. A first audio pass is the 1,905 word, slang and idiom headwords. Dialogues and verses come after that. The linguistic pass is the short list in `content/review/NATIVE_REVIEW.md` plus the 1,963 curriculum rows flagged `review: 1`.

## Top 3

1. **One Israeli linguist, then a small recording session with the same person.** An ulpan teacher or a Hebrew-linguistics student can do the review (niqqud, transliteration, gender אַתָּה / אַתְּ, the UI strings) and then record a pilot of the first stage. One person keeps the wording and the voice consistent. Ask for a written release that lets the app ship the files. Public gig floors start around $20–40 for a short voice job and $5–25 for a small proofread; a real pass over this curriculum is a custom job. A careful review of the short list is a few hours. A full pass over 2,060 items, at a pace of roughly 50–100 items an hour, is on the order of 20–40 hours. A pilot of about 200 headwords is a few hours of recording. Budget about **$400–1,200** for the review plus a pilot, and get a written estimate before starting.

2. **Record a native-speaker acquaintance yourself, after the text is signed off.** Write a script of the headwords with niqqud, record in a quiet room, and keep a one-page release (name, date, permission to include the recordings in the app). Cash cost can be a thank-you rather than a studio invoice. The licence is then yours to define, which matters because the player accepts only files you bundle. Quality depends on the room and the reader. This is the cheapest way to fill the empty audio index, and it should follow option 1 so the text is already checked.

3. **A professional Israeli voice on Fiverr or Upwork, after the text is frozen.** Use this when the pilot is not clean enough. Public Fiverr pages on 28 November 2026 show short Hebrew jobs from about $10 per 100 words, and project floors of $20, $40 and $109. Some add $10–$20 for a commercial-use licence. One vetted narrator lists $232.10 an hour. Reading 1,905 isolated headwords is not one of those short jobs. At roughly 200 clean clips an hour it is about 10 hours of reading, before editing. A student or ulpan rate might land around **$300–800**; a professional rate can land around **$1,500–4,000** plus editing. Those hour counts are estimates, not quotes. Ask for a work-for-hire so the files can ship inside the app without a share-alike duty.

## Sources that do not fit this app

- **Forvo.** The site used Creative Commons BY-NC-SA until 2019, and that non-commercial term already rules out a paid app. The current terms are Forvo's own and restrict copying and redistribution. The API is a paid service. Do not bundle Forvo files.
- **Mozilla Common Voice, Hebrew.** Corpus 27.0 (17 September 2026) is CC0: about 5,654 clips, 7.21 hours recorded, 5.34 hours validated, 60 speakers. CC0 allows commercial use, and Mozilla forbids trying to identify speakers. The same terms ask that the dataset not be re-hosted, the clips are read sentences rather than these headwords, and most accents are unlabeled. It is not a source of the course recordings.
- **Lingua Libre on Wikimedia Commons.** The Hebrew category holds 3,616 files. Many of the first pages are software terms, though some everyday words are there too. The project lists CC BY 4.0, and a file page can instead say CC0 or CC BY-SA. BY-SA would require the audio pack to stay under the same terms. Useful as a spot check of a single word, not as the voice of the course.

## What to ask a speaker for

- Israeli Modern Hebrew, not a dubbed reading of the English gloss.
- The pointed form and the plain form, one file per headword, named by the curriculum id.
- A signed release that allows shipping the file in the iOS and Android apps.
- The sha256 of each file, written into the audio index and `BUNDLED_AUDIO`. The app plays nothing that fails that check, and it does not synthesise speech.
