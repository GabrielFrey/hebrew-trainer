# CLAUDE.md — Правила проекта и экономия токенов

## 1. О проекте
Монорепозиторий **biti-ivrit** — приложение для изучения иврита с поддержкой **русского (`ru`)**, **украинского (`uk`)** и **английского (`en`)**, озвучкой TTS, режимами никуда и RTL-вёрсткой. npm workspaces: `apps/web`, `apps/mobile`, `packages/*`.

### Структура
| Путь | Что внутри |
|---|---|
| `apps/mobile/` | Expo / React Native (`app/` — expo-router экраны, `components/`, `lib/`, `locales/`, `content/` — бандл контента) |
| `apps/web/` | Next.js (`src/app/`) |
| `apps/api/` | Python FastAPI + Celery + Alembic (пакет `biti/`, тесты `tests/`) |
| `packages/` | Общие TS-пакеты `@biti/*`: `audio`, `design-tokens`, `grading` (+ все тесты в `test/`), `hebrew-text`, `i18n`, `sdk` (`openapi.json`), `speech`, `ui` |
| `content/` | Исходный контент: `l10n/`, `literary/`, `review/`, `sources/` |
| `scripts/` | Python/Node скрипты сборки контента, переводов, скриншотов |
| `e2e/` | Playwright-тесты |
| `docs/`, `store/`, `artifacts/`, `infra/compose/` | Документация, тексты сторов, скриншоты, docker compose |

## 2. Критические правила экономии токенов
- **ЗАПРЕТ НА ЧТЕНИЕ БОЛЬШИХ ДАННЫХ:** Никогда не открывай целиком JSON-контент: `content/**/*.json`, `apps/mobile/content/*.json` (особенно `sourced-lessons.json`, `curriculum.json`, `published.json`, `verbs.json`), `packages/sdk/openapi.json`, а также `*.sqlite`, `*.csv`, `*.jsonl`, `package-lock.json`. Для структуры — только `head -n 15` или TypeScript-интерфейсы (`packages/*/src`, `apps/mobile/lib`).
- **НЕ ПЕРЕВОДИ СЛОВА В ЧАТЕ:** Пакетную генерацию переводов (`ru` / `uk` / `en`) выполняй только через Python-скрипты в `scripts/` с обращением к локальной Ollama (`http://localhost:11434`), а не через контекст Claude.
- **КОМПАКТНЫЕ ОТВЕТЫ:** Пиши кратко, по делу — только суть правок, статистику скриптов и статус `tsc`.
- **ИГНОРИРУЙ ТЯЖЁЛЫЕ ПАПКИ:** Не сканируй `node_modules/`, `.venv/`, `legacy/`, `.expo/`, `.next/`, `apps/mobile/ios/`, `apps/mobile/android/`, `dist/`, `build/`, `.cache/`, `scripts/cache/`, `content/review/imports/{out,cache}/`, медиа (`apps/mobile/assets/`, `apps/web/public/`, `*.png`).

## 3. Команды проверки и сборки
- **Типы (mobile):** `npm --prefix apps/mobile run typecheck`
- **Типы (web):** `npm --prefix apps/web run typecheck`
- **Линтер (mobile, Hermes-globals):** `npm --prefix apps/mobile run lint`
- **Линтер (web, ESLint):** `npm --prefix apps/web run lint`
- **Юнит-тесты (grading/offline):** `npm --prefix apps/mobile run test:offline`
- **API-тесты:** `npm run test:api`
- **E2E:** `npm run test:e2e`
