# Передача работы другому ИИ-ассистенту (Grok и др.)

Живое состояние (ветка, коммиты, номер сборки, изменённые файлы) собирает `scripts/handoff.sh`.
Для передачи: `bash scripts/handoff.sh | pbcopy` и вставить в чат с ботом вместе с просьбой «продолжи с этого места».

## Правила проекта (обязательно)
- Отвечать по-русски, кратко. Правила экономии токенов и команды проверки: `CLAUDE.md`.
- Не открывать целиком большие JSON (`apps/mobile/content/*.json`, `content/**/*.json`, `openapi.json`, `package-lock.json`); только `head -n 15` или скрипты.
- Переводы пакетно только скриптами в `scripts/` (Ollama), не в чате.
- Сборку iOS запускает пользователь: из `apps/mobile` — `npx eas-cli build --platform ios --profile production --auto-submit`; выгрузка готовой: `npx eas-cli submit --platform ios --latest`. Apple-логины не вводить.
- Перед сдачей: `npm --prefix apps/mobile run typecheck`, `lint`, `test:offline`, `python3 scripts/l10n_fill.py --check`.
- Коммиты с трейлером `Co-Authored-By: <имя модели> <noreply@anthropic.com>` только если коммитит Claude; иной ассистент подписывается сам.

## Где мы остановились (на 2026-12-06, вечер)
- Рабочая ветка: `cursor/biti-progress-persist-ebd0` (слитый дизайн `origin/biti-ivrit` + все правки). Запасная: `safe-build-15` (дизайн сборки 12 + языки + баги, без редизайна). Ничего не запушено.
- Последние коммиты ветки: лупа/перетекание капли в `TabDrop.tsx` (`b73207b`), номер сборки в Профиле (`8999ee4`), компактная плашка ответа с белой кнопкой «Дальше» (`302431d`), `buildNumber` 20 в `app.json`.
- Что сделано и ещё НЕ проверено на устройстве (ни одна загруженная сборка этого не содержит, в TestFlight максимум 19):
  - жест капли срабатывает только при горизонтальном сдвиге >10 px, тап идёт в кнопку вкладки (иначе панель не нажималась);
  - внутри капли увеличенная в 1.4x копия пункта (`LENS` в `TabDrop.tsx`), капля стартует с позиции предыдущего экрана (`lastIndex`), переход на вкладку мгновенный, у вкладок `animation: "none"`;
  - карточки `variant="content"` в `lib/glass.tsx` без нативного стекла (дешёвые градиенты и тень) ради FPS; нативный `GlassView` только у шапки, нижней панели и капли;
  - переключатель темы в Профиле (system/light/dark), экран «Не пройден» при <80%, русский перевод в «Соберите фразу» (проверено скриптом на 865 упражнениях).
- Требования пользователя: настоящий iOS 26 Liquid Glass без Android-материала и без искусственных бликов, объёмные отдельные «парящие» плитки, капля-лупа, переключатель темы.
- Сборка: бесплатный лимит EAS кончился. Локальная `eas build --local` не работает: нужен fastlane, а системный Ruby 2.6.10 слишком старый (нет brew/nvm). Выбран путь через Xcode:
  - `apps/mobile/ios` уже сгенерирован (`npx expo prebuild --platform ios --no-install`) и `pod install` выполнен (pod: `export PATH="$HOME/.gem/ruby/2.6.0/bin:$PATH"`). После prebuild вернуть `git checkout apps/mobile/package.json`.
  - Код компилируется; `xcodebuild archive` останавливается только на подписи: в Xcode нет Apple ID («No Accounts»). Team: N59NN53XV3, bundle id `app.biti.hebrew`.
  - Пользователь должен войти в Apple ID в Xcode → Settings → Accounts (пароли вводит только он), затем Product → Archive → Distribute App → App Store Connect. Либо после входа повторить из `apps/mobile/ios`: `xcodebuild -workspace Biti.xcworkspace -scheme Biti -configuration Release -destination 'generic/platform=iOS' -archivePath ~/Desktop/Biti.xcarchive -allowProvisioningUpdates DEVELOPMENT_TEAM=N59NN53XV3 archive`.
  - Номер сборки должен быть уникальным: сейчас 20 (19 уже занят в App Store Connect).
- Если панель вкладок всё ещё не нажимается на устройстве: подозреваем облачную синхронизацию (`lib/progress-cloud.ts`, выключена флагом `progressSync`), Skia/Reanimated; нужен лог устройства. Запасной путь: собрать из `safe-build-15`.
- Открыто: три русских глагола «Не понятно» (нет ивритского источника), расхождения транскрипции в строках 55/82/93 ревью-таблиц, переводы es/fr/uk/ru остаются «in_review».
- Посторонняя папка `apps/mobile/biti-build/` (3 ГБ, чужой клон) в `.gitignore` и исключена из typecheck/lint.
