# Biti Ivrit — handoff for Codex (v2, 2026-11-28 17:00 Asia/Jerusalem)

## Repo and branches
- GitHub: https://github.com/GabrielFrey/hebrew-trainer
- `main` = a DIFFERENT app ("Иврит с нуля"). NEVER modify `main`.
- Biti Ivrit = branch `biti-ivrit` (head `bd53063`).
- Open stacked PRs, all CI green, merge strictly in this order into `biti-ivrit` (retarget each to `biti-ivrit` after the previous merges):
  1. #2 `cursor/biti-release-prep`: version 1.0.0, Beta badge uk/es/fr, store texts, docs/ privacy + support (GitHub Pages from `biti-ivrit` /docs).
  2. #3 `cursor/biti-translit`: transliteration everywhere, answer mode Hebrew/Latin.
  3. #4 `cursor/biti-content-fixes`: Hebrew fixes, stages renamed Vocabulary I/II/III, verse maqaf fixes.
  4. #5 `cursor/biti-storage-sqlite`: SecureStore -> SQLite, migration, write-error banner, backup/restore.
  5. #6 `cursor/biti-retention-srs`: streak + weekly freeze, hearts regen, FSRS-4.5 for every learned word, error-pattern drills, niqqud toggle in dialogues/verses.
  6. #7 `cursor/biti-design-nav-lesson`: bottom tabs, iPad side nav + two panes, teach-then-test lesson, step onboarding, translit hidden under recognition choices until answer revealed.
  7. #8 `cursor/biti-strategic-flags`: recordedAudio / paywall / tutor flags (off).
  8. #9 `cursor/biti-web-seo`: static dictionary/verbs/slang web pages, sitemap, hreflang, Next.js 16.4.6.
  9. #10 `cursor/biti-aso`: store subtitles/keywords/promo (5 locales), store/SCREENSHOTS.md + composer, content/review/NATIVE_REVIEW.md.
  10. #11 `cursor/biti-codex-handoff`: this handoff and `AGENTS.md`.
  11. #12 `cursor/biti-remaining-guards-ebd0`: tutor cache, hourly cap and daily token budget; sha256 gate for cached recordings; reminder policy; recognition-translit regression. Stacked on #11.
- Key docs on the head branch: docs/feature-flags.md, docs/learning-loop.md, docs/design-system.md, docs/audio.md, docs/monetization.md, content/review/NATIVE_REVIEW.md.

## Stack
- apps/mobile: Expo SDK 58 / RN, offline from bundled JSON (apps/mobile/content). `remoteEnabled()` false in store builds.
- apps/api: FastAPI, Python 3.12/3.13 (NOT 3.15).
- apps/web: Next.js 16.4.6, static generation.
- Tests: `npm run test:offline` (77), `pytest` (69) + ruff, `tsc`, lint, web build (422 pages), `scripts/fill_translit.mjs --check`. CI: api, web, e2e, license-metadata.

## What is LEFT for you (what I could not do)
### A. Needs a real device / native build
1. Verify SQLite on iOS: migration from SecureStore, write-failure banner, backup/restore. Add a device/E2E test (Detox or Maestro) for migration. The pure migration tests in `packages/grading/test/storage.test.ts` already cover the copy, the failed write, and backup.
2. Check iOS rendering: niqqud clipping/line-height at 56px prompts, mixed RTL/LTR (Hebrew + Latin + digits) in buttons, cards, feedback; Dynamic Type up to XXL; VoiceOver labels in Hebrew/English; dark mode screens. A source guard now requires the 56px prompt to keep `lineHeight: 84`; that is not a device check.
3. Cold-start time and memory with the bundled JSON (consider lazy-loading content per stage).
4. Done in code: `packages/grading/test/design.test.ts` fails if a recognition choice shows transliteration before the answer (`show={translit && revealed}`). Still look at it once on a phone.

### B. Native pieces deliberately left as adapter interfaces (flags OFF)
5. recordedAudio: native playback (expo-audio) and the offline file store are still not in the 1.0 binary. `sha256Matches` plus `AudioStore.digest` now refuse a cached clip whose hash is missing or wrong. The index is still empty. Use only REAL native-speaker recordings. No TTS (owner's standing rule).
6. reminders: `lib/reminders-core.ts` has the rules (permission only after 3 finished lessons, validated hour/minute, evening streak nudge). `expo-notifications` is still not a dependency, so the iOS build gets no push entitlement. Link it only when the owner asks for a build that includes reminders.
7. paywall: replace stub provider with a real IAP provider (StoreKit 2 via expo-iap or RevenueCat), restore purchases, entitlement caching offline. Do NOT create products or prices; the owner does App Store Connect himself.
8. Done on the server: `POST /tutor/item` caches one reply per item and mistake, returns 429 `tutor_rate_limited` after `BITI_LLM_REQUESTS_PER_HOUR` (default 30), and when `BITI_LLM_DAILY_TOKEN_BUDGET` (default 80 000) would be exceeded it skips the model and returns the static explanation with `limit: "budget"`. The cap is in-process, not shared across workers. Prompt tests cover the mistake text, injection, and redaction of a pasted key. The mobile flag and `BITI_TUTOR_ITEMS_ENABLED` stay off. Never put keys in the app or repo.

### C. Content and language
9. Native-speaker pass on content/review/NATIVE_REVIEW.md: ~100 new Hebrew UI strings, 422 uncertain shva transliterations, speaker gender (45 lines with אַתָּה, 13 with אַתְּ — add gender-aware variants or user gender setting), 11 non-slang items in the slang stage, nif'al future spelling (ייכנס vs יכנס), pu'al of שבר missing id/infinitive, placement prompts that reveal the answer, random dialogue distractors (replace with plausible ones). Apply only what a native speaker confirms. Never invent Hebrew.
10. uk/es/fr glosses are machine translations (Beta). Add a review pipeline and add these languages to the web SEO pages once glosses exist.

### D. Growth / ASO / web
11. Hebrew App Store listing is missing; prepare store/he/ (native review required).
12. Set `NEXT_PUBLIC_SITE_URL` for production; choose hosting for the web app (static export works); submit sitemap.
13. Real screenshots from the iOS simulator/device using store/SCREENSHOTS.md captions (current ones are from the web build).
14. Analytics is intentionally absent (privacy label "Data Not Collected"). If added later, it must be on-device or privacy-preserving and the privacy policy + labels must be updated.

## Rules (strict)
- Commit messages in English. New UI strings in ALL UI locales. Keep the Biti palette and mascot. No TTS. No invented Hebrew.
- Never push to `main` or `biti-ivrit` directly; open PRs; don't merge without the owner.
- No EAS builds/submits without the owner's explicit yes. No App Store Connect actions.
- Don't run scripts/generate-icons.mjs. Never commit secrets or tokens.
