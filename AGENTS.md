# Agent instructions — Biti

Start by reading `CODEX_HANDOFF.md`. It has the full context, remaining work and the stacked PR list.

## Repo and branches

- GitHub: https://github.com/GabrielFrey/hebrew-trainer
- `main` is a **different** app ("Иврит с нуля"). Never modify, push to, or open work against `main`.
- The Biti app lives on branch `biti-ivrit`. Never push to it directly. The display name is Biti. Do not rename the branch, the slug, or the bundle identifier.
- Open stacked PRs. Merge only in the order listed in `CODEX_HANDOFF.md` (currently #2 then #3, then #4–#10), into `biti-ivrit`, after CI is green and the owner has approved. Do not merge without the owner.

## Stack

- `apps/mobile` — Expo SDK 58 / React Native, offline from bundled JSON in `apps/mobile/content`. Store builds have `remoteEnabled()` false.
- `apps/api` — FastAPI, Python 3.12/3.13 (not 3.15).
- `apps/web` — Next.js 16.4.6, static generation.
- Shared packages: `packages/{grading,hebrew-text,i18n,design-tokens}`.

## Tests

Run these before pushing:

- `npm run test:offline` (in `apps/mobile`)
- `apps/api/.venv/bin/python -m pytest -q` and `apps/api/.venv/bin/ruff check .`
- `npx tsc --noEmit` in `apps/mobile`
- `npm run lint` in `apps/mobile` and `apps/web`
- `npm run build` in `apps/web`
- `node scripts/fill_translit.mjs --check`

CI jobs: api, web, e2e, license-metadata.

## Strict rules

- Commit messages in English.
- New UI strings in all six locales: en, ru, he, uk, es, fr.
- Keep the Biti palette and mascot.
- No TTS and no invented Hebrew. Doubtful wording goes in `content/review/NATIVE_REVIEW.md` until a native speaker confirms it.
- No EAS builds or submits, and no App Store Connect actions, unless the owner has explicitly said yes.
- Do not run `scripts/generate-icons.mjs`.
- Never commit secrets, tokens or API keys. Never print them.
- Never push to `main` or `biti-ivrit`. Open a PR instead.
